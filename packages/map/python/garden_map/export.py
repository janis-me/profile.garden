"""Hand-off to the TypeScript bake (`packages/map/src/bake`): contracts C, E and L in a language-neutral layout.

The bake turns this into the snapshot (contract F). Nothing here is new data; it only changes the file format, so the
bake needs no numpy or parquet reader. Row i of every array is the same account.

    export/
      export.json      counts, attribution, and the placement parameters the bake checks against core
      plots.i32        int32 (n, 2) lattice cells (contract E)
      landforms.json   {landforms: [{kind: "spawn", cell: [cx, cz], radius_m}]} (contract E)
      dids.txt         one DID per line
      membership.i32   int32 (n, 3) group number per level: region, city, neighbourhood (contract C)
      groups.json      [{id, level, parent, size, name, keywords, description, adult}]; id is "L<level>-<number>"

Names, keywords and descriptions come from contract L (naming.py) and are empty for groups without a name. `adult` marks
a group of mostly adult content.
"""

from __future__ import annotations

import json
import shutil
from dataclasses import dataclass

import numpy as np

from garden_map.build import Build, validate_aligned

NO_NAME = {"name": "", "keywords": [], "description": "", "adult": False}


@dataclass(frozen=True)
class ExportParams:
    pass


def run(build: Build, _params: ExportParams) -> dict:
    validate_aligned(build)
    out = build.path("export")
    out.mkdir(exist_ok=True)

    shutil.copyfile(build.path("landforms.json"), out / "landforms.json")
    build.load("plots").astype(np.int32).tofile(out / "plots.i32")
    build.load("membership").astype(np.int32).tofile(out / "membership.i32")
    eligible = build.eligible()
    (out / "dids.txt").write_text("\n".join(build.dids(eligible)) + "\n")

    names = build.read_json("names.json")
    g = build.groups().to_pydict()
    rows = [
        {"id": gid, "level": level, "parent": parent, "size": size, **names.get(gid, NO_NAME)}
        for gid, level, parent, size in zip(g["id"], g["level"], g["parent"], g["size"], strict=True)
    ]
    build.write_json("export/groups.json", rows)

    network = json.loads((build.network_dir / "network.json").read_text())
    counts = {
        "accounts": len(eligible),
        "groups": len(rows),
        "named": sum(1 for r in rows if r["name"]),
        "adult": sum(1 for r in rows if r["adult"]),
    }
    attribution = [a for a in [network.get("attribution", "")] if a]
    placement = build.read_json("placement.json")["params"]
    build.write_json("export/export.json", {**counts, "attribution": attribution, "placement": placement}, indent=2)
    return counts
