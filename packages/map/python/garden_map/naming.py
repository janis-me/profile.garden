"""Contract L inputs: review cards per group, to be named by an LLM agent and reviewed by a human.

Anchor accounts describe a group by the accounts its members follow, scored with BERTopic's class-based TF-IDF over
followed accounts instead of words, plus reach (share of members who follow the anchor). This is the audience-
segmentation practice (Audiense; Bruns et al. 2017) and replaces "most-followed members", which named groups after
famous minorities. Keyphrases from bios (Toponymy) are a later addition to the cards.
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass

import numpy as np

from garden_map import appview
from garden_map.build import Build

STEP = 100_000_000


@dataclass(frozen=True)
class NamingParams:
    candidates: int = 200_000
    anchors: int = 8
    sample_bios: int = 20
    seed: int = 0


def ctfidf(counts: np.ndarray) -> np.ndarray:
    """tf(t, c) / |c| * log(1 + mean |c| / f(t)) (Grootendorst 2022)."""
    totals = counts.sum(axis=1, keepdims=True).astype(np.float64)
    freq = counts.sum(axis=0).astype(np.float64)
    return counts / np.maximum(totals, 1) * np.log1p(totals.mean() / np.maximum(freq, 1))


def follow_counts(build: Build, labels: np.ndarray, candidates: np.ndarray) -> np.ndarray:
    """(groups, candidates): how many members of each finest group follow each candidate account."""
    net = build.network()
    eligible = build.load("eligible")
    group_of = np.full(net.accounts, -1, np.int64)
    group_of[eligible] = labels
    cand_of = np.full(net.accounts, -1, np.int64)
    cand_of[candidates] = np.arange(len(candidates))
    n_groups, n_cand = int(labels.max()) + 1, len(candidates)
    counts = np.zeros(n_groups * n_cand, np.int64)
    for a in range(0, len(net.src), STEP):
        g = group_of[np.asarray(net.src[a : a + STEP])]
        c = cand_of[np.asarray(net.dst[a : a + STEP])]
        keep = (g >= 0) & (c >= 0)
        counts += np.bincount(g[keep] * n_cand + c[keep], minlength=n_groups * n_cand)
    return counts.reshape(n_groups, n_cand)


def run(build: Build, params: NamingParams, in_degree: np.ndarray) -> list[dict]:
    started = time.time()
    membership = build.load("membership")
    eligible = build.load("eligible")
    candidates = np.argsort(-in_degree)[: params.candidates]
    hood_counts = follow_counts(build, membership[:, 2], candidates)
    rng = np.random.default_rng(params.seed)

    cards = []
    for level in range(3):
        labels = membership[:, level]
        n_groups = int(labels.max()) + 1
        group_of_hood = np.zeros(hood_counts.shape[0], np.int64)
        group_of_hood[membership[:, 2]] = labels
        counts = np.zeros((n_groups, len(candidates)), np.int64)
        np.add.at(counts, group_of_hood, hood_counts)
        score = ctfidf(counts)
        sizes = np.bincount(labels, minlength=n_groups)
        parents = np.zeros(n_groups, np.int64)
        if level > 0:
            parents[labels] = membership[:, level - 1]
        for g in np.flatnonzero(sizes):
            top = np.argsort(-score[g])[: params.anchors]
            members = np.flatnonzero(labels == g)
            sample = rng.choice(members, size=min(params.sample_bios, len(members)), replace=False)
            cards.append(
                {
                    "id": f"L{level}-{g}",
                    "level": level,
                    "parent": f"L{level - 1}-{parents[g]}" if level > 0 else None,
                    "size": int(sizes[g]),
                    "anchor_nodes": candidates[top].tolist(),
                    "reach": [round(float(counts[g, c] / sizes[g]), 3) for c in top],
                    "sample_nodes": eligible[sample].tolist(),
                }
            )

    nodes = sorted({n for c in cards for n in c["anchor_nodes"] + c["sample_nodes"]})
    did_of = dict(zip(nodes, build.dids(np.asarray(nodes)), strict=True))
    prof = appview.profiles(list(did_of.values()), build.path("profiles.jsonl"))
    for c in cards:
        c["anchors"] = [
            {
                "handle": prof.get(did_of[n], {}).get("handle"),
                "name": prof.get(did_of[n], {}).get("name", ""),
                "reach": r,
            }
            for n, r in zip(c.pop("anchor_nodes"), c["reach"], strict=True)
        ]
        del c["reach"]
        c["sample_bios"] = [b for n in c.pop("sample_nodes") if (b := prof.get(did_of[n], {}).get("bio", ""))]

    build.path("cards.json").write_text(json.dumps(cards, ensure_ascii=False, indent=1))
    build.record("naming", params, {"cards": len(cards)}, started)
    return cards
