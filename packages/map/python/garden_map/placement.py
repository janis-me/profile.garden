"""Contract E: one lattice cell per account, no overlaps.

The only layer that decides world size and density. Policy "density from the arrangement": scale D globally so
that the land (whole blocks near any point) holds N / occupancy cells, choose the empty space up front, then assign
points to the remaining cells by recursive bisection and optimal assignment (Jonker-Volgenant) in small blocks.
Empty space in D stays empty; dense spots spread over nearby land.

The empty share of the land is deliberate: most of it is whole empty blocks spread evenly over the land, which
worldgen turns into squares, parks and ponds, and the rest single empty cells in house blocks (worldgen's commons).

Placement also plans the landforms: land that belongs to the world rather than to an account (`landforms.json`,
part of contract E). For now that is the spawn, a green near the middle of the world on a border between groups,
where no community lives; it is kept free of plots, and the bake and worldgen build the gathering place there.

Cells are not square in the world: streets make the mean pitch per cell longer along z than along x (`cell_pitch`,
from `CELL_PITCH_X` and `CELL_PITCH_Z` in `@profile-garden/core`). D is scaled per axis by the inverse pitch, so the
arrangement keeps its proportions in meters. Blocks are `block` cells (`BLOCK_X` x `BLOCK_Z` in core), and the
output keeps them aligned: cell (cx, cz) lies in block (cx // block[0], cz // block[1]). The bake checks both.
"""

from __future__ import annotations

import json
import time
from collections.abc import Callable
from dataclasses import dataclass

import lap
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

from garden_map.build import Build

# The R2 sequence (Roberts 2018): frac(bx * A1 + bz * A2) spreads any lowest share of a grid evenly.
R2 = (0.7548776662466927, 0.5698402909980532)


@dataclass(frozen=True)
class PlacementParams:
    occupancy: float = 0.9
    # Share of the empty cells that form whole empty blocks; the rest are single empty cells, chosen at random.
    empty_blocks: float = 0.7
    # Random shift of each block's R2 key: 0 gives a regular pattern of empty blocks, 1 plain random choice.
    empty_jitter: float = 0.3
    halo_cells: int = 2
    block_points: int = 600
    seed: int = 0
    # Mean world meters per cell along x and z; must equal CELL_PITCH_X and CELL_PITCH_Z in packages/core/src/world.ts.
    cell_pitch: tuple[float, float] = (17.75, 19.875)
    # Cells per block along x and z; must equal BLOCK_X and BLOCK_Z in packages/core/src/world.ts.
    block: tuple[int, int] = (4, 2)
    # The spawn green: its radius and a margin around it free of plots (m).
    spawn_radius_m: float = 110.0
    spawn_margin_m: float = 50.0
    # Search area around the median of all points, as a share of the larger extent, and its grid step (m).
    spawn_reach: float = 0.2
    spawn_step_m: float = 40.0
    # Group level whose borders the spawn prefers (1: cities), and the share of other groups it needs among the
    # nearest accounts to count as a border.
    spawn_level: int = 1
    spawn_mix: float = 0.25


