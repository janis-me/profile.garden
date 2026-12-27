"""The data of the About window."""

import numpy as np

from garden_map import about


def test_a_cell_belongs_to_the_group_with_the_most_gardens_in_it() -> None:
    at = np.array([[0, 0], [0, 0], [0, 0], [2, 1]])
    land = about.raster(at, np.array([1, 0, 1, 2]), (2, 3))
    assert land.tolist() == [[1, about.NO_LAND, about.NO_LAND], [about.NO_LAND, about.NO_LAND, 2]]
