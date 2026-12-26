"""A build directory and the contracts between the layers.

Layer outputs are arrays aligned with the eligible set. Each file stores the node ids of its rows next to the values,
and loading checks them, so the row order is a checked fact, not a convention. DIDs are resolved only at the edges.

Layout of a build directory:

    network/          contract A, written by a source
      accounts.parquet  one row per account, column `did`; the row number is the node id
      edges.src.i32     follower node ids
      edges.dst.i32     followed node ids
      edges.day.i16     follow day, days since 2023-01-01 UTC
      network.json      source, crawl day, counts
    account_stats.npz follows, followers and last follow day of every account
    candidates.npy    int32 node ids that pass the activity rules
    profiles.parquet  public profile of every candidate (handle, name, bio, labels); profiles.jsonl is its download
    eligible.npy      contract A': int32 node ids of the accounts that get a plot: candidates minus consent
    knn.npz           nearest-neighbour graph of the similarity vectors
    similarity.npz    contract B: float32 (n, d); cosine similarity means "alike", nothing more
    membership.npz    contract C: int32 (n, 3) group ids for level 0 (region), 1 (city), 2 (neighbourhood)
    groups.parquet    contract C: id, level, parent, size, cohesion
    arrangement.npz   contract D: float64 (n, 2), unitless, longer bbox axis spans [0, 1]
    plots.npz         contract E: int32 (n, 2) lattice cells, unique
    landforms.json    contract E: land planned for the world, not for an account (the spawn green; placement.py)
    group-cards.json   what describes each group, for naming
    names.json        contract L: {group id: {name, keywords, description, adult}}
    export/           the hand-off to the TypeScript bake
    <step>.json       key, parameters and metrics of each finished step (pipeline.py)
"""

from __future__ import annotations

import json
import multiprocessing
import os
from collections.abc import Iterator
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

EPOCH = "2023-01-01"
# Edges are read in slices of this many, so the edge list never has to fit in memory.
EDGE_SLICE = 100_000_000


def processes() -> ProcessPoolExecutor:
    """A pool for work on parts of the map. Not forked, because the libraries around it have threads."""
    context = multiprocessing.get_context("forkserver")
    return ProcessPoolExecutor(max_workers=min(8, os.cpu_count() or 1), mp_context=context)


class ContractError(ValueError):
    pass


@dataclass(frozen=True)
class Network:
    accounts: int
    src: np.ndarray
    dst: np.ndarray
    day: np.ndarray
    crawl_day: int

    def edges(self) -> Iterator[tuple[np.ndarray, np.ndarray, np.ndarray]]:
        """(follower, followed, day) in slices, in the order of the source."""
        for a in range(0, len(self.src), EDGE_SLICE):
            part = slice(a, a + EDGE_SLICE)
            yield np.asarray(self.src[part]), np.asarray(self.dst[part]), np.asarray(self.day[part])


class Build:
    def __init__(self, root: Path) -> None:
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)

    def path(self, name: str) -> Path:
        return self.root / name

    # -- contract A ----------------------------------------------------------------------------------------------
    @property
    def network_dir(self) -> Path:
        d = self.root / "network"
        d.mkdir(exist_ok=True)
        return d

    def write_network_meta(self, **meta: Any) -> None:
        (self.network_dir / "network.json").write_text(json.dumps(meta, indent=2))

    def network(self) -> Network:
        d = self.network_dir
        meta = json.loads((d / "network.json").read_text())
        return Network(
            accounts=int(meta["accounts"]),
            src=np.memmap(d / "edges.src.i32", dtype=np.int32, mode="r"),
            dst=np.memmap(d / "edges.dst.i32", dtype=np.int32, mode="r"),
            day=np.memmap(d / "edges.day.i16", dtype=np.int16, mode="r"),
            crawl_day=int(meta["crawl_day"]),
        )

    def dids(self, nodes: np.ndarray) -> list[str]:
        table = pq.read_table(self.network_dir / "accounts.parquet", columns=["did"])
        return table.column("did").take(pa.array(nodes)).to_pylist()

    # -- aligned arrays (A', B, C, D, E) ---------------------------------------------------------------------------
    # Every array is stored with the node ids of its rows. Loading checks them against the current eligible set, so
    # a layer that reorders or drops rows fails loudly instead of silently mixing up accounts.
    def save_nodes(self, name: str, nodes: np.ndarray) -> None:
        np.save(self.path(f"{name}.npy"), nodes.astype(np.int32))

    def nodes(self, name: str) -> np.ndarray:
        return np.load(self.path(f"{name}.npy"))

    def eligible(self) -> np.ndarray:
        return self.nodes("eligible")

    def save(self, name: str, array: np.ndarray) -> None:
        np.savez(self.path(f"{name}.npz"), nodes=self.eligible(), values=array)

    def load(self, name: str) -> np.ndarray:
        with np.load(self.path(f"{name}.npz")) as f:
            if not np.array_equal(f["nodes"], self.eligible()):
                raise ContractError(f"{name}: rows do not match the current eligible set; rerun the layer")
            return f["values"]

    def has(self, name: str) -> bool:
        return self.path(f"{name}.npz").exists()

    def save_groups(self, groups: pa.Table) -> None:
        pq.write_table(groups, self.path("groups.parquet"))

    def groups(self) -> pa.Table:
        return pq.read_table(self.path("groups.parquet"))

    # -- text and tables -------------------------------------------------------------------------------------------
    def write_json(self, name: str, value: Any, indent: int | None = None) -> None:
        """Replaces the file in one go, so a reader never sees half of it."""
        tmp = self.path(f"{name}.tmp")
        tmp.write_text(json.dumps(value, ensure_ascii=False, indent=indent, default=float))
        os.replace(tmp, self.path(name))

    def read_json(self, name: str) -> Any:
        return json.loads(self.path(name).read_text())

    def stats(self) -> dict[str, np.ndarray]:
        """Per account of the network: out_deg, in_deg, last_follow_day (eligibility.py)."""
        return dict(np.load(self.path("account_stats.npz")))

    def profiles(self, columns: list[str]) -> pa.Table:
        """Profiles aligned with the candidates."""
        return pq.read_table(self.path("profiles.parquet"), columns=columns)


