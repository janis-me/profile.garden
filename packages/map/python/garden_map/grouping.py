"""Contract C: nested groups (region > city > neighbourhood) from a kNN graph of the similarity vectors.

Standard pattern: a symmetric k-nearest-neighbour graph, Leiden (Traag et al. 2019) with RB modularity for the
finest level, then the same on the aggregated graph for each coarser level (Louvain's own notion of hierarchy, Blondel
et al. 2008). Groups below `min_size` are merged into their most connected neighbour, so every account has a group.
"""

from __future__ import annotations

import time
from dataclasses import dataclass

import igraph as ig
import leidenalg
import numpy as np
import pyarrow as pa
import scipy.sparse as sp

from garden_map.build import Build


@dataclass(frozen=True)
class GroupingParams:
    k: int = 15
    # Resolutions for neighbourhood, city and region. Pick them with `scan_resolution`, not by eye.
    resolutions: tuple[float, float, float] = (20.0, 5.0, 0.5)
    min_size: int = 50
    leiden_iterations: int = 2
    seed: int = 0


def knn_graph(x: np.ndarray, k: int, seed: int) -> sp.csr_matrix:
    """Symmetric kNN graph with weight 1 - cosine distance. Cached by the caller."""
    from pynndescent import NNDescent

    index = NNDescent(x, metric="cosine", n_neighbors=k + 1, random_state=seed, n_jobs=-1, low_memory=True)
    idx, dist = index.neighbor_graph
    idx, dist = idx[:, 1:], dist[:, 1:]
    n = len(x)
    rows = np.repeat(np.arange(n), k)
    w = np.clip(1.0 - dist.ravel(), 1e-6, None).astype(np.float32)
    a = sp.csr_matrix((w, (rows, idx.ravel())), shape=(n, n))
    return a.maximum(a.T).tocsr()


def _igraph(adj: sp.csr_matrix) -> ig.Graph:
    upper = sp.triu(adj, k=1).tocoo()
    g = ig.Graph(n=adj.shape[0], edges=np.column_stack([upper.row, upper.col]), directed=False)
    weights = upper.data.tolist()
    # Self-loops of an aggregated graph carry the internal weight of a group; modularity needs them.
    diag = adj.diagonal()
    loops = np.flatnonzero(diag)
    if len(loops):
        g.add_edges(np.column_stack([loops, loops]))
        weights += (diag[loops] / 2).tolist()
    g.es["weight"] = weights
    return g


def leiden(adj: sp.csr_matrix, resolution: float, params: GroupingParams, seed: int | None = None) -> np.ndarray:
    part = leidenalg.find_partition(
        _igraph(adj),
        leidenalg.RBConfigurationVertexPartition,
        weights="weight",
        resolution_parameter=resolution,
        n_iterations=params.leiden_iterations,
        seed=params.seed if seed is None else seed,
    )
    return np.asarray(part.membership, dtype=np.int32)


def _indicator(labels: np.ndarray) -> sp.csr_matrix:
    n, k = len(labels), int(labels.max()) + 1
    return sp.csr_matrix((np.ones(n, np.float32), (np.arange(n), labels)), shape=(n, k))


def aggregate(adj: sp.csr_matrix, labels: np.ndarray) -> sp.csr_matrix:
    p = _indicator(labels)
    return (p.T @ adj @ p).tocsr()


def merge_small(adj: sp.csr_matrix, labels: np.ndarray, min_size: int) -> np.ndarray:
    """Merge groups smaller than min_size into the neighbour group they share the most edge weight with."""
    for _ in range(20):
        sizes = np.bincount(labels)
        small = np.flatnonzero((sizes > 0) & (sizes < min_size))
        if len(small) == 0:
            break
        q = aggregate(adj, labels).tolil()
        target = np.arange(len(sizes))
        for s in small:
            links = [(w, c) for c, w in zip(q.rows[s], q.data[s], strict=True) if c != s]
            if links:
                target[s] = max(links)[1]
        labels = np.unique(target[labels], return_inverse=True)[1].astype(np.int32)
    return labels


def cohesion(adj: sp.csr_matrix, labels: np.ndarray) -> np.ndarray:
    """Share of each group's edge weight that stays inside the group."""
    coo = adj.tocoo()
    inside = labels[coo.row] == labels[coo.col]
    total = np.bincount(labels[coo.row], weights=coo.data, minlength=int(labels.max()) + 1)
    inner = np.bincount(labels[coo.row][inside], weights=coo.data[inside], minlength=len(total))
    return inner / np.maximum(total, 1e-12)


