"""What describes each group, for naming: one card per group in `group-cards.json`.

Anchor accounts describe a group by the accounts its members follow, scored with BERTopic's class-based TF-IDF over
followed accounts instead of words, plus reach (share of members who follow the anchor). This is the audience-
segmentation practice (Audiense; Bruns et al. 2017) and replaces "most-followed members", which named groups after
famous minorities. The same score over the words of the members' bios gives the terms. `adult` is the share of
members with an adult label, measured and not judged.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from dataclasses import dataclass

import numpy as np

from garden_map import appview
from garden_map.build import Build

ADULT_LABELS = {"porn", "sexual", "nudity", "graphic-media"}
WORD = re.compile(r"[^\W\d_]{2,20}")
LINK = re.compile(r"\S*(?:://|\.\w{2,}/|@)\S*")


@dataclass(frozen=True)
class CardsParams:
    # Accounts with the most followers that can become anchors.
    candidates: int = 200_000
    anchors: int = 20
    # Accounts looked at per group; some of them no longer exist.
    tries: int = 40
    terms: int = 12
    # Bios read per neighbourhood, and shown on the card.
    bios: int = 1500
    samples: int = 6
    seed: int = 0


def ctfidf(counts: np.ndarray) -> np.ndarray:
    """tf(t, c) / |c| * log(1 + mean |c| / f(t)) (Grootendorst 2022)."""
    totals = counts.sum(axis=1, keepdims=True).astype(np.float64)
    freq = counts.sum(axis=0).astype(np.float64)
    return counts / np.maximum(totals, 1) * np.log1p(totals.mean() / np.maximum(freq, 1))


def follow_counts(build: Build, labels: np.ndarray, candidates: np.ndarray) -> np.ndarray:
    """(groups, candidates): how many members of each group follow each candidate account."""
    net = build.network()
    group_of = np.full(net.accounts, -1, np.int64)
    group_of[build.eligible()] = labels
    column_of = np.full(net.accounts, -1, np.int64)
    column_of[candidates] = np.arange(len(candidates))
    shape = (int(labels.max()) + 1, len(candidates))
    counts = np.zeros(shape[0] * shape[1], np.int32)
    for src, dst, _ in net.edges():
        g, c = group_of[src], column_of[dst]
        keep = (g >= 0) & (c >= 0)
        np.add(counts, np.bincount(g[keep] * shape[1] + c[keep], minlength=len(counts)), out=counts, casting="unsafe")
    return counts.reshape(shape)


def words(bio: str) -> set[str]:
    return {w.lower() for w in WORD.findall(LINK.sub(" ", bio))}


def term_counts(bios: list[list[str]]) -> tuple[np.ndarray, list[str]]:
    """(groups, terms): how many bios of each group have each word that is common enough to say something."""
    counters = [Counter(w for bio in group for w in words(bio)) for group in bios]
    total = Counter()
    for c in counters:
        total.update(c)
    vocabulary = [w for w, n in total.items() if n >= 20]
    column = {w: i for i, w in enumerate(vocabulary)}
    counts = np.zeros((len(bios), len(vocabulary)), np.int32)
    for g, c in enumerate(counters):
        for w, n in c.items():
            if w in column:
                counts[g, column[w]] = n
    return counts, vocabulary


def roll_up(counts: np.ndarray, parent: np.ndarray, groups: int) -> np.ndarray:
    out = np.zeros((groups, counts.shape[1]), np.int32)
    np.add.at(out, parent, counts)
    return out


def read_anchors(build: Build, nodes: np.ndarray) -> dict[int, dict]:
    """Profiles of anchor accounts by node id. The download is kept, like the one of the candidates."""
    did_of = dict(zip(nodes.tolist(), build.dids(nodes), strict=True))
    file = build.path("anchors.jsonl")
    have = {row["did"]: row for row in appview.cached_rows(file)}
    with open(file, "a") as f:
        f.write("\n")
        for rows in appview.fetch_profiles([d for d in did_of.values() if d not in have]):
            f.write("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows))
            have |= {r["did"]: r for r in rows}
    return {n: have[d] for n, d in did_of.items() if have[d]["handle"]}


def run(build: Build, params: CardsParams) -> dict:
    membership = build.load("membership")
    eligible = build.eligible()
    at = np.searchsorted(build.nodes("candidates"), eligible)
    prof = build.profiles(["bio", "labels"])
    bio = prof.column("bio").take(at)
    adult = np.array([not ADULT_LABELS.isdisjoint(v) for v in prof.column("labels").take(at).to_pylist()])

    rng = np.random.default_rng(params.seed)
    hoods = membership[:, 2]
    order = rng.permutation(len(hoods))
    order = order[np.argsort(hoods[order], kind="stable")]
    members = np.split(order, np.cumsum(np.bincount(hoods))[:-1])
    texts = [[b for b in bio.take(m[: params.bios]).to_pylist() if b] for m in members]

    candidates = np.argsort(-build.stats()["in_deg"], kind="stable")[: params.candidates]
    follows = follow_counts(build, hoods, candidates)
    terms, vocabulary = term_counts(texts)
    groups = build.groups().to_pydict()

    # per level: the accounts to look at, the terms and the samples of each group
    rows = []
    for level in range(3):
        labels = membership[:, level]
        size = np.bincount(labels)
        of_hood = np.zeros(len(members), np.int64)
        of_hood[hoods] = labels
        counts = roll_up(follows, of_hood, len(size))
        score, term_score = ctfidf(counts), ctfidf(roll_up(terms, of_hood, len(size)))
        adult_share = np.bincount(labels, weights=adult, minlength=len(size)) / size
        for g in range(len(size)):
            top = np.argsort(-score[g], kind="stable")[: params.tries]
            top = top[counts[g, top] > 0]
            own = [t for h in np.flatnonzero(of_hood == g) for t in texts[h][: params.samples]]
            rows.append(
                {
                    "id": f"L{level}-{g}",
                    "size": int(size[g]),
                    "adult": round(float(adult_share[g]), 3),
                    "anchors": [(int(candidates[c]), round(float(counts[g, c] / size[g]), 3)) for c in top],
                    "terms": [vocabulary[t] for t in np.argsort(-term_score[g], kind="stable")[: params.terms]],
                    "bios": [own[i][:160] for i in rng.permutation(len(own))[: params.samples]],
                }
            )

    known = read_anchors(build, np.unique([n for r in rows for n, _ in r["anchors"]]))
    parent_of = dict(zip(groups["id"], groups["parent"], strict=True))
    for r in rows:
        r["parent"] = parent_of[r["id"]]
        r["anchors"] = [
            {"did": known[n]["did"], "handle": known[n]["handle"], "name": known[n]["name"], "reach": reach}
            for n, reach in r["anchors"]
            if n in known
        ][: params.anchors]
    build.write_json("group-cards.json", rows, indent=1)
    return {"cards": len(rows), "without_anchors": sum(1 for r in rows if not r["anchors"])}
