"""Contract C: nested groups (region > city > neighbourhood) from a kNN graph of the similarity vectors.

A symmetric k-nearest-neighbour graph, split from the top down: Leiden (Traag et al. 2019) with modularity finds the
regions, then the same runs inside each region for its cities and inside each city for its neighbourhoods. Modularity
has no idea of a good size, so a part that is still far larger than wanted is split again, and parts that are too small
join the sibling they are linked to most. A group that does not fall apart is its own only child.

People see groups as areas of the map, so neighbourhoods are cut along the 2D arrangement at the end: a detached piece
joins the neighbourhood around it.
"""

from __future__ import annotations

from dataclasses import dataclass

import igraph as ig
import leidenalg
import numpy as np
import pyarrow as pa
import scipy.sparse as sp
from scipy.sparse import csgraph
from scipy.spatial import cKDTree

from garden_map.build import Build, processes


@dataclass(frozen=True)
class KnnParams:
    k: int = 15
    seed: int = 0


@dataclass(frozen=True)
class GroupingParams:
    # Accounts a region, city and neighbourhood have at least; a smaller one joins a sibling.
    min_size: tuple[int, int, int] = (10_000, 5000, 1500)
    # A part larger than this is split again, if it falls apart.
    max_size: tuple[int, int, int] = (250_000, 40_000, 8000)
    resolution: float = 1.0
    leiden_iterations: int = 4
    # Nearest neighbours in the arrangement that hold a piece of a neighbourhood together, and the rounds of joining
    # detached pieces to what surrounds them.
    touching: int = 8
    rounds: int = 5
    seed: int = 0


def knn_graph(x: np.ndarray, k: int, seed: int) -> sp.csr_matrix:
    """Symmetric kNN graph with weight 1 - cosine distance."""
    from pynndescent import NNDescent

    index = NNDescent(x, metric="cosine", n_neighbors=k + 1, random_state=seed, n_jobs=-1, low_memory=True)
    idx, dist = index.neighbor_graph
    idx, dist = idx[:, 1:], dist[:, 1:]
    n = len(x)
    rows = np.repeat(np.arange(n), k)
    w = np.clip(1.0 - dist.ravel(), 1e-6, None).astype(np.float32)
    a = sp.csr_matrix((w, (rows, idx.ravel())), shape=(n, n))
    return a.maximum(a.T).tocsr()


def leiden(adj: sp.csr_matrix, params: GroupingParams) -> np.ndarray:
    upper = sp.triu(adj, k=1).tocoo()
    graph = ig.Graph(n=adj.shape[0], edges=np.column_stack([upper.row, upper.col]), directed=False)
    part = leidenalg.find_partition(
        graph,
        leidenalg.RBConfigurationVertexPartition,
        weights=upper.data.tolist(),
        resolution_parameter=params.resolution,
        n_iterations=params.leiden_iterations,
        seed=params.seed,
    )
    return np.asarray(part.membership, dtype=np.int64)


def aggregate(adj: sp.csr_matrix, labels: np.ndarray) -> sp.csr_matrix:
    n = len(labels)
    p = sp.csr_matrix((np.ones(n, np.float32), (np.arange(n), labels)), shape=(n, int(labels.max()) + 1))
    return (p.T @ adj @ p).tocsr()


def merge_small(adj: sp.csr_matrix, labels: np.ndarray, min_size: int) -> np.ndarray:
    """
    Joins the smallest group to the one it is linked to most (relative to that group's size, so that large groups do
    not swallow everything), until none is smaller than min_size.
    """
    labels = np.unique(labels, return_inverse=True)[1]
    links = aggregate(adj, labels).toarray().astype(np.float64)
    np.fill_diagonal(links, 0)
    size = np.bincount(labels).astype(np.float64)
    target = np.arange(len(size))
    while len(alive := np.flatnonzero(size > 0)) > 1:
        s = alive[np.argmin(size[alive])]
        if size[s] >= min_size:
            break
        others = alive[alive != s]
        t = others[np.argmax(links[s, others] / size[others])]
        target[target == s] = t
        links[t] += links[s]
        links[:, t] += links[:, s]
        links[t, t] = 0
        size[t] += size[s]
        size[s] = 0
    return np.unique(target[labels], return_inverse=True)[1]


def split(adj: sp.csr_matrix, min_size: int, max_size: int, params: GroupingParams) -> np.ndarray:
    """Labels of the parts of a graph; all 0 if it does not fall apart."""
    n = adj.shape[0]
    if n < 2 * min_size:
        return np.zeros(n, np.int64)
    labels = merge_small(adj, leiden(adj, params), min_size)
    count = int(labels.max()) + 1
    if count == 1:
        return labels
    for part in range(count):
        members = np.flatnonzero(labels == part)
        if len(members) > max_size:
            inner = split(adj[members][:, members], min_size, max_size, params)
            labels[members] = np.where(inner == 0, part, labels.max() + inner)
    return labels


def _split_job(job: tuple[sp.csr_matrix, int, int, GroupingParams]) -> np.ndarray:
    return split(*job)


def children(adj: sp.csr_matrix, parents: np.ndarray, level: int, params: GroupingParams) -> np.ndarray:
    """Splits every parent group; the largest first, so the processes finish together."""
    order = np.argsort(-np.bincount(parents), kind="stable")
    members = [np.flatnonzero(parents == p) for p in order]
    jobs = ((adj[m][:, m], params.min_size[level], params.max_size[level], params) for m in members)
    out = np.zeros(len(parents), np.int64)
    first = 0
    with processes() as pool:
        for m, labels in zip(members, pool.map(_split_job, jobs), strict=True):
            out[m] = first + labels
            first += int(labels.max()) + 1
    return out


