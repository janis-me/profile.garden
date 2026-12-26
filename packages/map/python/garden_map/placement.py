"""Contract E: one lattice cell per account, no overlaps.

The only layer that decides world size and density. It works in three steps:

1. territories.py cuts the arrangement along the borders of the regions and moves the pieces apart, a narrow gap
   between regions that are alike and a wide one between regions that have little in common.
2. Every territory gets its own land: whole blocks near its points, scaled so that they hold its accounts plus the
   empty share. Empty space in the arrangement stays empty; dense spots spread over nearby land.
3. The empty space inside a territory is chosen up front, then the points are assigned to the remaining cells by
   recursive bisection and optimal assignment (Jonker-Volgenant) in small blocks. Most of the empty space is whole
   blocks, which worldgen turns into squares, parks and ponds: a part of them forms green belts between cities, the
   others are spread evenly. The rest is single empty cells in house blocks (worldgen's commons).

Placement also plans the landforms: land that belongs to the world rather than to an account (`landforms.json`,
part of contract E). For now that is the spawn, a green in the gap nearest to the middle of the world, where no
community lives; the bake and worldgen build the gathering place there.

Cells are not square in the world: streets make the mean pitch per cell longer along z than along x (`cell_pitch`,
from `CELL_PITCH_X` and `CELL_PITCH_Z` in `@profile-garden/core`). The arrangement is scaled per axis by the inverse
pitch, so it keeps its proportions in meters. Blocks are `block` cells (`BLOCK_X` x `BLOCK_Z` in core), and the
output keeps them aligned: cell (cx, cz) lies in block (cx // block[0], cz // block[1]). The bake checks both.
"""

from __future__ import annotations

from dataclasses import dataclass

import lap
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

from garden_map import territories
from garden_map.build import Build, processes

# The R2 sequence (Roberts 2018): frac(bx * A1 + bz * A2) spreads any lowest share of a grid evenly.
R2 = (0.7548776662466927, 0.5698402909980532)


@dataclass(frozen=True)
class PlacementParams:
    occupancy: float = 0.9
    # Share of the empty cells that form whole empty blocks; the rest are single empty cells, chosen at random.
    empty_blocks: float = 0.7
    # Random shift of each block's R2 key: 0 gives a regular pattern of empty blocks, 1 plain random choice.
    empty_jitter: float = 0.3
    # Share of the empty blocks that lie between cities instead of being spread evenly.
    belts: float = 0.5
    halo_cells: int = 2
    block_points: int = 600
    # Raster and reach (m) for cutting the arrangement into territories, and the accounts a territory has at least.
    cut_step_m: float = 80.0
    cut_blur_m: float = 240.0
    min_territory: int = 3000
    # Gap between two territories (m): the most alike pair, the least alike pair. The bake makes sea of gaps wider
    # than about 840 m that are open to it.
    gap_m: tuple[float, float] = (240.0, 1300.0)
    spread_rounds: int = 300
    seed: int = 0
    # Mean world meters per cell along x and z; must equal CELL_PITCH_X and CELL_PITCH_Z in packages/core/src/world.ts.
    cell_pitch: tuple[float, float] = (17.75, 19.875)
    # Cells per block along x and z; must equal BLOCK_X and BLOCK_Z in packages/core/src/world.ts.
    block: tuple[int, int] = (4, 2)
    # The spawn green: its radius and a margin around it free of plots (m), and the grid step of the search (m).
    spawn_radius_m: float = 110.0
    spawn_margin_m: float = 50.0
    spawn_step_m: float = 40.0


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
    bounds: tuple[float, float] = (1.0, 2e4),  # 2e4 cells per side keeps the boolean grid under 400 MB
) -> tuple[float, np.ndarray]:
    """Smallest scale (cells per unit) whose land holds at least `target` cells, by bisection on a log scale."""
    size = block[0] * block[1]
    lo, hi = bounds
    best = (hi, land_blocks(points, hi, halo, block))
    if len(best[1]) * size < target:
        raise ValueError(f"no scale up to {hi:g} cells per unit holds {target} cells")
    while hi / lo > 1.01:
        mid = (lo * hi) ** 0.5
        blocks = land_blocks(points, mid, halo, block)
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


