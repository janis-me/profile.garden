"""What the window "About profile.garden" shows of a build (apps/game/src/about): its numbers and a small picture of it.

    numbers.json   the counts, sizes and rules that the text mentions
    map.bin        gzipped JSON: the land as a coarse raster of neighbourhoods, a sample of the gardens where the
                   arrangement had them and where they are now, and the groups with their names

Nothing in it says which account a garden belongs to.
"""

from __future__ import annotations

import base64
import gzip
import json
from pathlib import Path

import numpy as np

from garden_map.build import Build

# Cells of the raster along x; each stands for some 50 gardens.
COLUMNS = 384
SAMPLE = 14_000
NO_LAND = 0xFFFF


def raster(at: np.ndarray, hood: np.ndarray, shape: tuple[int, int]) -> np.ndarray:
    """The neighbourhood with the most gardens in every cell of a (rows, columns) raster."""
    hoods = int(hood.max()) + 1
    cell = at[:, 1].astype(np.int64) * shape[1] + at[:, 0]
    pairs, count = np.unique(cell * hoods + hood, return_counts=True)
    # the largest count of a cell comes last and stays
    order = np.argsort(count, kind="stable")
    land = np.full(shape[0] * shape[1], NO_LAND, np.uint16)
    land[pairs[order] // hoods] = (pairs[order] % hoods).astype(np.uint16)
    return land.reshape(shape)


def _text(a: np.ndarray, kind: str) -> str:
    return base64.b64encode(a.astype(kind).tobytes()).decode()


def _unit(points: np.ndarray) -> np.ndarray:
    """Points as uint16 in a square that holds them all, in the middle of it."""
    low, high = points.min(axis=0), points.max(axis=0)
    size = (high - low).max()
    return np.round((points - (low + high) / 2) / size * 65535 + 32767.5).clip(0, 65535)


def _metres(build: Build) -> np.ndarray:
    metres = build.load("plots") * np.asarray(build.read_json("placement.json")["params"]["cell_pitch"])
    return metres - metres.min(axis=0)


def picture(build: Build) -> dict:
    members = build.load("membership")
    metres = _metres(build)
    cell = metres[:, 0].max() / COLUMNS
    at = np.minimum(metres // cell, [COLUMNS - 1, np.inf]).astype(np.int64)
    land = raster(at, members[:, 2], (int(at[:, 1].max()) + 1, COLUMNS))

    rng = np.random.default_rng(0)
    some = rng.choice(len(members), min(SAMPLE, len(members)), replace=False)
    names = build.read_json("names.json")
    g = build.groups().to_pydict()
    index = {gid: int(gid.split("-")[1]) for gid in g["id"]}
    groups: list[list[dict]] = [[], [], []]
    for gid, level, parent, size in zip(g["id"], g["level"], g["parent"], g["size"], strict=True):
        name = names.get(gid, {"name": "", "keywords": []})
        groups[level].append(
            {
                "id": index[gid],
                "parent": index.get(parent, -1),
                "size": size,
                "name": name["name"],
                "about": name["keywords"],
            }
        )
    return {
        "columns": COLUMNS,
        "land": _text(land, "<u2"),
        "before": _text(_unit(build.load("arrangement")[some]), "<u2"),
        "after": _text(_unit(metres[some]), "<u2"),
        "region": _text(members[some, 0], "u1"),
        "groups": [sorted(level, key=lambda x: x["id"]) for level in groups],
    }


def numbers(build: Build) -> dict:
    metrics = {
        s: build.read_json(f"{s}.json")["metrics"] for s in ("source", "consent", "grouping", "placement", "report")
    }
    width, height = _metres(build).max(axis=0)
    return {
        "accounts": metrics["source"]["accounts"],
        "follows": metrics["source"]["edges"],
        "active": metrics["consent"]["candidates"],
        "gone": metrics["consent"]["gone"],
        "signedInOnly": metrics["consent"]["no_unauthenticated"],
        "gardens": metrics["consent"]["eligible"],
        "regions": metrics["grouping"]["region"]["count"],
        "towns": metrics["grouping"]["city"]["count"],
        "neighbourhoods": metrics["grouping"]["neighbourhood"]["count"],
        "neighbourhoodSize": metrics["grouping"]["neighbourhood"]["median"],
        "pieces": metrics["placement"]["territories"],
        "widthKm": round(width / 1000),
        "heightKm": round(height / 1000),
        "alikeWithin200m": metrics["report"]["similar_accounts"]["within_200_m"],
        "rules": build.read_json("eligibility.json")["params"],
    }


def write(build: Build, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    packed = gzip.compress(json.dumps(picture(build), ensure_ascii=False, separators=(",", ":")).encode(), mtime=0)
    (out / "map.bin").write_bytes(packed)
    (out / "numbers.json").write_text(json.dumps(numbers(build), indent=2) + "\n")