def touching_graph(points: np.ndarray, k: int) -> sp.csr_matrix:
    """Links every point to its k nearest in the arrangement."""
    n = len(points)
    _, near = cKDTree(points).query(points, k=k + 1, workers=-1)
    rows = np.repeat(np.arange(n), k)
    a = sp.csr_matrix((np.ones(n * k, np.float32), (rows, near[:, 1:].ravel())), shape=(n, n))
    return a.maximum(a.T).tocsr()


def join_pieces(touch: sp.csr_matrix, hood: np.ndarray, min_size: int, rounds: int) -> np.ndarray:
    """
    Makes neighbourhoods areas of the map: the largest piece of each stays, unless little is left of it, and a detached
    piece joins the neighbourhood it touches most. Pieces that are large enough alone, or touch nothing else, stay.
    """
    coo = touch.tocoo()
    for _ in range(rounds):
        same = hood[coo.row] == hood[coo.col]
        inside = sp.csr_matrix((coo.data[same], (coo.row[same], coo.col[same])), shape=touch.shape)
        _, piece = csgraph.connected_components(inside, directed=False)
        size = np.bincount(piece)
        owner = np.zeros(len(size), np.int64)
        owner[piece] = hood
        main = np.zeros(len(size), bool)
        order = np.lexsort((-size, owner))
        main[order[np.r_[True, owner[order][1:] != owner[order][:-1]]]] = True
        loose = np.where(main, size < min_size / 2, size < min_size)
        across = ~same & loose[piece[coo.row]]
        links = sp.csr_matrix(
            (coo.data[across], (piece[coo.row[across]], hood[coo.col[across]])), shape=(len(size), int(hood.max()) + 1)
        )
        moved = np.flatnonzero(loose & (np.diff(links.indptr) > 0))
        if len(moved) == 0:
            break
        owner[moved] = np.asarray(links[moved].argmax(axis=1)).ravel()
        hood = owner[piece]
    return hood


def hierarchy(adj: sp.csr_matrix, points: np.ndarray, params: GroupingParams) -> np.ndarray:
    """(n, 3) membership: region, city, neighbourhood."""
    region = split(adj, params.min_size[0], params.max_size[0], params)
    city = children(adj, region, 1, params)
    hood = children(adj, city, 2, params)
    region_of, city_of = np.zeros(hood.max() + 1, np.int64), np.zeros(hood.max() + 1, np.int64)
    region_of[hood], city_of[hood] = region, city
    hood = join_pieces(touching_graph(points, params.touching), hood, params.min_size[2], params.rounds)
    # what is still a scrap goes to the most similar neighbourhood
    hood = largest_member(merge_small(adj, hood, params.min_size[2] // 2), hood)
    membership = np.column_stack([region_of[hood], city_of[hood], hood])
    for level in range(3):
        membership[:, level] = by_size(membership[:, level])
    return membership.astype(np.int32)


def largest_member(merged: np.ndarray, before: np.ndarray) -> np.ndarray:
    """Gives every merged group the id of the largest group that went into it."""
    _, first, size = np.unique(before, return_index=True, return_counts=True)
    order = np.argsort(size)
    owner = np.zeros(int(merged.max()) + 1, np.int64)
    owner[merged[first[order]]] = before[first[order]]
    return owner[merged]


def by_size(labels: np.ndarray) -> np.ndarray:
    """Numbers the groups from 0, the largest first."""
    values, inverse, size = np.unique(labels, return_inverse=True, return_counts=True)
    rank = np.empty(len(values), np.int64)
    rank[np.argsort(-size, kind="stable")] = np.arange(len(values))
    return rank[inverse]


def cohesion(adj: sp.csr_matrix, labels: np.ndarray) -> np.ndarray:
    """Share of each group's edge weight that stays inside the group."""
    coo = adj.tocoo()
    inside = labels[coo.row] == labels[coo.col]
    total = np.bincount(labels[coo.row], weights=coo.data, minlength=int(labels.max()) + 1)
    inner = np.bincount(labels[coo.row][inside], weights=coo.data[inside], minlength=len(total))
    return inner / np.maximum(total, 1e-12)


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
        out[name] = {
            "count": len(sizes),
            "min": int(sizes.min()),
            "median": int(np.median(sizes)),
            "max": int(sizes.max()),
        }
    for level, name in ((0, "regions"), (1, "cities")):
        pairs = np.unique(membership[:, level : level + 2], axis=0)
        out[f"single_child_{name}"] = int((np.bincount(pairs[:, 0]) == 1).sum())
    return out


def run_knn(build: Build, params: KnnParams) -> dict:
    adj = knn_graph(build.load("similarity"), params.k, params.seed)
    sp.save_npz(build.path("knn.npz"), adj, compressed=False)
    return {"edges": adj.nnz // 2}


def run(build: Build, params: GroupingParams) -> dict:
    adj = sp.load_npz(build.path("knn.npz")).tocsr()
    membership = hierarchy(adj, build.load("arrangement"), params)
    build.save("membership", membership)
    build.save_groups(groups_table(adj, membership))
    return _shape_metrics(membership)
