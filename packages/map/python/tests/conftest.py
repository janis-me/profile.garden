from collections.abc import Callable
from pathlib import Path

import numpy as np
import pytest

from garden_map import fakes
from garden_map.build import Build


@pytest.fixture
def fake_build(tmp_path: Path) -> Callable[[int, int], Build]:
    """Makes a follow graph from made-up accounts, all of them eligible."""

    def make(accounts: int, communities: int) -> Build:
        build = Build(tmp_path)
        fakes.network(build, accounts, communities)
        build.save_nodes("candidates", np.arange(accounts))
        build.save_nodes("eligible", np.arange(accounts))
        return build

    return make
