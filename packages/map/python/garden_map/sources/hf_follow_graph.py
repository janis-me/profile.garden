"""Source: the Hugging Face dataset `artaquest/bluesky-follow-graph` (CC BY 4.0, ArtaQuest Foundation).

A full crawl of Bluesky follow records (November 2026): 2.73B follows with creation times between 47.3M accounts,
as CSV chunks. This module downloads it (resumable, sha256-checked) and converts it into contract A.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pyarrow as pa
import pyarrow.csv as pacsv
import pyarrow.parquet as pq

from garden_map.build import Build

REPO = "artaquest/bluesky-follow-graph"
RESOLVE = f"https://huggingface.co/datasets/{REPO}/resolve/main"
TREE = f"https://huggingface.co/api/datasets/{REPO}/tree/main"
ATTRIBUTION = "Follow graph: ArtaQuest Foundation, bluesky-follow-graph (CC BY 4.0)"
# Days since 2023-01-01 of the documented crawl start (2026-11-15).
CRAWL_DAY = 1414
EPOCH_US = 1672531200 * 1_000_000
US_PER_DAY = 86_400 * 1_000_000


@dataclass(frozen=True)
class SourceParams:
    # Folder of the raw dataset (60 GB), shared by all builds; relative to packages/map.
    raw: str = "data/sources/bluesky-follow-graph"


def _remote_files() -> dict[str, tuple[int, str | None]]:
    """path -> (size, sha256 or None) for every file of the dataset."""
    out: dict[str, tuple[int, str | None]] = {}
    stack = [""]
    while stack:
        sub = stack.pop()
        with urllib.request.urlopen(f"{TREE}/{sub}".rstrip("/"), timeout=60) as r:
            for entry in json.load(r):
                if entry["type"] == "directory":
                    stack.append(entry["path"])
                else:
                    out[entry["path"]] = (entry["size"], (entry.get("lfs") or {}).get("oid"))
    return out


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(1 << 24):
            h.update(chunk)
    return h.hexdigest()


def download(target: Path) -> None:
    """Download graph_meta.json, accounts.csv and every edge chunk into `target`, resuming partial files."""
    files = {p: v for p, v in _remote_files().items() if p in ("graph_meta.json", "accounts.csv") or "/edges_" in p}
    for rel, (size, sha) in sorted(files.items()):
        dest = target / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        have = dest.stat().st_size if dest.exists() else 0
        if have < size:
            req = urllib.request.Request(f"{RESOLVE}/{rel}", headers={"Range": f"bytes={have}-"})
            with urllib.request.urlopen(req, timeout=120) as r, open(dest, "ab") as f:
                shutil.copyfileobj(r, f, length=1 << 24)
        if dest.stat().st_size != size:
            raise OSError(f"{rel}: size {dest.stat().st_size}, expected {size}")
        if sha and _sha256(dest) != sha:
            raise OSError(f"{rel}: sha256 mismatch")
        print(f"ok {rel}", flush=True)


def run(build: Build, params: SourceParams) -> dict:
    raw = Path(params.raw)
    download(raw)
    return convert(raw, build)


def convert(source: Path, build: Build) -> dict:
    """CSV chunks -> contract A. Edges keep the dataset order (sorted by creation time)."""
    meta = json.loads((source / "graph_meta.json").read_text())
    out = build.network_dir

    dids = pacsv.read_csv(source / "accounts.csv").column("did")
    full = pa.array(["did:plc:" + d if ":" not in d else d for d in dids.to_pylist()])
    pq.write_table(pa.table({"did": full}), out / "accounts.parquet")

    names = {"src": "edges.src.i32", "dst": "edges.dst.i32", "day": "edges.day.i16"}
    tmp = {k: out / f"{v}.part" for k, v in names.items()}
    rows = 0
    with open(tmp["src"], "wb") as fs, open(tmp["dst"], "wb") as fd, open(tmp["day"], "wb") as ft:
        for chunk in meta["chunks"]:
            # created_us = first_created_us + cumsum(dt) - dt[0] within one chunk
            first_us = int(chunk["first_created_us"])
            carry, first_dt = 0, None
            reader = pacsv.open_csv(
                source / chunk["file"],
                read_options=pacsv.ReadOptions(block_size=1 << 27),
                convert_options=pacsv.ConvertOptions(
                    column_types={"follower_id": pa.int32(), "followed_id": pa.int32(), "dt": pa.uint64()}
                ),
            )
            for batch in reader:
                dt = batch.column(2).to_numpy().astype(np.int64)
                if first_dt is None:
                    first_dt = int(dt[0])
                cs = np.cumsum(dt) + carry
                carry = int(cs[-1])
                day = (first_us + cs - first_dt - EPOCH_US) // US_PER_DAY
                batch.column(0).to_numpy().astype(np.int32).tofile(fs)
                batch.column(1).to_numpy().astype(np.int32).tofile(fd)
                day.astype(np.int16).tofile(ft)
                rows += len(dt)
            print(f"converted {chunk['file']}", flush=True)
    if rows != sum(int(c["rows"]) for c in meta["chunks"]):
        raise ValueError(f"converted {rows} rows, graph_meta lists a different total")
    for k, v in names.items():
        tmp[k].rename(out / v)
    build.write_network_meta(
        source=REPO,
        attribution=ATTRIBUTION,
        accounts=len(full),
        edges=rows,
        crawl_day=CRAWL_DAY,
    )
    return {"accounts": len(full), "edges": rows}
