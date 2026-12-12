"""`garden-map <build-dir> <step> [--param value ...]`: run one layer of the map bake.

Steps run in this order: source (hf-download, hf-convert, or fake-network), eligibility, consent, eligibility again
with `--exclude <build>/exclude.txt`, similarity, grouping-scan (optional, to choose resolutions), grouping,
arrangement, placement, cards, validate, export (the hand-off to the TypeScript bake). `fake-layers` writes fake
contracts B, C and D, for the independence test. Every step reads only the contracts of earlier steps, writes its own,
and records its parameters and metrics in `<step>.json`. Parameters are the fields of the step's Params dataclass.
"""

from __future__ import annotations

import argparse
import dataclasses
import json
import sys
from pathlib import Path
from typing import Any, get_type_hints

from garden_map import arrangement, consent, eligibility, export, fakes, grouping, naming, placement, similarity
from garden_map.build import Build, validate_aligned
from garden_map.sources import hf_follow_graph


def _params(cls: type, overrides: list[str]) -> Any:
    hints = get_type_hints(cls)
    values: dict[str, Any] = {}
    it = iter(overrides)
    for flag in it:
        name = flag.removeprefix("--").replace("-", "_")
        if name not in hints:
            raise SystemExit(f"unknown parameter {flag} for {cls.__name__}; known: {', '.join(hints)}")
        raw = next(it)
        values[name] = (
            tuple(float(v) for v in raw.split(",")) if "tuple" in str(hints[name]) else type(getattr(cls(), name))(raw)
        )
    return dataclasses.replace(cls(), **values)


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="garden-map", description=__doc__.splitlines()[0])
    ap.add_argument("build", type=Path, help="build directory")
    ap.add_argument(
        "step",
        choices=[
            "hf-download",
            "hf-convert",
            "fake-network",
            "eligibility",
            "consent",
            "similarity",
            "grouping-scan",
            "grouping",
            "arrangement",
            "placement",
            "cards",
            "validate",
            "export",
            "fake-layers",
        ],
    )
    ap.add_argument("--source", type=Path, help="raw dataset folder (hf-download, hf-convert)")
    ap.add_argument("--exclude", type=Path, help="file with DIDs to exclude, one per line (eligibility)")
    ap.add_argument("--accounts", type=int, default=5000, help="number of accounts (fake-network)")
    args, rest = ap.parse_known_args(argv)
    build = Build(args.build)

    match args.step:
        case "hf-download":
            hf_follow_graph.download(args.source)
        case "hf-convert":
            hf_follow_graph.convert(args.source, build)
        case "fake-network":
            fakes.network(build, accounts=args.accounts, communities=12)
        case "eligibility":
            eligibility.run(build, _params(eligibility.EligibilityParams, rest), args.exclude)
        case "consent":
            consent.run(build, _params(consent.ConsentParams, rest))
        case "similarity":
            stats = eligibility.account_stats(build)
            similarity.run(build, _params(similarity.SimilarityParams, rest), stats["last_follow_day"])
        case "grouping-scan":
            grouping.scan(build, _params(grouping.ScanParams, rest))
        case "grouping":
            grouping.run(build, _params(grouping.GroupingParams, rest))
        case "arrangement":
            arrangement.run(build, _params(arrangement.ArrangementParams, rest))
        case "placement":
            placement.run(build, _params(placement.PlacementParams, rest))
        case "cards":
            stats = eligibility.account_stats(build)
            naming.run(build, _params(naming.NamingParams, rest), stats["in_deg"])
        case "validate":
            print(json.dumps({"valid": validate_aligned(build)}))
        case "export":
            print(export.run(build))
        case "fake-layers":
            fakes.similarity(build)
            fakes.grouping(build)
            fakes.arrangement(build)
    step_file = build.path(f"{args.step}.json")
    if step_file.exists():
        print(step_file.read_text())


if __name__ == "__main__":
    main(sys.argv[1:])
