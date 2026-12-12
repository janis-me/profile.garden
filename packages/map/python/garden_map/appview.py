"""Minimal read-only clients for public atproto services, with an on-disk cache.

The game uses `@profile-garden/core` for live data; the bake only needs profiles and backlinks in bulk, so a small
stdlib client avoids a second language runtime in the pipeline.
"""

from __future__ import annotations

import json
import threading
import time
import urllib.parse
import urllib.request
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

PROFILES = "https://public.api.bsky.app/xrpc/app.bsky.actor.getProfiles"
CONSTELLATION = "https://constellation.microcosm.blue"
BATCH = 25


def get_json(url: str) -> dict:
    for attempt in range(5):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                # Bios can contain raw control characters, which strict JSON rejects.
                return json.loads(r.read().decode(), strict=False)
        except OSError:
            time.sleep(5 * (attempt + 1))
    raise OSError(f"giving up on {url[:80]}")


def _read_cache(cache_file: Path) -> dict[str, dict]:
    cache: dict[str, dict] = {}
    if cache_file.exists():
        for line in cache_file.read_text().splitlines():
            p = json.loads(line)
            cache[p["did"]] = p
    return cache


def profiles(dids: list[str], cache_file: Path, workers: int = 1, pause: float = 0.25) -> dict[str, dict]:
    """did -> {did, handle, name, bio, labels}. Accounts the AppView does not return get handle None.

    Resumable: every fetched batch is appended to `cache_file`. `workers` parallel requests, each followed by `pause`
    seconds; the public AppView allows about 3000 requests per 5 minutes per IP.
    """
    cache = _read_cache(cache_file)
    todo = [d for d in dict.fromkeys(dids) if d not in cache]
    lock = threading.Lock()

    def fetch(batch: list[str]) -> None:
        data = get_json(PROFILES + "?" + "&".join("actors=" + urllib.parse.quote(d) for d in batch))
        found = {p["did"]: p for p in data["profiles"]}
        rows = []
        for d in batch:
            p = found.get(d, {})
            rows.append(
                {
                    "did": d,
                    "handle": p.get("handle"),
                    "name": p.get("displayName") or "",
                    "bio": p.get("description") or "",
                    "labels": [lab["val"] for lab in p.get("labels", [])],
                }
            )
        with lock:
            fh.write("".join(json.dumps(r) + "\n" for r in rows))
            for r in rows:
                cache[r["did"]] = r
        time.sleep(pause)

    with open(cache_file, "a") as fh, ThreadPoolExecutor(max_workers=workers) as pool:
        list(pool.map(fetch, [todo[i : i + BATCH] for i in range(0, len(todo), BATCH)]))
    return {d: cache[d] for d in dids if d in cache}


def linking_dids(target: str, collection: str, path: str) -> Iterator[str]:
    """Every account with a `collection` record whose `path` points at `target` (Constellation backlink index)."""
    cursor = None
    while True:
        q = {"target": target, "collection": collection, "path": path, "limit": "100"}
        if cursor:
            q["cursor"] = cursor
        data = get_json(f"{CONSTELLATION}/links/distinct-dids?{urllib.parse.urlencode(q)}")
        yield from data["linking_dids"]
        cursor = data.get("cursor")
        if not cursor or not data["linking_dids"]:
            return