def choose_cells(
    blocks: np.ndarray, n: int, params: PlacementParams, border: np.ndarray | None = None
) -> tuple[np.ndarray, int]:
    """
    The n cells to fill and the number of empty blocks. Choosing all empty space up front keeps every assignment
    block exactly full; otherwise the spare cells of each block clump into wedges at the block edges. `border` says
    how much each block lies between cities; the blocks with the most of it are emptied first.
    """
    rng = np.random.default_rng(params.seed)
    size = params.block[0] * params.block[1]
    spare = len(blocks) * size - n
    empty = min(int(spare * params.empty_blocks) // size, len(blocks))
    key = (blocks[:, 0] * R2[0] + blocks[:, 1] * R2[1] + params.empty_jitter * rng.random(len(blocks))) % 1.0
    if border is not None:
        belt = np.argsort(-border - 1e-6 * key, kind="stable")[: int(empty * params.belts)]
        key[belt[border[belt] > 0]] = -1.0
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


def city_borders(blocks: np.ndarray, plots: np.ndarray, cities: np.ndarray, block: np.ndarray) -> np.ndarray:
    """Per block: the share of the nearest plots that are outside the most common city among them."""
    _, near = cKDTree(plots).query((blocks + 0.5) * block, k=min(48, len(plots)), workers=-1)
    own = np.sort(cities[near], axis=1)
    # the longest run of equal ids per row
    run = np.ones(len(own), np.int64)
    longest = run.copy()
    for i in range(1, own.shape[1]):
        run = np.where(own[:, i] == own[:, i - 1], run + 1, 1)
        longest = np.maximum(longest, run)
    return 1 - longest / own.shape[1]


def fill(points: np.ndarray, land: np.ndarray, cities: np.ndarray, params: PlacementParams) -> tuple[np.ndarray, int]:
    """The plots of one territory, and the number of blocks left empty. `points` are in cells, like the land."""
    cells, empty = choose_cells(land, len(points), params)
    plots = assign(points, cells, params.block_points)
    if params.belts > 0 and len(np.unique(cities)) > 1:
        # the assignment moves the borders between cities, so belts need a first round to show where they are
        border = city_borders(land, plots, cities, np.asarray(params.block))
        cells, empty = choose_cells(land, len(points), params, border)
        plots = assign(points, cells, params.block_points)
    return plots, empty


def plan_spawn(plots_m: np.ndarray, params: PlacementParams) -> tuple[np.ndarray, dict]:
    """The spawn centre (m): the place nearest the middle of all plots that has room for the green."""
    tree = cKDTree(plots_m)
    centre = np.median(plots_m, axis=0)
    room = params.spawn_radius_m + params.spawn_margin_m
    lo, hi = plots_m.min(axis=0) - 2 * room, plots_m.max(axis=0) + 2 * room
    gx, gz = np.meshgrid(*(np.arange(a, b, params.spawn_step_m) for a, b in zip(lo, hi, strict=True)), indexing="ij")
    grid = np.column_stack([gx.ravel(), gz.ravel()])
    off = np.linalg.norm(grid - centre, axis=1)
    order = np.argsort(off)
    for part in np.array_split(order, len(order) // 50_000 + 1):
        clear, _ = tree.query(grid[part])
        if (clear >= room).any():
            i = int(np.argmax(clear >= room))
            return grid[part[i]], {"clearance_m": float(clear[i]), "from_centre_m": float(off[part[i]])}
    raise AssertionError("there is always room outside the plots")


def place(
    arrangement: np.ndarray,
    params: PlacementParams,
    regions: np.ndarray,
    cities: np.ndarray,
    vectors: np.ndarray,
) -> tuple[np.ndarray, dict, list[dict]]:
    """Plots, metrics and landforms. `regions` and `cities` are group ids; `vectors` say how alike accounts are."""
    n = len(arrangement)
    if n < 2:
        raise ValueError("placement needs at least 2 points")
    pitch = np.asarray(params.cell_pitch, dtype=np.float64)
    block = np.asarray(params.block, dtype=np.int64)
    block_m = block * pitch
    # Squeeze each axis by its pitch, relative to x, so a scale keeps its meaning along x.
    squeezed = arrangement * (pitch[0] / pitch)
    unit_m = find_scale(squeezed, int(np.ceil(n / params.occupancy)), params.halo_cells, params.block)[0] * pitch[0]

    territory = territories.cut(
        arrangement, regions, params.cut_step_m / unit_m, params.cut_blur_m / unit_m, params.min_territory
    )
    narrow, wide = params.gap_m
    while True:
        members = [np.flatnonzero(territory == t) for t in range(int(territory.max()) + 1)]
        centres = [squeezed[m].mean(axis=0) for m in members]
        sized = [
            find_scale(squeezed[m] - c, int(np.ceil(len(m) / params.occupancy)), params.halo_cells, params.block)
            for m, c in zip(members, centres, strict=True)
        ]
        # cubed, so most gaps are narrow and a few are very wide
        unlike = territories.differences(vectors, territory, np.array(centres) * pitch)
        at, stuck = territories.spread(
            [land for _, land in sized],
            block_m,
            np.array(centres) * unit_m * pitch / pitch[0],
            narrow + (wide - narrow) * unlike**3,
            params.spread_rounds,
        )
        if not stuck:
            break
        # a territory without room beside its neighbour becomes a part of it
        small, large = sorted(stuck[0], key=lambda t: len(members[t]))
        territory[territory == small] = large
        territory = np.unique(territory, return_inverse=True)[1]
    count = len(members)

    with processes() as pool:
        filled = list(
            pool.map(
                fill,
                [(squeezed[m] - c) * scale for m, c, (scale, _) in zip(members, centres, sized, strict=True)],
                [land for _, land in sized],
                [cities[m] for m in members],
                [params] * count,
            )
        )

    plots = np.empty((n, 2), np.int64)
    # Territories move by whole blocks only, so cells stay in their blocks.
    for m, (own, _), c in zip(members, filled, at, strict=True):
        plots[m] = own + np.round(c / block_m).astype(np.int64) * block
    plots -= (plots.min(axis=0) // block) * block
    if len(np.unique(plots[:, 0] * (1 << 32) + plots[:, 1])) != n:
        raise AssertionError("two territories share a cell")

    plots_m = (plots + 0.5) * pitch
    spawn_m, spawn = plan_spawn(plots_m, params)
    spawn_cell = np.floor(spawn_m / pitch).astype(np.int64)
    landforms = [{"kind": "spawn", "cell": spawn_cell.tolist(), "radius_m": params.spawn_radius_m}]

    sample = np.random.default_rng(params.seed).choice(n, size=min(20_000, n), replace=False)
    k = min(10, n - 1)
    _, near_d = cKDTree(arrangement).query(arrangement[sample], k=k + 1)
    _, near_p = cKDTree(plots_m).query(plots_m[sample], k=k + 1)
    kept = np.mean([len(set(a[1:]) & set(b[1:])) / k for a, b in zip(near_d, near_p, strict=True)])
    extent = plots.max(axis=0) + 1
    _, per_block = np.unique(plots // block, axis=0, return_counts=True)
    size = int(block.prod())
    land_blocks_all = sum(len(land) for _, land in sized)
    empty_blocks = sum(empty for _, empty in filled)
    metrics = {
        "territories": count,
        "territory_sizes": sorted((len(m) for m in members), reverse=True),
        "scale_spread": [float(f(scale for scale, _ in sized) * pitch[0] / unit_m) for f in (min, max)],
        "land_blocks": land_blocks_all,
        "land_cells": land_blocks_all * size,
        "empty_blocks": empty_blocks,
        "empty_cells": land_blocks_all * size - n - empty_blocks * size,
        "extent_cells": extent.tolist(),
        "extent_m": (extent * pitch).tolist(),
        "fill": n / float(extent[0] * extent[1]),
        "plots_per_block": np.bincount(per_block, minlength=size + 1)[1:].tolist(),
        "neighbours_kept": float(kept),
        "spawn": {**spawn, "cell": spawn_cell.tolist()},
    }
    return plots.astype(np.int32), metrics, landforms


def run(build: Build, params: PlacementParams) -> dict:
    membership = build.load("membership")
    plots, metrics, landforms = place(
        build.load("arrangement"), params, membership[:, 0], membership[:, 1], build.load("similarity")
    )
    build.save("plots", plots)
    build.write_json("landforms.json", {"landforms": landforms}, indent=2)
    return metrics
