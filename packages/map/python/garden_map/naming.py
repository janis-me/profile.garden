"""Contract L: a name, keywords and one sentence for every group (`names.json`).

Names are written by whoever builds the map (an LLM agent, reviewed by a person), not by a program, so this step does
two things: it gives groups the names they had in earlier builds, and it checks new names.

`names.json` next to `package.json` is the store, tracked in git. Every entry keeps the anchor accounts of the group it
was written for, as short hashes: the repository is public, and no place for lists of who a community follows. A group
of a new build that shares enough anchors with an entry is the same community and keeps its name. An only child takes
the name of its parent. Everything else goes to `to-name.json` in the build, and the pipeline stops until
`garden-map <build> name <answers>` has put the answers into the store.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

from garden_map.build import Build

STORE = Path(__file__).parents[2] / "names.json"
NAME_LENGTH = 32
SENTENCE_LENGTH = 140


@dataclass(frozen=True)
class NamingParams:
    # Share of the anchors a group must have in common with a stored one to be the same community.
    same: float = 0.5
    # Stop when groups have no name; otherwise they stay without one.
    complete: bool = True


def read_store(file: Path = STORE) -> list[dict]:
    return json.loads(file.read_text()) if file.exists() else []


def anchors_of(card: dict) -> list[str]:
    return [sha256(a["did"].encode()).hexdigest()[:12] for a in card["anchors"]]


def only_children(cards: list[dict]) -> dict[str, str]:
    """Groups that are the only part of their parent, with that parent."""
    children: dict[str, list[str]] = {}
    for c in cards:
        if c["parent"]:
            children.setdefault(c["parent"], []).append(c["id"])
    return {ids[0]: parent for parent, ids in children.items() if len(ids) == 1}


def match(cards: list[dict], store: list[dict], same: float) -> dict[str, dict]:
    """Stored entries by group: the best matches first, every entry and every group once."""
    by_anchor: dict[tuple[int, str], list[int]] = {}
    for i, entry in enumerate(store):
        for anchor in entry["anchors"]:
            by_anchor.setdefault((entry["level"], anchor), []).append(i)
    pairs = []
    for c in cards:
        anchors = anchors_of(c)
        shared: dict[int, int] = {}
        for anchor in anchors:
            for i in by_anchor.get((level_of(c["id"]), anchor), []):
                shared[i] = shared.get(i, 0) + 1
        for i, n in shared.items():
            share = n / min(len(anchors), len(store[i]["anchors"]))
            if share >= same:
                pairs.append((-share, -n, c["id"], i))
    named: dict[str, dict] = {}
    used: set[int] = set()
    for _, _, gid, i in sorted(pairs):
        if gid not in named and i not in used:
            named[gid] = store[i]
            used.add(i)
    return named


def level_of(gid: str) -> int:
    return int(gid[1])


def public(entry: dict) -> dict:
    return {k: entry[k] for k in ("name", "keywords", "description", "adult")}


def run(build: Build, params: NamingParams, store: Path = STORE) -> dict:
    cards = build.read_json("group-cards.json")
    lonely = only_children(cards)
    found = match([c for c in cards if c["id"] not in lonely], read_store(store), params.same)
    names = {gid: public(entry) for gid, entry in found.items()}
    # parents come before their children
    for c in cards:
        parent = lonely.get(c["id"])
        if parent in names:
            names[c["id"]] = names[parent]
    missing = [c for c in cards if c["id"] not in names and c["id"] not in lonely]
    build.write_json("to-name.json", missing, indent=1)
    if missing and params.complete:
        raise SystemExit(
            f"naming: {len(missing)} of {len(cards)} groups need a name, see {build.path('to-name.json')}.\n"
            "Write one JSON object {id, name, keywords, description, adult} per line, then run "
            "`garden-map <build> name <file>`."
        )
    build.write_json("names.json", names, indent=1)
    return {"groups": len(cards), "named": len(names), "adult": sum(n["adult"] for n in names.values())}


def problems(answer: dict, taken: set[str]) -> list[str]:
    out = []
    if set(answer) != {"id", "name", "keywords", "description", "adult"}:
        return [f"needs exactly id, name, keywords, description and adult, has {sorted(answer)}"]
    if not 2 <= len(answer["name"]) <= NAME_LENGTH:
        out.append(f"the name needs 2 to {NAME_LENGTH} characters")
    if answer["name"].casefold() in taken:
        out.append("the name is taken")
    if not (
        1 <= len(answer["keywords"]) <= 4 and all(isinstance(k, str) and 0 < len(k) <= 32 for k in answer["keywords"])
    ):
        out.append("needs 1 to 4 short keywords")
    if not 10 <= len(answer["description"]) <= SENTENCE_LENGTH:
        out.append(f"the description needs 10 to {SENTENCE_LENGTH} characters")
    if not isinstance(answer["adult"], bool):
        out.append("adult must be true or false")
    return out


def add(build: Build, answers: list[dict], store: Path = STORE) -> list[str]:
    """Puts the valid answers for groups of `to-name.json` into the store. Returns what is wrong with the others."""
    waiting = {c["id"]: c for c in build.read_json("to-name.json")}
    entries = read_store(store)
    taken = {e["name"].casefold() for e in entries}
    wrong = []
    for answer in answers:
        gid = answer.get("id", "")
        found = problems(answer, taken) if gid in waiting else ["is not waiting for a name"]
        if found:
            wrong.append(f"{gid} {answer.get('name', '')}: {'; '.join(found)}")
            continue
        taken.add(answer["name"].casefold())
        entries.append({"level": level_of(gid), **public(answer), "anchors": anchors_of(waiting.pop(gid))})
    entries.sort(key=lambda e: (e["level"], e["name"].casefold()))
    store.write_text("[\n" + ",\n".join(json.dumps(e, ensure_ascii=False) for e in entries) + "\n]\n")
    build.write_json("to-name.json", list(waiting.values()), indent=1)
    return wrong