def land_blocks(points: np.ndarray, scale: float, halo: int, block: tuple[int, int]) -> np.ndarray:
    """Blocks (bx, bz) of which at least half the cells lie within `halo` cells of a point."""
    q = np.floor(points * scale).astype(np.int64)
    lo = q.min(axis=0) - halo
    q -= lo
    grid = np.zeros(tuple(q.max(axis=0) + halo + 1), bool)
    grid[q[:, 0], q[:, 1]] = True
    if halo > 0:
        yy, xx = np.mgrid[-halo : halo + 1, -halo : halo + 1]
        grid = ndimage.binary_dilation(grid, structure=(xx**2 + yy**2) <= halo * halo)
    cx, cz = np.nonzero(grid)
    blocks = np.column_stack([(cx + lo[0]) // block[0], (cz + lo[1]) // block[1]])
    found, count = np.unique(blocks, axis=0, return_counts=True)
    return found[2 * count >= block[0] * block[1]]


def find_scale(
    points: np.ndarray,
    target: int,
    halo: int,
    block: tuple[int, int],
    keep: Callable[[np.ndarray, float], np.ndarray] | None = None,
    bounds: tuple[float, float] = (1.0, 2e4),  # 2e4 cells per side keeps the boolean grid under 400 MB
) -> tuple[float, np.ndarray]:
    """
    Smallest scale (cells per unit) whose land holds at least `target` cells, by bisection on a log scale. `keep`
    filters the land blocks at a scale (reserved land is no land).
    """
    size = block[0] * block[1]

    def land(scale: float) -> np.ndarray:
        blocks = land_blocks(points, scale, halo, block)
        return blocks if keep is None else blocks[keep(blocks, scale)]

    lo, hi = bounds
    best = (hi, land(hi))
    if len(best[1]) * size < target:
        raise ValueError(f"no scale up to {hi:g} cells per unit holds {target} cells")
    while hi / lo > 1.01:
        mid = (lo * hi) ** 0.5
        blocks = land(mid)
        if len(blocks) * size < target:
            lo = mid
        else:
            hi, best = mid, (mid, blocks)
    return best


def block_cells(blocks: np.ndarray, block: tuple[int, int]) -> np.ndarray:
    """All cells of the given blocks, block by block."""
    ix, iz = np.meshgrid(np.arange(block[0]), np.arange(block[1]), indexing="ij")
    inner = np.column_stack([ix.ravel(), iz.ravel()])
    return (blocks[:, None, :] * np.asarray(block) + inner[None, :, :]).reshape(-1, 2)


def choose_cells(blocks: np.ndarray, n: int, params: PlacementParams) -> tuple[np.ndarray, int]:
    """
    The n cells to fill and the number of empty blocks. Choosing all empty space up front keeps every assignment
    block exactly full; otherwise the spare cells of each block clump into wedges at the block edges.
    """
    rng = np.random.default_rng(params.seed)
    size = params.block[0] * params.block[1]
    spare = len(blocks) * size - n
    empty = min(int(spare * params.empty_blocks) // size, len(blocks))
    key = (blocks[:, 0] * R2[0] + blocks[:, 1] * R2[1] + params.empty_jitter * rng.random(len(blocks))) % 1.0
    kept = blocks[np.sort(np.argsort(key, kind="stable")[empty:])]
    cells = block_cells(kept, params.block)
    keep = rng.permutation(len(cells))[:n]
    return cells[np.sort(keep)], empty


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


def border_mix(groups: np.ndarray) -> np.ndarray:
    """Per row of group ids: the share of entries outside the row's most common group."""
    same = (groups[:, :, None] == groups[:, None, :]).sum(axis=2)
    return 1 - same.max(axis=1) / groups.shape[1]


def plan_spawn(points_m: np.ndarray, groups: np.ndarray | None, params: PlacementParams) -> tuple[np.ndarray, dict]:
    """
    The spawn centre (m, in the frame of `points_m`): the grid point nearest the median of all points that has room
    for the green and lies on a border between groups. Without such a point it drops the border. Without room
    anywhere it takes the emptiest border point, whose land placement then clears.
    """
    tree = cKDTree(points_m)
    centre = np.median(points_m, axis=0)
    reach = params.spawn_reach * float(np.ptp(points_m, axis=0).max())
    steps = np.arange(-reach, reach + params.spawn_step_m / 2, params.spawn_step_m)
    gx, gz = np.meshgrid(steps, steps, indexing="ij")
    cand = centre + np.column_stack([gx.ravel(), gz.ravel()])
    off = np.linalg.norm(cand - centre, axis=1)
    cand, off = cand[off <= reach], off[off <= reach]
    clear, _ = tree.query(cand)
    room = clear >= params.spawn_radius_m + params.spawn_margin_m
    mix = np.zeros(len(cand))
    if groups is not None:
        for a in range(0, len(cand), 20_000):
            _, near = tree.query(cand[a : a + 20_000], k=min(24, len(points_m)))
            mix[a : a + 20_000] = border_mix(groups[near])
    border = mix >= params.spawn_mix
    if room.any():
        pool = room & border if (room & border).any() else room
        i = int(np.argmin(np.where(pool, off, np.inf)))
    else:
        i = int(np.argmax(np.where(border, clear, -1.0))) if border.any() else int(np.argmax(clear))
    info = {"clearance_m": float(clear[i]), "from_centre_m": float(off[i]), "border_mix": float(mix[i])}
    return cand[i], info


def place(
    arrangement: np.ndarray, params: PlacementParams, groups: np.ndarray | None = None
) -> tuple[np.ndarray, dict, list[dict]]:
    """Plots, metrics and landforms. `groups` (one id per point) lets the spawn prefer borders between groups."""
    n = len(arrangement)
    if n < 2:
        raise ValueError("placement needs at least 2 points")
    pitch = np.asarray(params.cell_pitch, dtype=np.float64)
    block = np.asarray(params.block, dtype=np.int64)
    # Squeeze each axis by its pitch, relative to x, so `cells_per_unit` keeps its meaning along x.
    squeezed = arrangement * (pitch[0] / pitch)
    target = int(np.ceil(n / params.occupancy))
    scale, land = find_scale(squeezed, target, params.halo_cells, params.block)

    # The spawn: chosen at this scale, then its land (whole blocks near the green) is taken out and the scale found
    # again, so the world grows by about the reserved area. Its position is kept in units of D.
    spawn_m, spawn = plan_spawn(squeezed * scale * pitch, groups, params)
    spawn_unit = spawn_m / pitch / scale
    block_m = block * pitch
    free = params.spawn_radius_m + params.spawn_margin_m + float(np.linalg.norm(block_m)) / 2

    def outside_spawn(blocks: np.ndarray, s: float) -> np.ndarray:
        centres = (blocks + 0.5) * block_m
        return np.linalg.norm(centres - spawn_unit * s * pitch, axis=1) >= free

    scale, land = find_scale(squeezed, target, params.halo_cells, params.block, outside_spawn, (scale, scale * 2))
    reserved = int((~outside_spawn(land_blocks(squeezed, scale, params.halo_cells, params.block), scale)).sum())
    spawn_cell = spawn_unit * scale
    cells, empty_blocks = choose_cells(land, n, params)
    points = squeezed * scale
    plots = assign(points, cells, params.block_points)
    # Move the origin by whole blocks only, so cells stay in their blocks.
    origin = (plots.min(axis=0) // block) * block
    plots -= origin
    spawn_cell = np.floor(spawn_cell - origin).astype(np.int64)
    landforms = [{"kind": "spawn", "cell": spawn_cell.tolist(), "radius_m": params.spawn_radius_m}]

    # Metrics in meters, where both axes have the same scale.
    points_m = (points - points.min(axis=0)) * pitch
    plots_m = (plots - plots.min(axis=0)) * pitch
    sample = np.random.default_rng(params.seed).choice(n, size=min(20_000, n), replace=False)
    k = min(10, n - 1)
    _, near_d = cKDTree(points_m).query(points_m[sample], k=k + 1)
    _, near_p = cKDTree(plots_m).query(plots_m[sample], k=k + 1)
    kept = np.mean([len(set(a[1:]) & set(b[1:])) / k for a, b in zip(near_d, near_p, strict=True)])
    extent = plots.max(axis=0) + 1
    shift = np.linalg.norm(plots_m - points_m, axis=1)
    _, per_block = np.unique(plots // block, axis=0, return_counts=True)
    size = int(block.prod())
    metrics = {
        "cells_per_unit": scale,
        "land_blocks": len(land),
        "land_cells": len(land) * size,
        "empty_blocks": empty_blocks,
        "empty_cells": len(land) * size - n - empty_blocks * size,
        "extent_cells": extent.tolist(),
        "extent_m": (extent * pitch).tolist(),
        "fill": n / float(extent[0] * extent[1]),
        "plots_per_block": np.bincount(per_block, minlength=size + 1)[1:].tolist(),
        "shift_median_m": float(np.median(shift)),
        "shift_p95_m": float(np.percentile(shift, 95)),
        "neighbours_kept": float(kept),
        "spawn": {**spawn, "cell": spawn_cell.tolist(), "reserved_blocks": reserved},
    }
    return plots.astype(np.int32), metrics, landforms


def run(build: Build, params: PlacementParams) -> np.ndarray:
    started = time.time()
    groups = build.load("membership")[:, params.spawn_level] if build.has("membership") else None
    plots, metrics, landforms = place(build.load("arrangement"), params, groups)
    build.save("plots", plots)
    build.path("landforms.json").write_text(json.dumps({"landforms": landforms}, indent=2))
    build.record("placement", params, metrics, started)
    return plots
