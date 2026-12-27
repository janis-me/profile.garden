"""Runs the steps of a build in order, skips finished ones, and continues where a stopped or failed run left off.

A step is finished when `<step>.json` holds its current key and its outputs exist. The key is a hash of the step's
parameters, the code of its modules (without comments and layout) and the keys of the steps it reads, so a change
reruns exactly the steps it affects. The file is removed before a step starts and written after it ends: a step that
stops half-way counts as not done.

What a build does differently from the defaults in code is in a TOML file (`build.toml`, `fixture.toml`):

    fake = ["similarity"]   # steps that use their trivial stand-in from fakes.py
    [eligibility]           # parameters of a step
    active_days = 90
"""

from __future__ import annotations

import ast
import hashlib
import json
import time
import tomllib
from collections.abc import Callable
from dataclasses import asdict, dataclass, field, replace
from pathlib import Path
from types import ModuleType
from typing import Any

from garden_map import (
    appview,
    arrangement,
    cards,
    consent,
    eligibility,
    export,
    fakes,
    grouping,
    landforms,
    naming,
    placement,
    profiles,
    report,
    similarity,
    territories,
)
from garden_map import (
    build as build_module,
)
from garden_map.build import Build
from garden_map.sources import hf_follow_graph

Run = Callable[[Build, Any], dict]


@dataclass(frozen=True)
class Method:
    run: Run
    params: type
    code: tuple[ModuleType, ...]


@dataclass(frozen=True)
class Step:
    name: str
    reads: tuple[str, ...]
    writes: tuple[str, ...]
    method: Method
    fake: Method | None = None
    # Files outside the build directory that the step reads.
    files: tuple[Path, ...] = field(default=())


def _fake(run: Run) -> Method:
    return Method(run, fakes.FakeParams, (fakes,))


NETWORK = tuple(f"network/{f}" for f in ("accounts.parquet", "edges.src.i32", "edges.dst.i32", "edges.day.i16"))

STEPS: tuple[Step, ...] = (
    Step(
        "source",
        (),
        NETWORK,
        Method(hf_follow_graph.run, hf_follow_graph.SourceParams, (hf_follow_graph,)),
        _fake(fakes.source),
    ),
    Step(
        "stats",
        ("source",),
        ("account_stats.npz",),
        Method(eligibility.stats, eligibility.StatsParams, (eligibility,)),
    ),
    Step(
        "eligibility",
        ("stats",),
        ("candidates.npy",),
        Method(eligibility.run, eligibility.EligibilityParams, (eligibility,)),
    ),
    Step(
        "profiles",
        ("eligibility",),
        ("profiles.parquet",),
        Method(profiles.run, profiles.ProfilesParams, (profiles,)),
        _fake(fakes.layer(fakes.profiles)),
    ),
    Step(
        "consent",
        ("profiles",),
        ("eligible.npy",),
        Method(consent.run, consent.ConsentParams, (consent, appview)),
        Method(consent.everybody, consent.ConsentParams, (consent,)),
    ),
    Step(
        "similarity",
        ("source", "stats", "consent"),
        ("similarity.npz",),
        Method(similarity.run, similarity.SimilarityParams, (similarity,)),
        _fake(fakes.layer(fakes.similarity)),
    ),
    Step(
        "knn",
        ("similarity",),
        ("knn.npz",),
        Method(grouping.run_knn, grouping.KnnParams, (grouping,)),
    ),
    Step(
        "arrangement",
        ("similarity", "knn"),
        ("arrangement.npz",),
        Method(arrangement.run, arrangement.ArrangementParams, (arrangement,)),
        _fake(fakes.layer(fakes.arrangement)),
    ),
    Step(
        "grouping",
        ("knn", "arrangement"),
        ("membership.npz", "groups.parquet"),
        Method(grouping.run, grouping.GroupingParams, (grouping,)),
        _fake(fakes.layer(fakes.grouping)),
    ),
    Step(
        "placement",
        ("similarity", "arrangement", "grouping"),
        ("plots.npz",),
        Method(placement.run, placement.PlacementParams, (placement, territories)),
    ),
    Step(
        "spawn",
        ("placement",),
        ("landforms.json",),
        Method(landforms.run, landforms.LandformsParams, (landforms,)),
    ),
    Step(
        "cards",
        ("source", "stats", "profiles", "grouping"),
        ("group-cards.json",),
        Method(cards.run, cards.CardsParams, (cards, appview)),
        _fake(fakes.layer(fakes.cards)),
    ),
    Step(
        "naming",
        ("cards",),
        ("names.json",),
        Method(naming.run, naming.NamingParams, (naming,)),
        files=(naming.STORE,),
    ),
    Step(
        "report",
        ("similarity", "grouping", "placement"),
        (),
        Method(report.run, report.ReportParams, (report,)),
    ),
    Step(
        "export",
        ("placement", "spawn", "naming"),
        ("export/export.json",),
        Method(export.run, export.ExportParams, (export, build_module)),
    ),
)


