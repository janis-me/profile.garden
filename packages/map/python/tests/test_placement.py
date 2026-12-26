"""One cell per account, territories with gaps between them, and the spawn."""

from dataclasses import replace

import numpy as np
import pytest

from garden_map import territories
from garden_map.placement import PlacementParams, place

PARAMS = PlacementParams(block_points=200, min_territory=500, spread_rounds=80)
PITCH = np.asarray(PARAMS.cell_pitch)


def one_region(points: np.ndarray, params: PlacementParams = PARAMS):
    none = np.zeros(len(points), np.int64)
    return place(points, params, none, none, np.ones((len(points), 2), np.float32))


def test_placement_keeps_proportions_in_meters() -> None:
    """A square arrangement becomes a square in meters, although cells are longer along z than along x."""
    _, metrics, _ = one_region(np.random.default_rng(1).random((16000, 2)))
    width_m, depth_m = metrics["extent_m"]
    assert abs(width_m / depth_m - 1) < 0.05


def test_placement_leaves_whole_blocks_empty() -> None:
    """Most empty space is whole blocks, the rest single cells. Cells stay unique and in their blocks."""
    points = np.random.default_rng(2).random((6000, 2))
    plots, metrics, _ = one_region(points)
    assert len(np.unique(plots, axis=0)) == len(plots)
    assert plots.min() >= 0
    size = PARAMS.block[0] * PARAMS.block[1]
    spare = metrics["land_cells"] - len(plots)
    assert metrics["empty_blocks"] * size + metrics["empty_cells"] == spare
    assert metrics["empty_blocks"] * size > 0.6 * spare
    # every land block that was not left empty holds plots
    assert sum(metrics["plots_per_block"]) == metrics["land_blocks"] - metrics["empty_blocks"]
    assert len(plots) / metrics["land_cells"] == pytest.approx(PARAMS.occupancy, abs=0.02)


def test_regions_become_territories_with_a_gap_and_the_spawn_between_them() -> None:
    rng = np.random.default_rng(3)
    points = rng.random((9000, 2))
    # three stripes that touch; the third has little in common with the others
    region = np.minimum((points[:, 0] * 3).astype(np.int64), 2)
    vectors = np.array([[1, 0.2], [1, 0], [-1, 0]], np.float32)[region]
    plots, metrics, [spawn] = place(points, replace(PARAMS, cut_step_m=15, cut_blur_m=45), region, region, vectors)
    assert metrics["territories"] == 3
    at = plots * PITCH
    # the stripes run along z, so the gaps are the two widest strips without a plot
    x = np.unique(at[:, 0])
    first, second = sorted(np.argsort(np.diff(x))[-2:])
    near, far = np.diff(x)[[first, second]]
    assert PARAMS.gap_m[0] * 0.6 < near <= far
    assert np.linalg.norm(at - np.asarray(spawn["cell"]) * PITCH, axis=1).min() >= PARAMS.spawn_radius_m


def test_strays_belong_to_the_territory_they_live_in() -> None:
    rng = np.random.default_rng(4)
    points = rng.random((4000, 2)) * [2000, 1000]
    region = (points[:, 0] > 1000).astype(np.int64)
    strays = rng.choice(np.flatnonzero(points[:, 0] < 800), 100, replace=False)
    region[strays] = 1
    territory = territories.cut(points, region, step=40, blur=100, min_size=500)
    assert territory.max() == 1
    assert len(np.unique(territory[points[:, 0] < 800])) == 1


def test_unlike_neighbours_are_the_most_different() -> None:
    vectors = np.array([[1, 0], [0.9, 0.1], [0, 1], [-1, 0]], np.float32)
    unlike = territories.differences(vectors, np.arange(4), np.array([[0, 0], [1, 0], [2, 0], [3, 0]]))
    assert unlike[0, 1] == 0
    assert unlike[0, 1] < unlike[1, 2] < unlike[0, 3] < 1
    assert (unlike == unlike.T).all()
