"""Who must not get a plot: deleted, deactivated, `!no-unauthenticated` and opted-out accounts.

Runs between two eligibility passes: `eligibility` -> `consent` -> `eligibility --exclude <build>/exclude.txt`.
Excluded:
- accounts the AppView no longer returns (deleted, deactivated, taken down),
- accounts with the `!no-unauthenticated` self-label (they asked to be shown to signed-in users only; the game has
  no login),
- accounts that block the project account (the v1 opt-out), when `optout_did` is set.
Optional in v1: the game hides such accounts live. This step removes them from the snapshot entirely.
"""

from __future__ import annotations

import time
from dataclasses import dataclass

import pyarrow as pa
import pyarrow.parquet as pq

from garden_map import appview
from garden_map.build import Build

NO_UNAUTHENTICATED = "!no-unauthenticated"


@dataclass(frozen=True)
class ConsentParams:
    # DID of the project account; accounts that block it are excluded. Empty until the account exists.
    optout_did: str = ""
    workers: int = 4
    pause: float = 0.25


def run(build: Build, params: ConsentParams) -> set[str]:
    started = time.time()
    dids = build.dids(build.eligible())
    prof = appview.profiles(dids, build.path("profiles.jsonl"), workers=params.workers, pause=params.pause)

    gone = {d for d in dids if not prof.get(d, {}).get("handle")}
    hidden = {d for d in dids if NO_UNAUTHENTICATED in prof.get(d, {}).get("labels", [])}
    blockers = set()
    if params.optout_did:
        blockers = set(appview.linking_dids(params.optout_did, "app.bsky.graph.block", ".subject"))
    exclude = gone | hidden | (blockers & set(dids))

    build.path("exclude.txt").write_text("".join(f"{d}\n" for d in sorted(exclude)))
    keep = [d for d in dids if d not in exclude]
    pq.write_table(
        pa.table(
            {
                "did": keep,
                "handle": [prof[d]["handle"] for d in keep],
                "display_name": [prof[d]["name"] for d in keep],
            }
        ),
        build.path("profiles.parquet"),
    )
    build.record(
        "consent",
        params,
        {
            "checked": len(dids),
            "gone": len(gone),
            "no_unauthenticated": len(hidden),
            "blocked_project": len(blockers & set(dids)),
            "excluded": len(exclude),
        },
        started,
    )
    return exclude
