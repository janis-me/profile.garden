"""Contract A', second half: the candidates minus everybody who must not get a plot.

- accounts the AppView no longer returns (deleted, deactivated, taken down);
- accounts with the `!no-unauthenticated` self-label: they ask to be shown to signed-in users only, and the world is
  open to everyone;
- accounts that opted out of profile.garden with a `garden.profile.optOut` record in their own repo;
- accounts that block the project account, once there is one (`project_did`): an opt-out that needs no sign-in.

The game hides the same accounts live between two builds.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from garden_map import appview
from garden_map.build import Build

NO_UNAUTHENTICATED = "!no-unauthenticated"
OPT_OUT = "garden.profile.optOut"


@dataclass(frozen=True)
class ConsentParams:
    # DID of the project account. Empty until the account exists.
    project_did: str = ""


def run(build: Build, params: ConsentParams) -> dict:
    prof = build.profiles(["did", "handle", "labels"])
    dids = prof.column("did").to_pylist()
    candidates = build.nodes("candidates")
    if len(candidates) != len(dids):
        raise ValueError("profiles.parquet does not match the candidates")
    gone = np.array([not h for h in prof.column("handle").to_pylist()])
    hidden = np.array([NO_UNAUTHENTICATED in (labels or []) for labels in prof.column("labels").to_pylist()])
    known = set(dids)
    opted = {d for d in appview.repos_with(OPT_OUT) if d in known and appview.has_record(d, OPT_OUT)}
    blocking = (
        known & set(appview.linking_dids(params.project_did, "app.bsky.graph.block", ".subject"))
        if params.project_did
        else set()
    )
    out = np.array([d in opted or d in blocking for d in dids])
    build.save_nodes("eligible", candidates[~(gone | hidden | out)])
    return {
        "candidates": len(dids),
        "gone": int(gone.sum()),
        "no_unauthenticated": int(hidden.sum()),
        "opted_out": len(opted),
        "blocked_project": len(blocking),
        "eligible": int((~(gone | hidden | out)).sum()),
    }


def everybody(build: Build, _params: ConsentParams) -> dict:
    """For builds from made-up accounts: all candidates."""
    candidates = build.nodes("candidates")
    build.save_nodes("eligible", candidates)
    return {"eligible": len(candidates)}
