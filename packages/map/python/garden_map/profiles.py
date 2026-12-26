"""Public profiles of all candidates: consent reads the labels, naming the handles and bios.

The slowest step of a build (one request per 25 accounts), so the download is a file that only grows: a stopped run
continues where it was, and accounts of an earlier build in the same folder are not fetched again.
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass

import pyarrow as pa
import pyarrow.parquet as pq

from garden_map import appview
from garden_map.build import Build

SCHEMA = pa.schema(
    [
        ("did", pa.string()),
        ("handle", pa.string()),
        ("name", pa.string()),
        ("bio", pa.string()),
        ("labels", pa.list_(pa.string())),
    ]
)


@dataclass(frozen=True)
class ProfilesParams:
    # The public AppView allows about 3000 requests per 5 minutes and address.
    per_second: float = 9
    workers: int = 24


def run(build: Build, params: ProfilesParams) -> dict:
    dids = build.dids(build.nodes("candidates"))
    file = build.path("profiles.jsonl")
    have = {row["did"] for row in appview.cached_rows(file)}
    todo = [d for d in dids if d not in have]
    started = time.time()
    done = 0
    with open(file, "a") as f:
        # after a crash the last line may be cut off
        f.write("\n")
        for rows in appview.fetch_profiles(todo, params.per_second, params.workers):
            f.write("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows))
            f.flush()
            done += len(rows)
            left = (len(todo) - done) * (time.time() - started) / done / 60
            print(f"profiles: {done:,} of {len(todo):,}, about {left:.0f} min left", flush=True)

    row_of = {d: i for i, d in enumerate(dids)}
    rows: list[dict | None] = [None] * len(dids)
    for row in appview.cached_rows(file):
        i = row_of.get(row["did"])
        if i is not None:
            rows[i] = row
    pq.write_table(pa.Table.from_pylist(rows, schema=SCHEMA), build.path("profiles.parquet"), compression="zstd")
    return {"profiles": len(rows), "fetched": len(todo), "missing": sum(1 for r in rows if not r["handle"])}
