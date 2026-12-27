"""Groups, what describes them, and their names."""

import json
from collections.abc import Callable
from pathlib import Path

import numpy as np
import scipy.sparse as sp

from garden_map import cards, grouping, naming
from garden_map.build import Build


def test_small_groups_join_the_one_they_are_linked_to() -> None:
    labels = np.repeat([0, 1, 2], [50, 50, 5])
    links = np.zeros((105, 105), np.float32)
    links[100:, 50:60] = links[50:60, 100:] = 1
    links[0, 100] = links[100, 0] = 1
    merged = grouping.merge_small(sp.csr_matrix(links), labels, 10)
    assert merged.tolist() == [0] * 50 + [1] * 55


def test_detached_pieces_join_the_neighbourhood_around_them() -> None:
    rng = np.random.default_rng(0)
    left, right = rng.random((500, 2)), rng.random((500, 2)) + [1, 0]
    stray = rng.normal((1.5, 0.5), 0.01, (10, 2))
    hood = np.repeat([0, 1, 0], [500, 500, 10])
    touch = grouping.touching_graph(np.concatenate([left, right, stray]), 8)
    joined = grouping.join_pieces(touch, hood, 50, 5)
    assert (joined[1000:] == 1).all()
    assert (joined[:1000] == hood[:1000]).mean() > 0.98


def test_anchor_scores_prefer_accounts_followed_by_one_group_only() -> None:
    # Account 1 is followed as much as each group's own account, but by both groups, so it is less distinctive.
    scores = cards.ctfidf(np.array([[50, 50, 0], [0, 50, 50]]))
    assert np.argmax(scores[0]) == 0
    assert np.argmax(scores[1]) == 2


def test_words_of_a_bio_leave_out_links_and_handles() -> None:
    assert cards.words("Painter, see https://x.test/a or @me.test") == {"painter", "see", "or"}


def card(gid: str, parent: str | None, anchors: str) -> dict:
    return {"id": gid, "parent": parent, "anchors": [{"did": a} for a in anchors]}


def entry(name: str, anchors: str, level: int = 0) -> dict:
    return {
        "level": level,
        "name": name,
        "keywords": ["x"],
        "description": "People of a kind.",
        "adult": False,
        "anchors": naming.anchors_of(card("", None, anchors)),
    }


def test_names_stay_with_their_community(fake_build: Callable[..., Build], tmp_path: Path) -> None:
    build = fake_build(10, 1)
    store = tmp_path / "store.json"
    store.write_text(json.dumps([entry("Old Town", "abcd"), entry("Harbour", "efgh")]))
    rows = [card("L0-0", None, "abcx"), card("L0-1", None, "yzuv"), card("L1-0", "L0-0", "abcx")]
    build.write_json("group-cards.json", rows)
    naming.run(build, naming.NamingParams(complete=False), store)
    # an only child is named like its parent
    assert {g: n["name"] for g, n in build.read_json("names.json").items()} == {"L0-0": "Old Town", "L1-0": "Old Town"}
    assert [c["id"] for c in build.read_json("to-name.json")] == ["L0-1"]

    answer = {"id": "L0-1", "name": "old town", "keywords": ["y"], "description": "Somebody else.", "adult": False}
    assert "taken" in naming.add(build, [answer], store)[0]
    assert naming.add(build, [{**answer, "name": "New Town"}], store) == []
    naming.run(build, naming.NamingParams(), store)
    assert build.read_json("names.json")["L0-1"]["name"] == "New Town"
