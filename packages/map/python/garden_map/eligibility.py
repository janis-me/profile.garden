"""Contract A': which accounts get a plot.

v1 rule (owner-approved, deliberately strict): created a follow within `active_days` of the crawl, has at least
`min_edges` follows plus followers, follows at most `max_follows` (bot cut), and is not excluded. The source has
follows only, so activity means "created a follow"; posts and likes do not count yet.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

from garden_map.build import Build

STEP = 100_000_000


@dataclass(frozen=True)
class EligibilityParams:
    active_days: int = 90
    min_edges: int = 50
    max_follows: int = 10_000


def account_stats(build: Build) -> dict[str, np.ndarray]:
    """Out-degree, in-degree and last follow day per account, streamed over the edge arrays. Cached in the build."""
    cache = build.path("account_stats.npz")
    if cache.exists():
        return dict(np.load(cache))
    net = build.network()
    out_deg = np.zeros(net.accounts, np.int64)
    in_deg = np.zeros(net.accounts, np.int64)
    last = np.full(net.accounts, -1, np.int16)
    for a in range(0, len(net.src), STEP):
        s = np.asarray(net.src[a : a + STEP])
        out_deg += np.bincount(s, minlength=net.accounts)
        in_deg += np.bincount(np.asarray(net.dst[a : a + STEP]), minlength=net.accounts)
        np.maximum.at(last, s, np.asarray(net.day[a : a + STEP]))
    stats = {"out_deg": out_deg, "in_deg": in_deg, "last_follow_day": last}
    np.savez(cache, **stats)
    return stats


def excluded_nodes(build: Build, exclude_file: Path | None) -> np.ndarray:
    """Node ids of the DIDs listed in `exclude_file` (one per line: opt-outs, !no-unauthenticated, takedowns)."""
    if exclude_file is None or not exclude_file.exists():
        return np.zeros(0, np.int64)
    wanted = {line.strip() for line in exclude_file.read_text().splitlines() if line.strip()}
    dids = pq.read_table(build.network_dir / "accounts.parquet", columns=["did"]).column("did")
    mask = pc.is_in(dids, value_set=pa.array(sorted(wanted)))
    return np.flatnonzero(mask.to_numpy(zero_copy_only=False))


def run(build: Build, params: EligibilityParams, exclude_file: Path | None = None) -> np.ndarray:
    started = time.time()
    st = account_stats(build)
    crawl_day = build.network().crawl_day
    active = st["last_follow_day"] >= crawl_day - params.active_days
    enough = st["out_deg"] + st["in_deg"] >= params.min_edges
    not_bot = st["out_deg"] <= params.max_follows
    keep = active & enough & not_bot
    excluded = excluded_nodes(build, exclude_file)
    keep[excluded] = False
    eligible = np.flatnonzero(keep).astype(np.int32)
    build.save_eligible(eligible)
    build.record(
        "eligibility",
        params,
        {
            "eligible": len(eligible),
            "not_active": int((~active).sum()),
            "too_few_edges": int((active & ~enough).sum()),
            "bot_cut": int((active & enough & ~not_bot).sum()),
            "excluded_by_list": len(excluded),
        },
        started,
    )
    return eligible
