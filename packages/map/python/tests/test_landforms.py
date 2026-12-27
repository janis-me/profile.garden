"""The green at the start lies beside a town, on no block with a plot."""

import numpy as np
import pytest

from garden_map.landforms import LandformsParams, plan_spawn

PARAMS = LandformsParams()
PITCH = np.asarray(PARAMS.cell_pitch)


def town(x: int, z: int, width: int, depth: int) -> np.ndarray:
    return np.stack(np.meshgrid(np.arange(x, x + width), np.arange(z, z + depth)), axis=-1).reshape(-1, 2)


def test_the_green_lies_at_the_edge_of_a_town() -> None:
    # two towns with a wide gap around the middle of the world, and one lonely plot in it
    plots = np.concatenate([town(0, 0, 40, 40), town(100, 0, 40, 40), [[70, 20]]])
    at, spawn = plan_spawn(plots, PARAMS)
    away = np.linalg.norm((plots + 0.5) * PITCH - at, axis=1).min()
    assert PARAMS.spawn_radius_m + PARAMS.spawn_margin_m < away < 120
    assert spawn["plots_near"] >= PARAMS.town_plots


def test_a_world_without_a_town_has_a_green_too() -> None:
    at, spawn = plan_spawn(town(0, 0, 8, 4), PARAMS)
    assert spawn["plots_near"] == pytest.approx(32)
    assert np.isfinite(at).all()
