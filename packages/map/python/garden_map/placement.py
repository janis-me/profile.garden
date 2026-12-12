"""Contract E: one lattice cell per account, no overlaps.

The only layer that decides world size and density. Policy "density from the arrangement": scale D globally so
that the land (cells near any point) holds N / occupancy cells, pick the empty cells evenly at random, then assign
points to the remaining cells by recursive bisection and optimal assignment (Jonker-Volgenant) in small blocks.
Empty space in D stays empty; dense spots spread over nearby land.

Cells are not square in the world: streets make the mean pitch per cell longer along z than along x (`cell_pitch`,
from `CELL_PITCH_X` and `CELL_PITCH_Z` in `@profile-garden/core`). D is scaled per axis by the inverse pitch, so the
arrangement keeps its proportions in meters. The bake checks the recorded pitch against core.
"""

from __future__ import annotations

import time
from dataclasses import dataclass

import lap
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

from garden_map.build import Build


@dataclass(frozen=True)
class PlacementParams:
    occupancy: float = 0.7
    halo_cells: int = 2
    block_points: int = 600
    seed: int = 0
    # Mean world meters per cell along x and z; must equal CELL_PITCH_X and CELL_PITCH_Z in packages/core/src/world.ts.
    cell_pitch: tuple[float, float] = (17.75, 19.875)


def land_cells(points: np.ndarray, scale: float, halo: int) -> np.ndarray:
    q = np.floor(points * scale).astype(np.int64) + halo
    grid = np.zeros(tuple(q.max(axis=0) + halo + 1), bool)
    grid[q[:, 0], q[:, 1]] = True
    if halo > 0:
        yy, xx = np.mgrid[-halo : halo + 1, -halo : halo + 1]
        grid = ndimage.binary_dilation(grid, structure=(xx**2 + yy**2) <= halo * halo)
    cx, cz = np.nonzero(grid)
    return np.column_stack([cx - halo, cz - halo])


def find_scale(points: np.ndarray, target: int, halo: int) -> tuple[float, np.ndarray]:
    """Smallest scale (cells per unit) whose land holds at least `target` cells, by bisection on a log scale."""
    lo, hi = 1.0, 2e4  # 2e4 cells per side keeps the boolean grid under 400 MB
    best = (hi, land_cells(points, hi, halo))
    while hi / lo > 1.01:
        mid = (lo * hi) ** 0.5
        cells = land_cells(points, mid, halo)
        if len(cells) < target:
            lo = mid
        else:
            hi, best = mid, (mid, cells)
    return best


def assign(points: np.ndarray, cells: np.ndarray, block: int) -> np.ndarray:
    """Optimal assignment per block after recursive bisection; len(cells) >= len(points)."""
    out = np.empty((len(points), 2), np.int64)
    centers = cells + 0.5
    stack = [(np.arange(len(points)), np.arange(len(cells)))]
    while stack:
        pi, ci = stack.pop()
        if len(pi) <= block:
            d = points[pi][:, None, :] - centers[ci][None, :, :]
            _, x, _ = lap.lapjv((d * d).sum(-1), extend_cost=True)
            out[pi] = cells[ci[x]]
            continue
        axis = int(np.argmax(points[pi].max(0) - points[pi].min(0)))
        po = pi[np.argsort(points[pi, axis], kind="stable")]
        co = ci[np.argsort(centers[ci, axis], kind="stable")]
        half = len(po) // 2
        k = int(round(len(co) * half / len(po)))
        k = min(max(k, half), len(co) - (len(po) - half))
        stack.append((po[:half], co[:k]))
        stack.append((po[half:], co[k:]))
    return out


def place(arrangement: np.ndarray, params: PlacementParams) -> tuple[np.ndarray, dict]:
    n = len(arrangement)
    pitch = np.asarray(params.cell_pitch, dtype=np.float64)
    # Squeeze each axis by its pitch, relative to x, so `cells_per_unit` keeps its meaning along x.
    squeezed = arrangement * (pitch[0] / pitch)
    scale, land = find_scale(squeezed, int(np.ceil(n / params.occupancy)), params.halo_cells)
    # Choose the empty cells up front, evenly, so every assignment block is exactly full. Otherwise the spare cells
    # of each block clump into wedges at the block edges.
    keep = np.random.default_rng(params.seed).permutation(len(land))[:n]
    cells = land[np.sort(keep)]
    points = squeezed * scale
    plots = assign(points, cells, params.block_points)
    plots -= plots.min(axis=0)

    # Metrics in meters, where both axes have the same scale.
    points_m = (points - points.min(axis=0)) * pitch
    plots_m = plots * pitch
    sample = np.random.default_rng(params.seed).choice(n, size=min(20_000, n), replace=False)
    k = min(10, n - 1)
    _, near_d = cKDTree(points_m).query(points_m[sample], k=k + 1)
    _, near_p = cKDTree(plots_m).query(plots_m[sample], k=k + 1)
    kept = np.mean([len(set(a[1:]) & set(b[1:])) / k for a, b in zip(near_d, near_p, strict=True)])
    extent = plots.max(axis=0) + 1
    shift = np.linalg.norm(plots_m - points_m, axis=1)
    metrics = {
        "cells_per_unit": scale,
        "land_cells": len(land),
        "extent_cells": extent.tolist(),
        "extent_m": (extent * pitch).tolist(),
        "fill": n / float(extent[0] * extent[1]),
        "shift_median_m": float(np.median(shift)),
        "shift_p95_m": float(np.percentile(shift, 95)),
        "neighbours_kept": float(kept),
    }
    return plots.astype(np.int32), metrics


def run(build: Build, params: PlacementParams) -> np.ndarray:
    started = time.time()
    plots, metrics = place(build.load("arrangement"), params)
    build.save("plots", plots)
    build.record("placement", params, metrics, started)
    return plots
