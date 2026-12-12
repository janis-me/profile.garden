"""Contract B: similarity vectors from the follow graph.

Two-sided TF-IDF weighted truncated SVD (LSA on the adjacency matrix): one side describes whom an account follows,
the other who follows it. Both sides matter because most accounts have few followers.
Weighting: W = D_rows^-1/2 * A * diag(log((n+1)/(df+1))).
"""

from __future__ import annotations

import time
from dataclasses import dataclass

import numpy as np
import scipy.sparse as sp
from sklearn.utils.extmath import randomized_svd

from garden_map.build import Build, Network

STEP = 100_000_000


@dataclass(frozen=True)
class SimilarityParams:
    dims_per_side: int = 64
    min_column_df: int = 5
    follower_active_days: int = 365
    svd_iterations: int = 4
    seed: int = 0


def _stream(a: np.ndarray, b: np.ndarray):
    for i in range(0, len(a), STEP):
        yield np.asarray(a[i : i + STEP]), np.asarray(b[i : i + STEP])


def _binary_csr(rows_src, cols_src, row_of: np.ndarray, col_ok: np.ndarray, min_df: int, n_nodes: int):
    """Binary CSR with rows = row_of[rows_src] (>= 0) and columns = cols_src where col_ok and df >= min_df.

    Built in two streaming passes, so the edge list never has to fit in memory.
    """
    n_rows = int(row_of.max()) + 1
    df = np.zeros(n_nodes, np.int64)
    for s, d in _stream(rows_src, cols_src):
        r = row_of[s]
        m = (r >= 0) & col_ok[d]
        df += np.bincount(d[m], minlength=n_nodes)
    keep = col_ok & (df >= min_df)
    col_index = np.full(n_nodes, -1, np.int32)
    col_index[keep] = np.arange(int(keep.sum()), dtype=np.int32)

    counts = np.zeros(n_rows, np.int64)
    for s, d in _stream(rows_src, cols_src):
        r = row_of[s]
        m = (r >= 0) & keep[d]
        counts += np.bincount(r[m], minlength=n_rows)
    indptr = np.zeros(n_rows + 1, np.int64)
    np.cumsum(counts, out=indptr[1:])
    indices = np.empty(int(indptr[-1]), np.int32)
    cursor = indptr[:-1].copy()
    for s, d in _stream(rows_src, cols_src):
        r = row_of[s]
        m = (r >= 0) & keep[d]
        r, c = r[m], col_index[d[m]]
        order = np.argsort(r, kind="stable")
        r, c = r[order], c[order]
        starts = np.flatnonzero(np.r_[True, r[1:] != r[:-1]])
        lengths = np.diff(np.r_[starts, len(r)])
        rank = np.arange(len(r)) - np.repeat(starts, lengths)
        indices[cursor[r] + rank] = c
        cursor[r[starts]] += lengths
    data = np.ones(len(indices), np.float32)
    return sp.csr_matrix((data, indices, indptr), shape=(n_rows, int(keep.sum())))


def _side(a: sp.csr_matrix, params: SimilarityParams) -> np.ndarray:
    n = a.shape[0]
    df = np.bincount(a.indices, minlength=a.shape[1])
    idf = np.log((n + 1) / (df + 1)).astype(np.float32)
    row_deg = np.diff(a.indptr)
    row_w = np.zeros(n, np.float32)
    row_w[row_deg > 0] = 1.0 / np.sqrt(row_deg[row_deg > 0])
    # Weight in place, in row slices, to avoid full-size temporaries.
    for lo in range(0, n, 200_000):
        hi = min(lo + 200_000, n)
        a0, a1 = a.indptr[lo], a.indptr[hi]
        a.data[a0:a1] = np.repeat(row_w[lo:hi], row_deg[lo:hi]) * idf[a.indices[a0:a1]]
    u, s, _ = randomized_svd(
        a, n_components=params.dims_per_side, n_iter=params.svd_iterations, random_state=params.seed
    )
    x = (u * s).astype(np.float32)
    x /= np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-12)
    return x


def build_matrices(net: Network, eligible: np.ndarray, params: SimilarityParams, last_follow_day: np.ndarray):
    row_of = np.full(net.accounts, -1, np.int32)
    row_of[eligible] = np.arange(len(eligible), dtype=np.int32)
    follows = _binary_csr(net.src, net.dst, row_of, np.ones(net.accounts, bool), params.min_column_df, net.accounts)
    recent = last_follow_day >= net.crawl_day - params.follower_active_days
    followers = _binary_csr(net.dst, net.src, row_of, recent, params.min_column_df, net.accounts)
    return follows, followers


def run(build: Build, params: SimilarityParams, last_follow_day: np.ndarray) -> np.ndarray:
    started = time.time()
    eligible = build.load("eligible")
    follows, followers = build_matrices(build.network(), eligible, params, last_follow_day)
    metrics = {
        "follows_shape": follows.shape,
        "follows_nnz": follows.nnz,
        "followers_shape": followers.shape,
        "followers_nnz": followers.nnz,
        "empty_follower_rows": int((np.diff(followers.indptr) == 0).sum()),
    }
    x = np.hstack([_side(follows, params), _side(followers, params)])
    x /= np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-12)
    build.save("similarity", x.astype(np.float32))
    # The kNN graph is derived from the vectors; drop the cached one.
    build.path("knn.npz").unlink(missing_ok=True)
    build.record("similarity", params, metrics, started)
    return x
