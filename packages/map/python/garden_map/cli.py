"""The commands of the map bake.

    garden-map <build> run [--until <step>]   runs what is not done yet (pipeline.py)
    garden-map <build> status                 what is done
    garden-map <build> name <answers.jsonl>   puts names for groups into the store (naming.py)
    garden-map <build> about <folder>         numbers and a picture for the About window (about.py)

The steps and their parameters are in a TOML file, `--config`, `build.toml` by default.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from garden_map import about, naming, pipeline
from garden_map.build import Build


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(
        prog="garden-map", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("build", type=Path, help="build directory")
    ap.add_argument("--config", type=Path, default=Path("build.toml"))
    commands = ap.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run")
    run.add_argument("--until", choices=[s.name for s in pipeline.STEPS])
    commands.add_parser("status")
    name = commands.add_parser("name")
    name.add_argument("answers", type=Path, help="one JSON object per line")
    window = commands.add_parser("about")
    window.add_argument("folder", type=Path)
    args = ap.parse_args(argv)
    build = Build(args.build)

    match args.command:
        case "run":
            pipeline.run(build, pipeline.read_config(args.config), args.until)
        case "status":
            for step, done in pipeline.status(build, pipeline.read_config(args.config)):
                print(f"{'done' if done else 'open'}  {step}")
        case "about":
            about.write(build, args.folder)
        case "name":
            lines = args.answers.read_text().splitlines()
            wrong = naming.add(build, [json.loads(line) for line in lines if line.strip()])
            print("\n".join([*wrong, f"{len(build.read_json('to-name.json'))} groups still need a name"]))
            if wrong:
                raise SystemExit(1)


if __name__ == "__main__":
    main()
