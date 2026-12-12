"""Contract D: a 2D arrangement where nearby points are similar accounts.

openTSNE on uniform affinities of the kNN graph that grouping already built (no second neighbour search), PCA
initialization, FFT gradients. Only placement reads the result; nothing downstream knows it came from t-SNE.
"""

from __future__ import annotations

import time
from dataclasses import dataclass

import numpy as np
import scipy.sparse as sp
from openTSNE import TSNEEmbedding, affinity, initialization

from garden_map.build import Build


@dataclass(frozen=True)
class ArrangementParams:
    early_iterations: int = 250
    early_exaggeration: float = 12.0
    iterations: int = 750
    seed: int = 0


def normalize(y: np.ndarray) -> np.ndarray:
    y = y - y.min(axis=0)
    return y / y.max()


def tsne(x: np.ndarray, adj: sp.csr_matrix, params: ArrangementParams) -> np.ndarray:
    p = adj.copy().tocsr()
    p.data[:] = 1.0
    p = p / p.sum()
    emb = TSNEEmbedding(
        initialization.pca(x, random_state=params.seed),
        affinity.PrecomputedAffinities(p),
        negative_gradient_method="fft",
        n_jobs=-1,
        random_state=params.seed,
    )
    emb = emb.optimize(n_iter=params.early_iterations, exaggeration=params.early_exaggeration, momentum=0.5)
    emb = emb.optimize(n_iter=params.iterations, exaggeration=1.0, momentum=0.8)
    return normalize(np.asarray(emb, dtype=np.float64))


def run(build: Build, params: ArrangementParams) -> np.ndarray:
    started = time.time()
    adj = sp.load_npz(build.path("knn.npz"))
    y = tsne(build.load("similarity"), adj, params)
    build.save("arrangement", y)
    build.record("arrangement", params, {"points": len(y)}, started)
    return y
