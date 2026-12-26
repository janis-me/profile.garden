"""Read-only clients for public atproto services, for bulk reads during a build.

The game uses `@profile-garden/core` for live data; a small stdlib client avoids a second language runtime in the
pipeline.
"""

from __future__ import annotations

import json
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Iterable, Iterator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

PROFILES = "https://public.api.bsky.app/xrpc/app.bsky.actor.getProfiles"
RELAY = "https://relay1.us-east.bsky.network"
PLC = "https://plc.directory"
CONSTELLATION = "https://constellation.microcosm.blue"
BATCH = 25
ATTEMPTS = 8


class NotFound(Exception):
    """The service answered that there is no such thing."""


class Pace:
    """At most `per_second` calls, over all threads."""

    def __init__(self, per_second: float) -> None:
        self.gap = 1 / per_second
        self.next = 0.0
        self.lock = threading.Lock()

    def wait(self) -> None:
        with self.lock:
            now = time.monotonic()
            at = max(now, self.next)
            self.next = at + self.gap
        time.sleep(at - now)


def get_json(url: str) -> dict:
    """GET with retries. A 400 or 404 is an answer (NotFound); everything else is worth another try."""
    for attempt in range(ATTEMPTS):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                # Bios can contain raw control characters, which strict JSON rejects.
                return json.loads(r.read().decode(), strict=False)
        except urllib.error.HTTPError as e:
            if e.code in (400, 404):
                raise NotFound(url[:120]) from e
        except (OSError, ValueError):
            pass
        time.sleep(min(60, 2 ** (attempt + 1)))
    raise OSError(f"giving up on {url[:120]}")


def _row(did: str, p: dict) -> dict:
    return {
        "did": did,
        "handle": p.get("handle"),
        "name": p.get("displayName") or "",
        "bio": p.get("description") or "",
        "labels": sorted({lab["val"] for lab in p.get("labels", []) if not lab.get("neg")}),
    }


def fetch_profiles(dids: Iterable[str], per_second: float = 5, workers: int = 8) -> Iterator[list[dict]]:
    """Rows {did, handle, name, bio, labels} in batches. An account the AppView does not return has handle None."""
    todo = list(dict.fromkeys(dids))
    pace = Pace(per_second)

    def fetch(batch: list[str]) -> list[dict]:
        pace.wait()
        data = get_json(PROFILES + "?" + "&".join("actors=" + urllib.parse.quote(d) for d in batch))
        found = {p["did"]: p for p in data["profiles"]}
        return [_row(d, found.get(d, {})) for d in batch]

    # In rounds, so that a stop or an error loses little and the queue of finished batches stays short.
    batches = [todo[i : i + BATCH] for i in range(0, len(todo), BATCH)]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for a in range(0, len(batches), 200):
            yield [row for rows in pool.map(fetch, batches[a : a + 200]) for row in rows]


def linking_dids(target: str, collection: str, path: str) -> Iterator[str]:
    """Every account with a `collection` record whose `path` points at `target` (Constellation backlink index)."""
    q = {"target": target, "collection": collection, "path": path, "limit": "100"}
    while True:
        data = get_json(f"{CONSTELLATION}/links/distinct-dids?{urllib.parse.urlencode(q)}")
        yield from data["linking_dids"]
        if not data.get("cursor") or not data["linking_dids"]:
            return
        q["cursor"] = data["cursor"]


def repos_with(collection: str) -> Iterator[str]:
    """Every account that the relay has seen with a record in `collection`. It may have been deleted since."""
    q = {"collection": collection, "limit": "2000"}
    while True:
        data = get_json(f"{RELAY}/xrpc/com.atproto.sync.listReposByCollection?{urllib.parse.urlencode(q)}")
        yield from (r["did"] for r in data["repos"])
        if not data.get("cursor"):
            return
        q["cursor"] = data["cursor"]


def _pds(did: str) -> str:
    if did.startswith("did:web:"):
        doc = get_json(f"https://{did.removeprefix('did:web:')}/.well-known/did.json")
    else:
        doc = get_json(f"{PLC}/{did}")
    for s in doc.get("service", []):
        if s.get("id", "").endswith("#atproto_pds") and str(s.get("serviceEndpoint", "")).startswith("https://"):
            return s["serviceEndpoint"]
    raise NotFound(f"{did} has no server")


def has_record(did: str, collection: str, rkey: str = "self") -> bool:
    """Whether the record exists in the account's own repo."""
    q = urllib.parse.urlencode({"repo": did, "collection": collection, "rkey": rkey})
    try:
        get_json(f"{_pds(did)}/xrpc/com.atproto.repo.getRecord?{q}")
    except NotFound:
        return False
    return True


def cached_rows(file: Path) -> Iterator[dict]:
    """Rows of a download. A line cut off by a crash is skipped, so its accounts are fetched again."""
    if file.exists():
        with open(file) as f:
            for line in f:
                try:
                    yield json.loads(line)
                except json.JSONDecodeError:
                    continue
