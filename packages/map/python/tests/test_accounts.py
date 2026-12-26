"""Who gets a plot: activity and consent."""

from collections.abc import Callable

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from garden_map import consent, eligibility
from garden_map.build import Build
from garden_map.eligibility import EligibilityParams
from garden_map.profiles import SCHEMA


def test_known_accounts_may_be_quiet_for_longer(fake_build: Callable[..., Build]) -> None:
    build = fake_build(6, 1)
    crawl = build.network().crawl_day
    np.savez(
        build.path("account_stats.npz"),
        #                 active, few edges, quiet, quiet but known, long gone but known, bot
        out_deg=np.array([30, 5, 30, 30, 30, 20_000]),
        in_deg=np.array([30, 5, 30, 5000, 5000, 5000]),
        last_follow_day=np.array([crawl, crawl, crawl - 200, crawl - 200, crawl - 400, crawl]),
    )
    eligibility.run(build, EligibilityParams())
    assert build.nodes("candidates").tolist() == [0, 3]


def test_consent_leaves_out_everybody_who_does_not_want_a_plot(
    fake_build: Callable[..., Build], monkeypatch: pytest.MonkeyPatch
) -> None:
    build = fake_build(100, 2)
    dids = build.dids(build.nodes("candidates"))
    gone, hidden, blocker, opted_out, came_back = dids[:5]
    rows = [
        {
            "did": d,
            "handle": None if d == gone else f"{d[-4:]}.test",
            "name": "",
            "bio": "",
            "labels": ["!no-unauthenticated"] if d == hidden else [],
        }
        for d in dids
    ]
    pq.write_table(pa.Table.from_pylist(rows, schema=SCHEMA), build.path("profiles.parquet"))
    monkeypatch.setattr(consent.appview, "linking_dids", lambda *_a: iter([blocker, "did:plc:notinthemap"]))
    monkeypatch.setattr(consent.appview, "repos_with", lambda _c: iter([opted_out, came_back, "did:plc:notinthemap"]))
    monkeypatch.setattr(consent.appview, "has_record", lambda did, _c: did == opted_out)

    consent.run(build, consent.ConsentParams(project_did="did:plc:project"))
    assert set(dids) - set(build.dids(build.eligible())) == {gone, hidden, blocker, opted_out}
