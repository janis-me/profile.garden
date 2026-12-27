"""Contract E, second part: land that belongs to the world rather than to an account (`landforms.json`).

For now that is the spawn, the green where new players start. It lies at the edge of a town, so the first gardens are a
short walk away, as near to the middle of the world as that is possible, and on no block that holds a plot. The bake
adds the road from the green to the town. Moving the green moves no plot, so this step can run again without a new
placement.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.spatial import cKDTree

from garden_map.build import Build


@dataclass(frozen=True)
class LandformsParams:
    # The green: its radius, and free ground between it and the blocks of the town (m).
    spawn_radius_m: float = 50.0
    spawn_margin_m: float = 20.0
    # A town lies beside it when this many plots are within this distance of its middle (m).
    town_plots: int = 120
    town_reach_m: float = 250.0
    # Step of the search (m), and how far from the middle of the world it looks first (m).
    step_m: float = 8.0
    search_m: float = 2000.0
    # Must equal the placement's: they are the world geometry of packages/core/src/world.ts.
    cell_pitch: tuple[float, float] = (17.75, 19.875)
    block: tuple[int, int] = (4, 2)


def plan_spawn(plots: np.ndarray, params: LandformsParams) -> tuple[np.ndarray, dict]:
    """The middle of the green (m) and its measures."""
    pitch = np.asarray(params.cell_pitch)
    block = np.asarray(params.block, dtype=np.int64)
    corners = np.unique(plots // block, axis=0) * block
    inside = np.stack(np.meshgrid(*(np.arange(b) for b in block), indexing="ij"), axis=-1).reshape(-1, 2)
    built = ((corners[:, None] + inside[None]).reshape(-1, 2) + 0.5) * pitch
    plots_m = (plots + 0.5) * pitch
    land, homes = cKDTree(built), cKDTree(plots_m)
    centre = np.median(plots_m, axis=0)
    # from a cell's middle to its far corner
    room = params.spawn_radius_m + params.spawn_margin_m + float(np.linalg.norm(pitch)) / 2
    world = float((plots_m.max(axis=0) - plots_m.min(axis=0)).max()) + 4 * room

    reach = params.search_m
    while True:
        steps = np.arange(-reach, reach + params.step_m, params.step_m)
        offsets = np.stack(np.meshgrid(steps, steps, indexing="ij"), axis=-1).reshape(-1, 2)
        away = np.linalg.norm(offsets, axis=1)
        order = np.argsort(away, kind="stable")
        at = centre + offsets[order]
        clear, _ = land.query(at)
        # right at the edge of built land, not somewhere in the open
        free = np.flatnonzero((clear >= room) & (clear < room + 2 * params.step_m))
        near = homes.query_ball_point(at[free], params.town_reach_m, return_length=True)
        towns = np.flatnonzero(near >= params.town_plots)
        if len(towns) or (len(near) and reach >= world):
            # a small world without a town takes the place with the most neighbours
            pick = int(towns[0]) if len(towns) else int(np.argmax(near))
            i = free[pick]
            return at[i], {
                "plots_near": int(near[pick]),
                "clearance_m": float(clear[i]),
                "from_centre_m": float(away[order[i]]),
            }
        reach *= 2


def run(build: Build, params: LandformsParams) -> dict:
    spawn_m, spawn = plan_spawn(build.load("plots").astype(np.int64), params)
    cell = np.floor(spawn_m / np.asarray(params.cell_pitch)).astype(np.int64).tolist()
    landforms = [{"kind": "spawn", "cell": cell, "radius_m": params.spawn_radius_m}]
    build.write_json("landforms.json", {"landforms": landforms}, indent=2)
    return {"spawn": {**spawn, "cell": cell}}
