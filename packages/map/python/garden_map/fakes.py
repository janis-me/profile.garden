"""Trivial stand-ins for every layer. A build made only from fakes must be valid and must load in the game: that is
the test that the layers are independent (docs/architecture.md).
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq
import scipy.sparse as sp

from garden_map.build import Build
from garden_map.grouping import groups_table
from garden_map.profiles import SCHEMA as PROFILE_SCHEMA


@dataclass(frozen=True)
class FakeParams:
    accounts: int = 8000
    communities: int = 12
    seed: int = 0


def source(build: Build, params: FakeParams) -> dict:
    network(build, params.accounts, params.communities, params.seed)
    return {"accounts": params.accounts}


def layer(make: Callable[..., None]) -> Callable[[Build, FakeParams], dict]:
    """A fake as a pipeline step."""

    def run(build: Build, params: FakeParams) -> dict:
        make(build, seed=params.seed)
        return {}

    return run


def network(build: Build, accounts: int, communities: int, seed: int = 0) -> None:
    """A planted-partition follow graph: most follows stay inside an account's community."""
    rng = np.random.default_rng(seed)
    community = rng.integers(0, communities, accounts)
    members = [np.flatnonzero(community == c) for c in range(communities)]
    src, dst = [], []
    for a in range(accounts):
        k = int(rng.integers(20, 80))
        inside = rng.random(k) < 0.8
        targets = np.where(inside, rng.choice(members[community[a]], k), rng.integers(0, accounts, k))
        src.append(np.full(k, a))
        dst.append(targets)
    s, d = np.concatenate(src).astype(np.int64), np.concatenate(dst).astype(np.int64)
    # One follow per pair, no self-follows, like real follow records.
    pair = np.unique(s[s != d] * accounts + d[s != d])
    s, d = (pair // accounts).astype(np.int32), (pair % accounts).astype(np.int32)
    out = build.network_dir
    s.tofile(out / "edges.src.i32")
    d.tofile(out / "edges.dst.i32")
    rng.integers(1300, 1414, len(s)).astype(np.int16).tofile(out / "edges.day.i16")
    dids = [f"did:plc:{i:024d}" for i in range(accounts)]
    pq.write_table(pa.table({"did": dids}), out / "accounts.parquet")
    build.write_network_meta(source="fake", attribution="", accounts=accounts, edges=len(s), crawl_day=1414)
    np.save(build.path("fake_truth.npy"), community)


def similarity(build: Build, dims: int = 16, seed: int = 0) -> None:
    n = len(build.eligible())
    x = np.random.default_rng(seed).normal(size=(n, dims)).astype(np.float32)
    build.save("similarity", x / np.linalg.norm(x, axis=1, keepdims=True))


def grouping(build: Build, sizes: tuple[int, int, int] = (3, 9, 27), seed: int = 0) -> None:
    n = len(build.eligible())
    hood = np.random.default_rng(seed).integers(0, sizes[2], n)
    hood = np.unique(hood, return_inverse=True)[1]
    city = hood % sizes[1]
    region = city % sizes[0]
    membership = np.column_stack([region, city, hood]).astype(np.int32)
    build.save("membership", membership)
    build.save_groups(groups_table(sp.csr_matrix((n, n), dtype=np.float32), membership))


def arrangement(build: Build, blobs: int = 6, seed: int = 0) -> None:
    """Random points in a few round blobs, so a fake world has towns with open land between them."""
    n = len(build.eligible())
    rng = np.random.default_rng(seed)
    centres = rng.random((blobs, 2))
    spread = rng.uniform(0.03, 0.08, blobs)
    which = rng.integers(0, blobs, n)
    y = centres[which] + rng.normal(size=(n, 2)) * spread[which, None]
    y -= y.min(axis=0)
    build.save("arrangement", y / y.max())


def profiles(build: Build, seed: int = 0) -> None:
    """Made-up accounts have no profiles; the handles say which community they come from."""
    truth = np.load(build.path("fake_truth.npy"))
    nodes = build.nodes("candidates")
    rows = [
        {"did": did, "handle": f"a{n}.c{truth[n]}.test", "name": f"Account {n}", "bio": "", "labels": []}
        for did, n in zip(build.dids(nodes), nodes.tolist(), strict=True)
    ]
    pq.write_table(pa.Table.from_pylist(rows, schema=PROFILE_SCHEMA), build.path("profiles.parquet"))


def cards(build: Build, seed: int = 0) -> None:
    """Groups of made-up accounts have nothing that describes them."""
    g = build.groups().to_pydict()
    rows = [{"id": gid, "parent": parent, "anchors": []} for gid, parent in zip(g["id"], g["parent"], strict=True)]
    build.write_json("group-cards.json", rows)
