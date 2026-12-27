"""The steps together: real layers on a planted graph, fake layers, and skipping what is done."""

import json
from pathlib import Path

import numpy as np
import pytest
from sklearn.metrics import adjusted_rand_score

from garden_map import about, export, pipeline
from garden_map.build import Build, ContractError, validate_aligned
from garden_map.pipeline import Config

FIXTURE = Path(__file__).parents[2] / "fixture.toml"


def test_real_layers_find_planted_communities(tmp_path: Path) -> None:
    build = Build(tmp_path)
    config = Config(
        fake=frozenset({"source", "profiles", "consent", "cards"}),
        params={
            "source": {"accounts": 3000, "communities": 12},
            "eligibility": {"min_edges": 10},
            "similarity": {"dims_per_side": 16, "min_column_df": 2},
            "grouping": {"min_size": [100, 100, 100]},
            "arrangement": {"early_iterations": 100, "iterations": 200},
            "placement": {"block_points": 200, "min_territory": 100, "spread_rounds": 60},
            "naming": {"complete": False},
        },
    )
    pipeline.run(build, config)
    assert validate_aligned(build) == ["eligible", "similarity", "membership", "arrangement", "plots", "groups"]
    truth = np.load(build.path("fake_truth.npy"))[build.eligible()]
    assert adjusted_rand_score(truth, build.load("membership")[:, 0]) > 0.8
    assert build.read_json("report.json")["metrics"]["region"]["edge_weight_inside"] > 0.8


@pytest.fixture(scope="module")
def fixture_build(tmp_path_factory: pytest.TempPathFactory) -> Build:
    """The independence test: any layer can be replaced by a trivial one and the contracts still hold."""
    build = Build(tmp_path_factory.mktemp("fixture"))
    pipeline.run(build, pipeline.read_config(FIXTURE))
    return build


def test_the_export_repeats_the_contracts(fixture_build: Build) -> None:
    build, out = fixture_build, fixture_build.path("export")
    n = len(build.eligible())
    assert np.fromfile(out / "plots.i32", np.int32).reshape(-1, 2).tolist() == build.load("plots").tolist()
    assert np.fromfile(out / "membership.i32", np.int32).shape == (n * 3,)
    assert (out / "dids.txt").read_text().splitlines() == build.dids(build.eligible())
    groups = json.loads((out / "groups.json").read_text())
    assert {g["id"] for g in groups} == set(build.groups().column("id").to_pylist())
    meta = json.loads((out / "export.json").read_text())
    assert meta["accounts"] == n
    assert meta["placement"]["cell_pitch"] == [17.75, 19.875]


def test_the_about_window_has_no_accounts_in_it(fixture_build: Build) -> None:
    picture = about.picture(fixture_build)
    assert "did:" not in json.dumps(picture)
    assert sum(region["size"] for region in picture["groups"][0]) == len(fixture_build.eligible())


def test_a_finished_build_runs_nothing(fixture_build: Build, capsys: pytest.CaptureFixture) -> None:
    pipeline.run(fixture_build, pipeline.read_config(FIXTURE))
    assert "running" not in capsys.readouterr().out


def test_a_changed_parameter_reruns_what_depends_on_it() -> None:
    config = pipeline.read_config(FIXTURE)
    before = pipeline.keys(config)
    after = pipeline.keys(Config(config.fake, {**config.params, "placement": {"block_points": 301}}))
    changed = {step for step, key in before.items() if after[step] != key}
    assert changed == {"placement", "spawn", "report", "export"}


def test_a_stopped_step_runs_again(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    config = pipeline.read_config(FIXTURE)
    build = Build(tmp_path)
    pipeline.run(build, config, until="eligibility")

    def stop(*_args: object) -> dict:
        raise KeyboardInterrupt

    monkeypatch.setattr(pipeline, "method_of", lambda *_args: pipeline.Method(stop, pipeline.fakes.FakeParams, ()))
    build.path("eligibility.json").unlink()
    with pytest.raises(KeyboardInterrupt):
        pipeline.run(build, Config(frozenset(), {}), until="eligibility")
    monkeypatch.undo()
    assert not dict(pipeline.status(build, config))["eligibility"]


def test_no_step_writes_where_its_metrics_go() -> None:
    written = {w for step in pipeline.STEPS for w in step.writes}
    assert written.isdisjoint(f"{step.name}.json" for step in pipeline.STEPS)


def test_unknown_steps_and_parameters_are_refused(tmp_path: Path) -> None:
    file = tmp_path / "wrong.toml"
    file.write_text("[plcaement]\nseed = 1\n")
    with pytest.raises(SystemExit, match="plcaement"):
        pipeline.read_config(file)
    with pytest.raises(SystemExit, match="sede"):
        pipeline.keys(Config(frozenset(), {"placement": {"sede": 1}}))


def test_landforms_must_not_lie_on_plots(fixture_build: Build) -> None:
    build = fixture_build
    good = build.read_json("landforms.json")
    build.write_json(
        "landforms.json", {"landforms": [{**good["landforms"][0], "cell": build.load("plots")[0].tolist()}]}
    )
    with pytest.raises(ContractError, match="plot cell"):
        export.run(build, export.ExportParams())
    build.write_json("landforms.json", good, indent=2)


def test_rows_from_another_eligible_set_are_rejected(fixture_build: Build) -> None:
    build = fixture_build
    nodes = build.eligible()
    build.save_nodes("eligible", nodes[:-1])
    with pytest.raises(ContractError, match="eligible set"):
        build.load("arrangement")
    build.save_nodes("eligible", nodes)