@dataclass(frozen=True)
class Config:
    fake: frozenset[str]
    params: dict[str, dict[str, Any]]


def read_config(file: Path) -> Config:
    raw = tomllib.loads(file.read_text())
    fake = frozenset(raw.pop("fake", []))
    names = {s.name for s in STEPS}
    unknown = (fake | raw.keys()) - names
    if unknown:
        raise SystemExit(f"{file}: unknown steps {', '.join(sorted(unknown))}; known: {', '.join(names)}")
    for s in STEPS:
        if s.name in fake and s.fake is None:
            raise SystemExit(f"{file}: {s.name} has no fake")
    return Config(fake, raw)


def method_of(step: Step, config: Config) -> Method:
    return step.fake if step.fake and step.name in config.fake else step.method


def params_of(step: Step, config: Config) -> Any:
    cls = method_of(step, config).params
    given = config.params.get(step.name, {})
    unknown = given.keys() - cls.__dataclass_fields__.keys()
    if unknown:
        raise SystemExit(f"{step.name}: unknown parameters {', '.join(sorted(unknown))}")
    return replace(cls(), **{k: tuple(v) if isinstance(v, list) else v for k, v in given.items()})


def _code(module: ModuleType) -> str:
    """The code of a module without comments, layout and docstrings."""
    tree = ast.parse(Path(module.__file__ or "").read_text())
    for node in ast.walk(tree):
        if isinstance(node, ast.Module | ast.ClassDef | ast.FunctionDef) and ast.get_docstring(node) is not None:
            node.body = node.body[1:]
    return ast.dump(tree)


def keys(config: Config) -> dict[str, str]:
    """The key of every step, in order."""
    out: dict[str, str] = {}
    for step in STEPS:
        method = method_of(step, config)
        parts = [
            step.name,
            json.dumps(asdict(params_of(step, config)), sort_keys=True),
            *(_code(m) for m in method.code),
            *(f.read_text() if f.exists() else "" for f in step.files),
            *(out[r] for r in step.reads),
        ]
        out[step.name] = hashlib.sha256("\0".join(parts).encode()).hexdigest()[:16]
    return out


def finished(build: Build, step: Step, key: str) -> bool:
    record = build.path(f"{step.name}.json")
    return (
        record.exists()
        and json.loads(record.read_text()).get("key") == key
        and all(build.path(w).exists() for w in step.writes)
    )


def run(build: Build, config: Config, until: str | None = None) -> None:
    key_of = keys(config)
    for step in STEPS:
        key = key_of[step.name]
        if finished(build, step, key):
            print(f"{step.name}: done before", flush=True)
        else:
            print(f"{step.name}: running", flush=True)
            build.path(f"{step.name}.json").unlink(missing_ok=True)
            params = params_of(step, config)
            started = time.time()
            metrics = method_of(step, config).run(build, params)
            seconds = round(time.time() - started, 1)
            record = {"step": step.name, "key": key, "params": asdict(params), "metrics": metrics, "seconds": seconds}
            build.write_json(f"{step.name}.json", record, indent=2)
            print(f"{step.name}: {json.dumps(metrics, default=float)} in {seconds} s", flush=True)
        if step.name == until:
            return


def status(build: Build, config: Config) -> list[tuple[str, bool]]:
    return [(s.name, finished(build, s, k)) for s, k in zip(STEPS, keys(config).values(), strict=True)]
