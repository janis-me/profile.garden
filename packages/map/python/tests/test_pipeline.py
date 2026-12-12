import json
from pathlib import Path

import numpy as np
import pytest
from sklearn.metrics import adjusted_rand_score

from garden_map import arrangement, consent, eligibility, export, fakes, grouping, naming, placement, similarity
from garden_map.build import Build, ContractError, validate_aligned


@pytest.fixture(scope="module")
def real_build(tmp_path_factory: pytest.TempPathFactory) -> Build:
    """Every real layer on a small planted-partition graph."""
    build = Build(tmp_path_factory.mktemp("real"))
    fakes.network(build, accounts=3000, communities=12)
    eligibility.run(build, eligibility.EligibilityParams(min_edges=10))
    stats = eligibility.account_stats(build)
    similarity.run(build, similarity.SimilarityParams(dims_per_side=16, min_column_df=2), stats["last_follow_day"])
    grouping.run(build, grouping.GroupingParams(resolutions=(1.0, 0.3, 0.05), min_size=20))
    arrangement.run(build, arrangement.ArrangementParams(early_iterations=100, iterations=200))
    placement.run(build, placement.PlacementParams(block_points=200))
    return build


def test_real_layers_produce_valid_contracts(real_build: Build) -> None:
    assert validate_aligned(real_build) == ["eligible", "similarity", "membership", "arrangement", "plots", "groups"]


def test_grouping_recovers_planted_communities(real_build: Build) -> None:
    truth = np.load(real_build.path("fake_truth.npy"))[real_build.eligible()]
    hoods = real_build.load("membership")[:, 2]
    assert adjusted_rand_score(truth, hoods) > 0.8


def test_layer_metrics_are_recorded(real_build: Build) -> None:
    for step in ("eligibility", "similarity", "grouping", "arrangement", "placement"):
        assert real_build.path(f"{step}.json").exists()


def test_fake_layers_produce_valid_contracts(tmp_path: Path) -> None:
    """The independence test: any layer can be replaced by a trivial one and the contracts still hold."""
    build = Build(tmp_path)
    fakes.network(build, accounts=500, communities=4)
    eligibility.run(build, eligibility.EligibilityParams(min_edges=1))
    fakes.similarity(build)
    fakes.grouping(build)
    fakes.arrangement(build)
    placement.run(build, placement.PlacementParams(block_points=100))
    assert "plots" in validate_aligned(build)

    out = export.run(build)
    n = len(build.eligible())
    assert np.fromfile(out / "plots.i32", np.int32).reshape(-1, 2).tolist() == build.load("plots").tolist()
    assert np.fromfile(out / "membership.i32", np.int32).shape == (n * 3,)
    assert (out / "dids.txt").read_text().splitlines() == build.dids(build.eligible())
    groups = json.loads((out / "groups.json").read_text())
    assert {g["id"] for g in groups} == set(build.groups().column("id").to_pylist())
    meta = json.loads((out / "export.json").read_text())
    assert meta["accounts"] == n
    assert meta["placement"]["cell_pitch"] == [17.75, 19.875]


def test_placement_keeps_proportions_in_meters() -> None:
    """A square arrangement becomes a square in meters, although cells are longer along z than along x."""
    points = np.random.default_rng(1).random((4000, 2))
    pitch = (17.75, 19.875)
    _, metrics = placement.place(points, placement.PlacementParams(block_points=200, cell_pitch=pitch))
    width_m, depth_m = metrics["extent_m"]
    assert abs(width_m / depth_m - 1) < 0.05
    width_cells, depth_cells = metrics["extent_cells"]
    assert width_cells / depth_cells == pytest.approx(pitch[1] / pitch[0], rel=0.05)


def test_rows_from_another_eligible_set_are_rejected(tmp_path: Path) -> None:
    build = Build(tmp_path)
    fakes.network(build, accounts=300, communities=3)
    eligibility.run(build, eligibility.EligibilityParams(min_edges=1))
    fakes.arrangement(build)
    build.save_eligible(build.eligible()[:-1])
    with pytest.raises(ContractError, match="eligible set"):
        build.load("arrangement")


def test_anchor_scores_prefer_accounts_followed_by_one_group_only() -> None:
    # Account 1 is followed as much as each group's own account, but by both groups, so it is less distinctive.
    counts = np.array([[50, 50, 0], [0, 50, 50]])
    scores = naming.ctfidf(counts)
    assert np.argmax(scores[0]) == 0
    assert np.argmax(scores[1]) == 2


def test_consent_excludes_gone_hidden_and_blocking_accounts(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    build = Build(tmp_path)
    fakes.network(build, accounts=200, communities=2)
    eligibility.run(build, eligibility.EligibilityParams(min_edges=1))
    dids = build.dids(build.eligible())
    gone, hidden, blocker = dids[0], dids[1], dids[2]

    def fake_profiles(wanted, _cache, **_kw):
        return {
            d: {
                "did": d,
                "handle": None if d == gone else f"{d[-4:]}.test",
                "name": "",
                "labels": ["!no-unauthenticated"] if d == hidden else [],
            }
            for d in wanted
        }

    monkeypatch.setattr(consent.appview, "profiles", fake_profiles)
    monkeypatch.setattr(consent.appview, "linking_dids", lambda *_a: iter([blocker, "did:plc:notinthemap"]))

    excluded = consent.run(build, consent.ConsentParams(optout_did="did:plc:project"))
    assert excluded == {gone, hidden, blocker}

    eligibility.run(build, eligibility.EligibilityParams(min_edges=1), build.path("exclude.txt"))
    assert not {gone, hidden, blocker} & set(build.dids(build.eligible()))


def test_resolution_scan_finds_the_planted_plateau(real_build: Build) -> None:
    rows = grouping.scan(real_build, grouping.ScanParams(resolutions=(0.2, 2.0, 50.0), seeds=2))
    # 12 planted communities: low resolutions agree on them across seeds, a very high one splits them further.
    assert [r["groups"] for r in rows[:2]] == [12, 12]
    assert all(r["seed_ari"] > 0.95 for r in rows[:2])
    assert rows[2]["groups"] > 12
