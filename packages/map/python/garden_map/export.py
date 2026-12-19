"""Hand-off to the TypeScript bake (`packages/map/src/bake`): contracts C, E and L in a language-neutral layout.

The bake turns this into the snapshot (contract F). Nothing here is new data; it only changes the file format, so the
bake needs no numpy or parquet reader. Row i of every array is the same account.

    export/
      export.json      counts, attribution, and the placement parameters the bake checks against core
      plots.i32        int32 (n, 2) lattice cells (contract E)
      landforms.json   {landforms: [{kind: "spawn", cell: [cx, cz], radius_m}]} (contract E)
      dids.txt         one DID per line
      membership.i32   int32 (n, 3) group number per level: region, city, neighbourhood (contract C)
      groups.json      [{id, level, parent, size, name, keywords}]; id is "L<level>-<number>"

Names and keywords come from `names.json` in the build (contract L: {group id: {name, keywords}}) once groups are
named and reviewed; until then they are empty.
"""

from __future__ import annotations

import json
import shutil
import time
from pathlib import Path

import numpy as np

from garden_map.build import Build, validate_aligned


def run(build: Build) -> Path:
    started = time.time()
    checked = validate_aligned(build)
    if "plots" not in checked or "groups" not in checked:
        raise SystemExit("export needs contracts C and E; run grouping and placement first")
    out = build.path("export")
    out.mkdir(exist_ok=True)

    plots = build.load("plots").astype(np.int32)
    shutil.copyfile(build.path("landforms.json"), out / "landforms.json")
    membership = build.load("membership").astype(np.int32)
    eligible = build.eligible()
    plots.tofile(out / "plots.i32")
    membership.tofile(out / "membership.i32")
    (out / "dids.txt").write_text("\n".join(build.dids(eligible)) + "\n")

    names_file = build.path("names.json")
    names = json.loads(names_file.read_text()) if names_file.exists() else {}
    g = build.groups().to_pydict()
    rows = [
        {
            "id": gid,
            "level": level,
            "parent": parent,
            "size": size,
            "name": names.get(gid, {}).get("name", ""),
            "keywords": names.get(gid, {}).get("keywords", []),
        }
        for gid, level, parent, size in zip(g["id"], g["level"], g["parent"], g["size"], strict=True)
    ]
    (out / "groups.json").write_text(json.dumps(rows, ensure_ascii=False))

    network = json.loads((build.network_dir / "network.json").read_text())
    placement = json.loads(build.path("placement.json").read_text())
    meta = {
        "accounts": len(eligible),
        "groups": len(rows),
        "named": sum(1 for r in rows if r["name"]),
        "attribution": [a for a in [network.get("attribution", "")] if a],
        "placement": placement["params"],
    }
    (out / "export.json").write_text(json.dumps(meta, indent=2))
    build.record("export", {}, {k: v for k, v in meta.items() if k != "placement"}, started)
    return out
