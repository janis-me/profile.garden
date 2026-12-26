"""Contract A', first half: which accounts are active enough for a plot (the candidates).

The source has follows only, so activity means "created a follow"; posts and likes do not count. An account is a
candidate if it follows at most `max_follows` (bot cut) and either

- created a follow within `active_days` of the crawl and has at least `min_edges` follows plus followers, or
- has at least `known_followers` followers and created a follow within `known_active_days`: well-followed accounts
  often post for months without following anybody new.

The number of accounts falls smoothly with the age of the last follow, so no cutoff is a natural one.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from garden_map.build import Build


@dataclass(frozen=True)
class EligibilityParams:
    active_days: int = 120
    min_edges: int = 50
    known_followers: int = 1000
    known_active_days: int = 365
    max_follows: int = 10_000


@dataclass(frozen=True)
class StatsParams:
    pass


def stats(build: Build, _params: StatsParams) -> dict:
    """Follows, followers and last follow day per account, streamed over the edges."""
    net = build.network()
    out_deg = np.zeros(net.accounts, np.int64)
    in_deg = np.zeros(net.accounts, np.int64)
    last = np.full(net.accounts, -1, np.int16)
    for src, dst, day in net.edges():
        out_deg += np.bincount(src, minlength=net.accounts)
        in_deg += np.bincount(dst, minlength=net.accounts)
        np.maximum.at(last, src, day)
    np.savez(build.path("account_stats.npz"), out_deg=out_deg, in_deg=in_deg, last_follow_day=last)
    return {"accounts": net.accounts, "edges": len(net.src), "ever_followed": int((out_deg > 0).sum())}


def run(build: Build, params: EligibilityParams) -> dict:
    st = build.stats()
    age = build.network().crawl_day - st["last_follow_day"].astype(np.int32)
    followed = st["last_follow_day"] >= 0
    regular = followed & (age <= params.active_days) & (st["out_deg"] + st["in_deg"] >= params.min_edges)
    known = followed & (age <= params.known_active_days) & (st["in_deg"] >= params.known_followers)
    not_bot = st["out_deg"] <= params.max_follows
    candidates = np.flatnonzero((regular | known) & not_bot)
    build.save_nodes("candidates", candidates)
    return {
        "candidates": len(candidates),
        "only_known": int((known & ~regular & not_bot).sum()),
        "bot_cut": int(((regular | known) & ~not_bot).sum()),
    }