def validate_aligned(build: Build) -> list[str]:
    """Check the contracts that exist in a build. Returns the names of the checked contracts."""
    checked = []
    eligible = build.eligible()
    n = len(eligible)
    if len(np.unique(eligible)) != n:
        raise ContractError("eligible: duplicate node ids")
    checked.append("eligible")

    shapes = {"similarity": (n, None), "membership": (n, 3), "arrangement": (n, 2), "plots": (n, 2)}
    for name, (rows, cols) in shapes.items():
        if not build.has(name):
            continue
        a = build.load(name)
        if a.shape[0] != rows or (cols is not None and a.shape[1] != cols):
            raise ContractError(f"{name}: shape {a.shape}, expected ({rows}, {cols or 'd'})")
        if not np.isfinite(a).all():
            raise ContractError(f"{name}: non-finite values")
        checked.append(name)

    if "arrangement" in checked:
        a = build.load("arrangement")
        span = a.max(axis=0) - a.min(axis=0)
        if a.min() < -1e-9 or abs(span.max() - 1.0) > 1e-6:
            raise ContractError("arrangement: longer bbox axis must span [0, 1]")
    if "plots" in checked:
        p = build.load("plots").astype(np.int64)
        if len(np.unique(p[:, 0] * (1 << 32) + p[:, 1])) != n:
            raise ContractError("plots: cells are not unique")
        _validate_landforms(build, p)
    if "membership" in checked:
        _validate_groups(build, build.load("membership"))
        checked.append("groups")
    return checked


def _validate_landforms(build: Build, plots: np.ndarray) -> None:
    """landforms.json belongs to contract E with the plots: known kinds, positive radius, never on a plot cell."""
    file = build.path("landforms.json")
    if not file.exists():
        raise ContractError("landforms: landforms.json is missing; rerun placement")
    taken = {(int(x), int(z)) for x, z in plots}
    for f in json.loads(file.read_text())["landforms"]:
        cell = f.get("cell")
        if f.get("kind") != "spawn" or not (isinstance(cell, list) and len(cell) == 2):
            raise ContractError(f"landforms: unknown or malformed entry {f}")
        if not f.get("radius_m", 0) > 0:
            raise ContractError(f"landforms: radius_m must be positive in {f}")
        if tuple(cell) in taken:
            raise ContractError(f"landforms: {f['kind']} lies on a plot cell {cell}")


def _validate_groups(build: Build, membership: np.ndarray) -> None:
    groups = build.groups().to_pydict()
    by_level: dict[int, dict[str, str | None]] = {0: {}, 1: {}, 2: {}}
    for gid, level, parent in zip(groups["id"], groups["level"], groups["parent"], strict=True):
        by_level[level][gid] = parent
    for level in range(3):
        used = {f"L{level}-{g}" for g in np.unique(membership[:, level])}
        if used != set(by_level[level]):
            raise ContractError(f"groups: level {level} ids do not match membership")
    # Nesting: every account's level-l group must have its level-(l-1) group as parent.
    for level in (1, 2):
        pairs = np.unique(membership[:, level - 1 : level + 1], axis=0)
        for parent, child in pairs:
            if by_level[level][f"L{level}-{child}"] != f"L{level - 1}-{parent}":
                raise ContractError(f"groups: L{level}-{child} is not nested in L{level - 1}-{parent}")
