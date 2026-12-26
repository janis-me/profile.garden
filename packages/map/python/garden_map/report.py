"""How good a build is, in numbers that can be compared between builds (docs/research/72-map-build-review.md)."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

from garden_map.build import Build
from garden_map.placement import PlacementParams

LEVELS = ("region", "city", "neighbourhood")


@dataclass(frozen=True)
class ReportParams:
    accounts: int = 1000
    # Raster on which a group counts as one piece (m).
    piece_m: float = 200.0
    seed: int = 0


def in_main_area(at: np.ndarray, step: float) -> int:
    """How many of the points are in the largest connected area of the group."""
    cell = np.floor(at / step).astype(np.int64)
    cell -= cell.min(axis=0)
    count = np.zeros(cell.max(axis=0) + 1, np.int64)
    np.add.at(count, (cell[:, 0], cell[:, 1]), 1)
    area, _ = ndimage.label(count > 0, np.ones((3, 3)))
    return int(np.bincount(area.ravel(), weights=count.ravel())[1:].max())


def run(build: Build, params: ReportParams) -> dict:
    plots = build.load("plots") * np.asarray(PlacementParams().cell_pitch)
    vectors = build.load("similarity")
    membership = build.load("membership")
    n = len(plots)
    rng = np.random.default_rng(params.seed)
    sample = rng.choice(n, size=min(params.accounts, n), replace=False)

    k = min(15, n - 1)
    distance = []
    # small batches: a row of the product is as long as the build
    for part in np.array_split(sample, len(sample) // 20 + 1):
        alike = vectors[part] @ vectors.T
        alike[np.arange(len(part)), part] = -2
        best = np.argpartition(-alike, k - 1, axis=1)[:, :k]
        distance.append(np.linalg.norm(plots[best] - plots[part][:, None], axis=2))
    d = np.concatenate(distance)

    _, near = cKDTree(plots).query(plots[sample], k=min(9, n))
    groups = build.groups().to_pydict()
    cohesion = dict(zip(groups["id"], groups["cohesion"], strict=True))
    levels = {}
    for level, name in enumerate(LEVELS):
        labels = membership[:, level]
        size = np.bincount(labels)
        order = np.argsort(labels, kind="stable")
        main = np.array([in_main_area(plots[m], params.piece_m) for m in np.split(order, np.cumsum(size)[:-1])])
        inner = np.array([cohesion[f"L{level}-{g}"] for g in range(len(size))])
        levels[name] = {
            "groups": len(size),
            "sizes": np.percentile(size, [0, 25, 50, 75, 100]).astype(int).tolist(),
            "edge_weight_inside": round(float((inner * size).sum() / n), 3),
            "same_group_next_door": round(float((labels[near[:, 1:]] == labels[sample][:, None]).mean()), 3),
            "outside_main_area": round(1 - float(main.sum()) / n, 3),
            "groups_in_pieces": int((main < 0.8 * size).sum()),
        }
    return {
        "similar_accounts": {
            "median_m": round(float(np.median(d))),
            "within_200_m": round(float((d < 200).mean()), 3),
            "within_500_m": round(float((d < 500).mean()), 3),
        },
        **levels,
    }