def hierarchy(adj: sp.csr_matrix, params: GroupingParams) -> np.ndarray:
    """(n, 3) membership: region, city, neighbourhood. Coarser levels aggregate finer ones, so nesting is exact."""
    fine_res, mid_res, top_res = params.resolutions
    hood = merge_small(adj, leiden(adj, fine_res, params), params.min_size)
    city_of_hood = leiden(aggregate(adj, hood), mid_res, params)
    city = city_of_hood[hood]
    region_of_city = leiden(aggregate(adj, city), top_res, params)
    return np.column_stack([region_of_city[city], city, hood]).astype(np.int32)


def groups_table(adj: sp.csr_matrix, membership: np.ndarray) -> pa.Table:
    cols: dict[str, list] = {"id": [], "level": [], "parent": [], "size": [], "cohesion": []}
    for level in range(3):
        labels = membership[:, level]
        sizes = np.bincount(labels)
        coh = cohesion(adj, labels)
        parent_of = np.zeros(len(sizes), np.int64)
        if level > 0:
            parent_of[labels] = membership[:, level - 1]
        for g in np.flatnonzero(sizes):
            cols["id"].append(f"L{level}-{g}")
            cols["level"].append(level)
            cols["parent"].append(f"L{level - 1}-{parent_of[g]}" if level > 0 else None)
            cols["size"].append(int(sizes[g]))
            cols["cohesion"].append(float(coh[g]))
    return pa.table(cols)


def _shape_metrics(membership: np.ndarray) -> dict:
    out = {}
    for level, name in enumerate(("region", "city", "neighbourhood")):
        sizes = np.bincount(membership[:, level])
        sizes = sizes[sizes > 0]
        out[name] = {
            "count": len(sizes),
            "min": int(sizes.min()),
            "median": int(np.median(sizes)),
            "max": int(sizes.max()),
        }
    for level, name in ((0, "regions"), (1, "cities")):
        children = np.unique(membership[:, level : level + 2], axis=0)
        per_parent = np.bincount(children[:, 0])
        out[f"single_child_{name}"] = int((per_parent == 1).sum())
    return out


def scan_resolution(adj: sp.csr_matrix, resolutions: list[float], seeds: int, params: GroupingParams) -> list[dict]:
    """Group count and seed-to-seed agreement (ARI) per resolution, to choose resolutions (Traag et al. 2013)."""
    from sklearn.metrics import adjusted_rand_score

    out = []
    for res in resolutions:
        runs = [leiden(adj, res, params, seed=s) for s in range(seeds)]
        aris = [adjusted_rand_score(runs[0], r) for r in runs[1:]]
        sizes = np.bincount(runs[0])
        out.append(
            {
                "resolution": res,
                "groups": len(sizes),
                "median_size": int(np.median(sizes)),
                "seed_ari": float(np.mean(aris)) if aris else None,
            }
        )
    return out


def _knn(build: Build, params: GroupingParams) -> sp.csr_matrix:
    path = build.path("knn.npz")
    if path.exists():
        return sp.load_npz(path).tocsr()
    adj = knn_graph(build.load("similarity"), params.k, params.seed)
    sp.save_npz(path, adj, compressed=False)
    return adj


@dataclass(frozen=True)
class ScanParams:
    resolutions: tuple[float, ...] = (1.0, 5.0, 20.0, 60.0)
    seeds: int = 3


def scan(build: Build, params: ScanParams) -> list[dict]:
    """Resolution profile of the finest level; pick neighbourhood resolutions from it, not by eye."""
    started = time.time()
    rows = scan_resolution(_knn(build, GroupingParams()), list(params.resolutions), params.seeds, GroupingParams())
    build.record("grouping-scan", params, {"profile": rows}, started)
    return rows


def run(build: Build, params: GroupingParams) -> np.ndarray:
    started = time.time()
    adj = _knn(build, params)
    membership = hierarchy(adj, params)
    build.save("membership", membership)
    build.save_groups(groups_table(adj, membership))
    build.record("grouping", params, _shape_metrics(membership), started)
    return membership
