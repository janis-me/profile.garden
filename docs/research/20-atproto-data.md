# 20 - atproto data acquisition, consent, live metadata, rpg.actor

Status: research, 2026-12-09. Builds on `00-brief.md`. Numbers marked "measured" were queried by me on 2026-12-09 against public endpoints. Numbers marked "estimate" are my own arithmetic. Anything marked "speculation" is unverified.

## TL;DR (decisions for the builder)

1. **Primary source for the bake: Bluesky's Jetstream v2 archive** (`snapshot()`/`replay()` in `@bsky/jetstream`), filtered to `app.bsky.graph.follow`, `app.bsky.actor.profile`, a recent window of `app.bsky.feed.post`, plus `account`/`identity` events. It is Bluesky's own full-network archive, delete-compacted, served over HTTP. It needs a free API key and has an unpublished byte quota. **The owner must create a key and test the quota** before we commit (open question 1).
2. **Fallback / fast start for the follow graph: `artaquest/bluesky-follow-graph` on Hugging Face** (CC BY 4.0, full crawl started 2026-11-15, 2.73B edges, 47.3M accounts, 59.8 GB CSV). It has no profiles and no posts. Combine it with AppView `getProfiles` for bios and per-account `listRecords` for recent posts. Good enough for a first prototype of the similarity pipeline.
3. **No other dataset is worth it.** Everything else is old (2023-2025), anonymized, partial, or under a non-commercial license.
4. **Do not run a full-network Tap or Jetstream yourself in v1.** It means several TB of CAR downloads and days of crawling. It is only worth it if the Jetstream v2 quota turns out to be too small.
5. **Libraries**: bake crawler on Node uses `@atcute/*` (client, bluesky, identity-resolver, repo/car if CARs are needed) plus the official `@bsky/jetstream` for archive replay. The browser uses `@atcute/client` + `@atcute/bluesky`, and later `@atcute/oauth-browser-client`. `@atcute/repo` parsed a 13k-record CAR about 7x faster than `@atproto/repo` (measured, see section 4).
6. **Storage**: the crawler writes Parquet (zstd), keyed by a dense `int32` node id plus a DID dictionary table. Python (polars/duckdb) reads it directly. Use SQLite (`node:sqlite`) only for crawler state and cursors.
7. **Consent**: exclude `!no-unauthenticated`, inactive accounts (deactivated, deleted, takendown, suspended), accounts Bluesky labels as spam or `!hide`, accounts with an explicit AI/bulk-dataset denial record, and accounts that block our account. Publish a daily exclusion list that the client applies to every served snapshot. Target: an exclusion takes effect within 24 h, and the next rebuild removes the data physically.
8. **Live metadata**: use `public.api.bsky.app/xrpc/app.bsky.actor.getProfiles` in batches of 25 (CORS `*`, edge-cached 30 s), driven by a distance-prioritized queue with an LRU and IndexedDB cache. **`cdn.bsky.app` avatars send no CORS headers** (measured), so they cannot become WebGL textures directly. Either draw avatars as HTML overlays, or proxy them through a Cloudflare Worker that adds `Access-Control-Allow-Origin`.
9. **Plot customization later**: a record `garden.profile.plot` with rkey `self`, published via `_lexicon.profile.garden`. Read it directly from the PDS (CORS `*`). OAuth via `@atcute/oauth-browser-client` with the granular scope `repo:garden.profile.plot`.
10. **rpg.actor: not in v1.** It uses 2D pixel sprites (144x192 PNG, 3x4 grid of 48x48 frames), about 1.3k accounts have one ever, and 72 changed theirs in the last week. Revisit later as an optional billboard avatar for the logged-in player only.

---

## 1. Existing datasets

Requirement: the follow graph (current, with DIDs), plus text for cluster keywords (bios at minimum, ideally some recent posts), with a license that allows a public, free, possibly non-academic product.

| Dataset | Date / freshness | Size | Contents | License | Non-Bluesky lexicons | Verdict |
|---|---|---|---|---|---|---|
| **artaquest/bluesky-follow-graph** (HF) | Crawl started 2026-11-15, edges up to 2026-11-28. Published 2026-11-29 | 59.79 GB CSV (8 edge chunks + `accounts.csv` 1.18 GB) | 2,730,704,433 follow edges `follower_id, followed_id, dt` (dt = delta microseconds of the TID creation time), 47,269,915 accounts (`accounts.csv` row = node id, compact DID). Current state at crawl time, so unfollows before the crawl are absent. No profiles, no posts, no handles | CC BY 4.0 | No | **Use as the follow-graph fallback and for the first prototype.** Fresh and complete. Missing all text. Provenance is a bot-operated pipeline (see the `artaquest/bluesky-follow-handoff` repo), so spot-check it against live data. The README's own check: 177 of 200 random DIDs have a live profile, 19 suspended, 3 deactivated, 1 not found. |
| **tiagozip/bluesky** (HF, tiago.zip) | Monthly exports, last modified 2026-12-02 | 300M+ posts (one Parquet file per month), 95M+ follow/unfollow events, profiles. About 6M accounts | Posts since Nov 2022, follow events (partial, not a full graph), profiles | Custom "tiago-zip-dataset-license-1.2": research and ML allowed, **commercial use needs written permission**, attribution "Data from tiago.zip/datasets" required, opt-out list must be honored within 7 days. Gated on HF | No | **Not worth it.** Partial graph, license friction (attribution on every page, permission needed for commercial use), and an extra opt-out obligation. Posts are easy to fetch ourselves for the accounts we keep. |
| labofsahil/bluesky-datatset (HF mirror of Balduf et al., IMC 2024 "Looking AT the Blue Skies of Bluesky") | Crawl from 2024, uploaded 2025-10-04 | follows 24.9 GB, posts 46.9 GB, profiles 1.9 GB, reposts 16.9 GB, blocks, lists (Parquet) | Full-network snapshot of 2024 | No license stated on the mirror | No | **Not worth it.** Two years old, and its license is unclear. |
| Failla and Rossetti, "Bluesky Social Dataset" (Zenodo 14669616, v3) | Published 2025-01-16. Data up to about March 2024 | user_posts 19.5 GB, followers.csv.gz 0.49 GB, interactions 1.0 GB | 235M posts from 4M users. **Anonymized integer ids** for the follower graph | Opt-out policy, research oriented | No | **Not usable.** No DIDs, so it cannot be joined to live accounts, and it is old. |
| "A Blue Start" (arXiv 2505.11608, 2025) | 2025 | 39.7M users, 2.4B follow edges, 365.8K starter packs | Follows and starter packs | Not stated on the abstract page | No | **Not worth it.** Older than artaquest and has no text. Unverified whether ids are DIDs. |
| andrewconner/bluesky_profiles (HF) | 2023-04 | 420 MB SQLite | Profiles, follows, PageRank | CC BY 4.0 | No | Obsolete (early 2023). |
| alpindale/two-million-bluesky-posts and similar post dumps (withalim, Roronotalt, Aranym 40M, DSULT 298M, ...) | Mostly Nov-Dec 2024 | 1M-300M posts | Firehose post captures, no graph | Mixed, often none | No | Not worth it. These are the dumps from the 2024 controversy (section 6), they are stale, and using them would hurt us reputationally. |
| Commercial (Bright Data, Apify) | n/a | n/a | Scraped profiles and posts | Paid | No | No. |
| bsky.jazco.dev (Jaz, "Atlas") | Live | n/a | Visualization of an engagement graph | n/a | No | No downloadable dump found. |
| Clearsky (`public.api.clearsky.services`) | Live | n/a | Blocks and lists API | n/a | No | Not relevant: no follow graph dump. |
| microcosm **Constellation** (backlink index) | Live, indexing since 2025-01-28 (`days_indexed: 679`) | 20.5B linking records, 30.3M DIDs (measured `/` stats) | "Who links to X" for any lexicon (follower counts, likes, replies) | Free community service | **Yes, all lexicons** | **Not a graph source.** It answers reverse lookups only, one target at a time, and **undercounts pre-2025 data**: it reports 14,583,580 distinct DIDs following @bsky.app, while the AppView reports 36,086,232 followers (measured). Useful later for live "who follows this plot" type queries. |
| microcosm **UFOs** (lexicon stats) | Live, since 2025-05-30 | n/a | Per-collection create/update/delete counts and DID estimates over any time window | Free | **Yes** | **Use it for lexicon discovery and activity statistics** (section 3). Not a data source for records. |
| microcosm Spacedust / Slingshot | Live | n/a | Link firehose / cached record and identity lookups | Free | Yes | Slingshot is useful in the browser (section 7). |

Bottom line: **artaquest gives us the graph today for free. Text has to come from our own fetching.** The Jetstream v2 archive (section 2) can give both in one consistent pipeline if the quota allows.

## 2. Doing our own crawl

### 2.1 Network size (measured 2026-12-09 unless noted)

| Quantity | Value | Source |
|---|---|---|
| Accounts known to the relay | **33,073,393** across 7,435 PDS hosts (2,712 active hosts) | Sum of `accountCount` from `relay1.us-east.bsky.network/xrpc/com.atproto.sync.listHosts` (measured) |
| ... on Bluesky-run PDS hosts | 32,305,064 on 91 `*.host.bsky.network` hosts | same |
| ... on third-party PDS hosts | 768,329. The largest are atproto.brid.gy 70k (Bridgy Fed), pds.wsocial.network 59k, eurosky.social 44k, blacksky.app 44k, knot1.tangled.sh 16k | same |
| Registered Bluesky accounts (Bluesky's own counter, including deleted and deactivated) | "nearly 46 million" (mid-2026) | press, see sources |
| DIDs in the follow graph | 47,269,915 (includes follow targets that were deleted later) | artaquest README |
| Follow edges | **2,730,704,433** (current state, Nov 2026) | artaquest README |
| DIDs that created a like / post / follow / profile update **in the last 7 days** | 2.00M / 1.36M / 1.28M / 0.40M | UFOs `collections/stats` (measured) |
| ... **last 30 days** | 3.22M / 2.17M / 3.00M / 1.24M | UFOs (measured) |
| ... **last 90 days** | 4.61M / 3.15M / 5.31M / 2.87M | UFOs (measured) |
| Similarweb MAU estimate (includes readers who never write) | 10.4M (June 2026); mobile DAU about 3M (July 2026) | press |

The UFOs figures are per-collection DID estimates (HyperLogLog-style), not a union. Estimate: the union of "wrote anything in 90 days" is about 6-7M accounts, and the 30-day union is about 4M (speculation: it assumes heavy overlap between likers and posters).

### 2.2 Tools (current state)

- **Jetstream v2** (`bluesky-social/jetstream`, releases up to v0.4.4 on 2026-10-14; the old code lives in `jetstream-legacy`). It is a full-network archive plus live stream. It bootstraps from `listHosts` and then calls `listRepos` on every PDS, downloads every repo, and stores events in compressed columnar segment files (`.jss`, about 256 MB each). It compacts deletes and updates, then tails the firehose. Public v2 hosts: `jetstream.us-east.bsky.network` and `jetstream.us-west.bsky.network`. v1 hosts: `jetstream1.us-west`, `jetstream2.us-east`.
  - Live WebSocket: `/xrpc/network.bsky.jetstream.subscribeEvents`, no auth, filters `collections` (up to 100, wildcards like `app.bsky.graph.*`), `dids` (up to 10,000), `kinds` (`commit`, `identity`, `account`, `sync`). Cursor lookback is 36 h.
  - **Replay and snapshot** over HTTP: `network.bsky.jetstream.planSnapshot`, then `getSegment`/`getBlock`. On Bluesky-hosted instances this **requires an API key** (created on the bsky.network account page). Without one I got `401 {"error":"invalid bearer credential"}` (measured). Usage is metered in compressed bytes, with `429 {"error":"byte limit exceeded"}` and `Retry-After`. **The quota is not published.**
  - The planner filters at block level (collection bitmasks, DID blooms). It has no false negatives, and the client applies the exact filter. DID-level markers (`account`, `identity`, `sync`) are always delivered, so the consumer can fold deletions correctly.
  - The self-hosted bootstrap "may take many hours (the fastest we've seen is about 16 hours)" on Bluesky's infrastructure, and needs "a reasonably large disk (a few TB)".
  - Official TS SDK: `@bsky/jetstream` 1.0.0 (MIT OR Apache-2.0, Node >= 22.15 and browser) with `live()`, `snapshot()`, `replay()`.
- **Tap** (`indigo/cmd/tap`, beta). Single Go binary, SQLite or Postgres. It verifies MST and signatures, backfills via `getRepo` from each PDS, and then streams live. Boundary modes: dynamic DID list (`/repos/add`), `TAP_SIGNAL_COLLECTION` (all repos that have at least one record in a collection, discovered via `listReposByCollection`), or `TAP_FULL_NETWORK` ("days/weeks"). `TAP_COLLECTION_FILTERS` filters output, but **the whole repo CAR is still downloaded**. Rated for "millions of repos, 30k+ events/sec". Clients: `@atproto/tap` 0.4.28, `@atcute/tap` 2.0.0.
- **`com.atproto.sync.listReposByCollection`** works on `relay1.us-east.bsky.network` (verified with `actor.rpg.sprite`). Relays proxy it to a helper (Bluesky's `collectiondir`, or microcosm's `lightrail`, which is not yet stable).
- **`com.atproto.sync.listRepos`** on the relay: 1000 per page, numeric cursor, returns `did, head, rev, active` (measured). About 33k requests enumerate the whole network.
- **Sync 1.1** (proposal 0006: `#sync` events, inductive commit proofs) is implemented by the current relay, Jetstream v2 and lightrail. `@atcute/repo` notes that PDSes may not yet emit CAR blocks in the efficient Sync 1.1 order, so streaming readers buffer.

### 2.3 Rate limits (measured headers)

- Bluesky PDS hosts: `ratelimit-policy: 3000;w=300` (3000 requests per 5 min per IP) for `listRecords`, and **`6000;w=300` for `getRepo`**. The Jetstream RFD confirms 6000 `getRepo` per IP per 5 min. These limits are per host, and there are 91 Bluesky hosts. Third-party PDSes have their own limits.
- `public.api.bsky.app`: no rate-limit headers, `cache-control: public, max-age=30`, `access-control-allow-origin: *`. The docs say only "generous". Limits: `getProfiles` takes at most 25 actors, and `getFollows` at most 100 per page (both measured via error messages).
- `plc.directory/export`: paginated JSONL of every PLC operation (DID, handle claim in `alsoKnownAs`, PDS endpoint). Useful to map DID to PDS for all accounts without per-DID resolution.

### 2.4 Cost of the options

Estimates for the about 33M relay-known repos:

| Option | Requests | Transfer | Time | Notes |
|---|---|---|---|---|
| Full `getRepo` crawl (Tap full network or own crawler) | 33M | **Several TB to about 10+ TB of CAR** (speculation, based on a measured 370 B/record in the @bsky.app CAR: 13,221 records in 4.9 MB, and tens of billions of live records, mostly likes) | Theoretical floor about 5 h at 20 req/s on each of 91 hosts. Realistically days, bound by bandwidth and the long tail of slow third-party PDSes | Downloads every like we do not need. **Not worth it.** |
| `listRecords` per collection, only for candidate accounts | follows: about `sum(ceil(follows/100))`, which is about 2.73B/100 + 33M = **about 60M requests for everyone**, or about 10M for 4M active accounts. Profile: 1 `getRecord` per account. Posts: 1 `listRecords?limit=25` (newest first, verified) per account | Small (JSON) | 4M accounts x 3-4 requests at a polite 100-200 req/s spread over hosts is about 1 day | Good for text (posts, profiles). Clumsy for the full graph. |
| AppView `getFollows` | Same page count as above (100 per page) | Small | Similar | Not sensible for the whole graph. Fine for spot checks. |
| **Jetstream v2 snapshot** with collection filters | A few thousand HTTP range requests | Unknown until tested. The follow, profile and post blocks are a fraction of the few-TB archive. The block filter is coarse, so expect over-fetch (speculation) | Hours, bound by the byte quota | **Preferred.** Consistent state, includes deletes and account status, and one pipeline for bake and refresh. |
| artaquest download | 1 | 59.8 GB | About 1 h | Graph only. |

### 2.5 Storage for our own derived data (estimate)

- Follow edges as Parquet `(src int32, dst int32, created_us int64)`, sorted by `src`, zstd: about 5-8 B/edge, so **15-25 GB** for all 2.73B edges, and about 3-6 GB if restricted to edges among the about 4M kept accounts. DID dictionary: about 33-47M rows, about 1-1.5 GB.
- Profiles (displayName, description, labels, createdAt, counts) for 33M accounts: about 200 B raw each, so about 7 GB raw and **about 2-3 GB Parquet**.
- Recent posts, N = 25 per account, about 150 B text plus metadata, for 4M accounts: 100M posts, about 20 GB raw, so **about 6-8 GB Parquet**.
- Total for v1: **under 40 GB**. This fits the local machine, and a Hetzner box is not needed for storage.

## 3. Defining "relevant and active"

Cheap signals, in order of cost:

1. **Account status** (`active`, `status`) from relay `listRepos` / `getRepoStatus` and from Jetstream `account` events. Free.
2. **Repo `rev`** (a TID, so it decodes to a timestamp) from `listRepos`. Cheap, but **not a reliable activity signal**. At listRepos offset 20M, p50 and p75 of rev age were both exactly 228 days (measured), which points to a mass rev bump by the host (for example a migration or rewrite), not user activity. On the first page, 81% of revs were under 30 days old. Use rev only as "repo changed since X", never as "user was active".
3. **Record `createdAt` of the newest post, like, repost and follow.** These are client-set timestamps, and the rkey TID is a second, harder-to-fake timestamp. Get them from the Jetstream archive fold (the latest event per DID per collection) or from `listRecords?limit=1` per collection (newest first).
4. **Counts** (followers, follows, posts) from AppView `getProfiles` (25 per request), or computed from our own graph (in-degree and out-degree). Prefer our own graph, because it is consistent with the snapshot.
5. **Moderation labels** from AppView `getProfiles` (`labels[]`: Bluesky moderation labels such as `spam` and `!hide`, plus self-labels such as `!no-unauthenticated`). Takendown accounts are not returned at all.
6. **Other lexicons**: `com.atproto.repo.describeRepo` lists a repo's collections (1 request per DID). At network level, use `listReposByCollection` on the relay (1 request per 1000-10000 DIDs per collection) and UFOs for counts.

Non-Bluesky lexicon activity (DIDs, measured via UFOs):

| Collection | All time (since 2025-05-30) | Last 90 days | Last 7 days | Note |
|---|---|---|---|---|
| `site.standard.document` (standard.site, which Leaflet and others now write) | 15,549 | 10,515 | 4,860 | The successor format for long-form posts |
| `pub.leaflet.document` | 1,003 | 55 | 7 | Leaflet moved to `site.standard.*` |
| `com.whtwnd.blog.entry` | 1,111 | n/a | 102 | |
| `sh.tangled.repo` | 5,629 | 1,306 | 12 | Tangled moved to `org.tangled.*` (`org.tangled.repo.manifest` 14,664 DIDs) |
| `place.stream.livestream` | 1,090 | 350 | 86 | `place.stream.chat.profile` 27,485 DIDs |
| `fyi.unravel.frontpage.post` | 88 | n/a | 5 | |
| `events.smokesignal.calendar.event` | 13 | n/a | 0 | Nearly dead |
| `actor.rpg.sprite` | 1,337 | 484 | 72 | rpg.actor |
| Top non-Bluesky collections by DIDs | `blue.flashes.actor.profile` 19k, `net.anisota.beta.game.*` 19k, `so.sprk.actor.profile` 14k, `app.certified.actor.profile` 13k | | | From UFOs `/collections?order=dids-estimate` |

Conclusion: non-Bluesky-only activity is tiny (tens of thousands of accounts), and almost all of those accounts also have Bluesky profiles. For v1 they do not change the map. Later, add "uses lexicon X" as a per-plot attribute (a badge or a garden decoration) via `listReposByCollection` at bake time.

**Recommended v1 filter** (apply in this order):

1. Relay status `active`. Not deactivated, deleted, takendown, suspended or desynchronized.
2. Not excluded by consent rules (section 6).
3. Has an `app.bsky.actor.profile` record.
4. Activity: at least 1 post, repost or like with a TID in the last 90 days, **or** at least 1 post in the last 365 days plus at least 100 followers (keeps dormant but notable accounts).
5. Graph presence: at least 10 followers and at least 10 follows. This removes most throwaway accounts and many bots.
6. Bot and spam guard: drop accounts with an AppView `spam` or `!hide` label, and accounts that follow more than 20k others with a follower/follow ratio under 0.01.

Estimated size: about 3-5M accounts (speculation: about 6-7M are 90-day active, and the graph-presence cut removes roughly a third to a half). That is more than the brief's target of about 1M plots. Make **the follower threshold the tuning knob**: pick the cutoff that yields the target plot count, computed from the in-degree distribution at bake time. For reference, theo.io's map has 3.4M users.

## 4. TypeScript libraries

Versions as of 2026-12-09 (npm registry):

| Purpose | atcute (0BSD, maintained by mary.my.id, source on tangled.org) | Official |
|---|---|---|
| XRPC client | `@atcute/client` 6.0.0 + `@atcute/bluesky` 5.0.1 (lexicon types) + `@atcute/lexicons` 3.0.0 | `@atproto/api` 0.33.3, `@atproto/lex` 0.8.2 |
| CAR / repo | `@atcute/car` 6.1.1, `@atcute/repo` 2.0.0 (`fromUint8Array`, streaming `fromStream`, optional verify) | `@atproto/repo` 0.12.1 |
| CBOR | `@atcute/cbor` 2.3.8 | `@atproto/lex-cbor` |
| Identity | `@atcute/identity` 3.0.0, `@atcute/identity-resolver` 3.0.0 (PLC, did:web, XRPC/DoH handle resolution) | `@atproto/identity` 0.5.30 |
| Jetstream | `@atcute/jetstream` 3.0.0 (v2 live wire, cursor store, **no archive replay**) | **`@bsky/jetstream` 1.0.0 (live, snapshot, replay)** |
| Firehose / Tap | `@atcute/firehose` 2.0.0, `@atcute/tap` 2.0.0 | `@atproto/sync` 0.4.37, `@atproto/tap` 0.4.28 |
| OAuth | `@atcute/oauth-browser-client` 6.0.0 | `@atproto/oauth-client-browser` 0.5.22, `@atproto/oauth-client-node` 0.5.25 |

Both families had releases in the last 7 days, so both are actively maintained. atcute had a coordinated major release on 2026-12-05, so pin exact versions.

Benchmark (measured, Node 26.14, the @bsky.app repo CAR, 4.9 MB, 13,221 records, average of 5 runs):

- `@atcute/repo` `fromUint8Array`, with block CID verification: **78 ms**. Without verification: 57 ms.
- `@atproto/repo` `verifyRepoCar` (full MST verification and decode): **572 ms**.

The comparison is not perfectly fair, because `verifyRepoCar` also checks the MST structure. Still, atcute is the clear choice for bulk CAR parsing.

**Recommendation**

- (a) **Bake crawler (Node)**: `@bsky/jetstream` for the archive snapshot (the only client with `planSnapshot` support). `@atcute/client` + `@atcute/bluesky` for AppView and PDS calls (`getProfiles`, `listRecords`, `describeRepo`). `@atcute/identity-resolver` for DID-to-PDS resolution, or `plc.directory/export` in bulk. `@atcute/repo` only if we fall back to CAR downloads. Use `@atcute/jetstream` for the long-running live consumer if `@bsky/jetstream` turns out heavier. Both speak v2.
- (b) **Browser game**: `@atcute/client` + `@atcute/bluesky` (small, tree-shakeable). Later `@atcute/oauth-browser-client` + `@atcute/identity-resolver`. Do not ship `@atproto/api` to the browser, since it is much larger. Bundle size is not measured here; this is a well-known property of the packages.

## 5. Keeping data fresh between rebuilds

Two models:

1. **Re-snapshot per rebuild** (recommended for v1). Each manual rebuild runs a Jetstream v2 `replay()` from the last saved cursor, or a full `snapshot()` if there is no state. It folds the events into local state and exports Parquet. There is no daemon to babysit, and the archive is already delete-compacted. Cost: the byte quota per rebuild.
2. **Always-on live consumer** (needed anyway for the 24 h exclusion list, section 6). This is a small Node process, for example on a cheap VPS or the later Hetzner box, subscribed to `subscribeEvents` with `kinds=account,identity` and `collections=app.bsky.actor.profile` (for `!no-unauthenticated` toggles), plus our own `garden.profile.*` collections later. That is a few events per second. It writes to SQLite and publishes `exclusions.json` to R2 daily. Following all follows live is also possible (about 10-20 events/s, estimate from UFOs: about 12.8M follow creates per week), but it only pays off if rebuilds happen more often than the replay window.

Event handling rules for the fold (both models):

- `commit` create/update: upsert by `(did, collection, rkey)`. Delete: remove that key. For follows, the key is the follow record's rkey, not the subject, so unfollows are deletes by rkey. Keep `rkey -> subject` in state.
- `account` with `active=false`: status `deactivated` means hide now and keep the data. `deleted` means purge all rows for the DID. `takendown` and `suspended` mean hide now, and purge if the status persists until the next rebuild. Reactivation restores visibility (a re-snapshot restores the data).
- `identity`: the handle may have changed. Re-resolve and verify bidirectionally (or trust the handle in Jetstream's identity event, which the server has resolved). Handles are baked into plots, so the next build picks up the change. The client shows the live handle from `getProfiles` in any case.
- `sync`: the repo diverged. Drop all state for that DID and take the replacement records that follow (Jetstream v2 emits them after `#sync`).

**Storage format**

- Crawler state: SQLite (`node:sqlite`, built into Node 22.5+, verified available in Node 26). It holds cursors, `did -> node_id`, per-DID status and last-seen timestamps, and the `follow rkey -> subject` map. For the full 2.7B-edge graph, SQLite gets large (about 150-200 GB with indexes, speculation). Instead, keep follows as append-only Parquet partitions of events, and compact them at build time with DuckDB.
- ML handoff: **Parquet with zstd**, one directory per snapshot:
  - `accounts.parquet`: `node_id int32, did string, handle string, display_name string, description string, created_at timestamp, followers int32, follows int32, posts int32, last_active timestamp, flags uint16`
  - `follows.parquet`: `src int32, dst int32, created_us int64`, sorted by `src`
  - `posts.parquet`: `node_id int32, rkey string, created_at timestamp, text string, langs list<string>`
- Python reads this with polars or duckdb, with zero copy into numpy or torch for the embedding training. Node writes Parquet via `@duckdb/node-api` 2.0.1 (DuckDB `COPY ... TO 'x.parquet' (FORMAT parquet, COMPRESSION zstd)`), which is simpler and faster than pure-JS Parquet writers.

## 6. Consent and policy

What the protocol and Bluesky actually say:

- **atproto account spec**: services that redistribute content must respect account status. `deleted` means "content should be removed from the network". `deactivated` means "content should not be displayed or redistributed, but does not need to be deleted from infrastructure". `takendown` means stop redistributing. Each redistributing service "decides independently what scope of accounts and content to host and redistribute".
- **Bluesky Developer Guidelines** (apply to anyone who uses Bluesky infrastructure: AppView, relay, Jetstream): no spam or automated interactions. Apps with user-generated content need reporting and blocking. "All services must have a method for deleting content a user has requested to be deleted". Keep public contact information, including a monitored email. Respond to reports. There is **no explicit clause forbidding indexing or aggregation** of public data, and no stated deletion deadline.
- **`!no-unauthenticated`** is a **self-label** in `app.bsky.actor.profile.labels` (`com.atproto.label.defs#selfLabels`, value `{val: "!no-unauthenticated"}`). The Bluesky app shows it as "Sign-in Required: This user has requested that their content only be shown to signed-in users". It is honored in social-app (web SSR, embeds, post image sharing) and in the `@atproto/api` moderation SDK. AppView still returns these profiles to logged-out callers, so honoring it is the client's job. **profile.garden is a logged-out experience, so these accounts must be excluded completely from bake and render.**
- **2024 dataset controversy**: in late November 2024 a Hugging Face employee published a 1M-post firehose dataset. It was removed after a large backlash, and copycat dumps (2M, 5M, 40M, 298M posts) followed. Bluesky said it was "exploring methods for consent". The community norm since then: aggregate products are tolerated when they respect deletions, are opt-out-able, and do not redistribute raw post text. Bulk text dumps are not tolerated.
- **User intents (proposal 0008, a draft from 2025)**: `org.user-intents.declaration` with tri-state `syntheticContentGeneration`, `publicAccessArchive`, `bulkDataset` and `protocolBridging`. It is explicitly robots.txt-like and not enforced. `bulkDataset` covers "bulk social graph metadata" that is "publicly redistributed", but excludes "live services which respect deletion and other protocol events from the firehose". There is no sign of adoption: 2 DIDs (measured). A community alternative, `community.lexicon.preference.ai` (categories `training`, `inference`, `syntheticContent`, `embedding`, with global, collection and entity scopes), has 3,578 DIDs (measured).
- Our derived product (positions from a model trained on the follow graph, plus a published chunk dataset that contains DID, handle and display name for about 1M accounts) arguably touches "training", "embedding" and "bulkDataset". We are a live service that respects deletions, which matches the proposal's exemption, but we should still honor explicit denials.

**Rules for profile.garden (recommended)**

Exclude from the bake, the published chunks, and live rendering:

1. Accounts with self-label `!no-unauthenticated`.
2. Accounts that are not `active` (deactivated, deleted, takendown, suspended, desynchronized).
3. Accounts with Bluesky moderation labels `!hide` or `spam` (and `!takedown`), and accounts that AppView does not return.
4. Accounts with `community.lexicon.preference.ai` global `training: false` or `embedding: false`, or with `org.user-intents.declaration` `bulkDataset.allow: false` or `syntheticContentGeneration.allow: false`. This affects only a few thousand accounts, so exclude them completely instead of partially.
5. **Opt-out without login (v1)**: blocking the official profile.garden account means exclusion. This is cheap to check at bake time (read `app.bsky.graph.block` records whose subject is our DID, via Constellation `links?target=<our did>&collection=app.bsky.graph.block&path=.subject` or the archive fold) and in the live consumer. Also offer a contact email, as the Developer Guidelines require.
6. Opt-out with login (later): a record `garden.profile.preference` (rkey `self`, `{listed: false}`) written via OAuth on the site.

Other rules:

- **Never publish post text.** Use posts only inside the bake to derive cluster keywords. Publish keywords only at cluster level, with a minimum cluster size (for example 50 accounts), and never attribute a keyword to an individual.
- Bake only DID, handle and display name per plot, as the brief says. Fetch bios, avatars and counts live, so that deletions and edits apply immediately.
- **Propagation SLA**: the live consumer publishes `exclusions.json` (a DID list, a few KB to MB) to R2 at least daily, and the client loads it with the `latest` pointer and masks those plots (no sign, no metadata, empty plot). **24 h** maximum from the event to the hidden plot. The next rebuild removes the data physically. **Keep only the latest 2 snapshots** publicly addressable, and apply the current exclusion list to any snapshot that is served.
- GDPR (speculation, not legal advice): the owner is in the EU. Publishing handles and display names derived from public data likely relies on legitimate interest, and needs a privacy notice, an erasure route (the above), and no processing of special-category inference. Cluster keywords could reveal politics or religion at cluster level, so avoid per-person keyword display.

## 7. Live metadata in the client

Measured facts:

- `public.api.bsky.app/xrpc/app.bsky.actor.getProfiles?actors=...`: at most **25 actors**, `access-control-allow-origin: *`, `cache-control: public, max-age=30`, CDN in front. It returns handle, displayName, description, avatar URL, counts and labels.
- **`cdn.bsky.app` avatar images return no `Access-Control-Allow-Origin`** (tested `avatar` and `avatar_thumbnail`, with an `Origin` header; OPTIONS returns 405). They load fine in `<img>`, but **taint WebGL**, so `THREE.TextureLoader` with `crossOrigin='anonymous'` fails.
- PDS endpoints (`getRecord`, `listRecords`, `getBlob`) on Bluesky hosts send `access-control-allow-origin: *`. Slingshot (`slingshot.microcosm.blue`) reflects the Origin and offers cached `getRecord` plus `com.bad-example.identity.resolveMiniDoc` (DID -> handle + PDS in one call).

Strategy:

1. **Bluesky accounts (nearly all)**: a metadata service with
   - an in-memory LRU (about 5k entries) plus IndexedDB, with a TTL of 1 h for counts and description and 24 h for the avatar URL;
   - a request queue keyed by DID and prioritized by distance to the player. Each frame (or every 250 ms), collect DIDs of plots within about 150 m that have no fresh cache entry, take the nearest 25, send one `getProfiles`, and allow at most 3 requests in flight. Drop queued DIDs that moved out of range before their request went out;
   - prefetch the next ring (150-300 m) only when idle. At walking speed this is about 1-4 requests per second, which is well within "generous";
   - render name signs from baked data immediately, and show avatar and bio when they arrive.
2. **Avatars as textures**: either (a) render them as HTML overlays (drei `<Html>` sprites for nearby plots, with no CORS needed), or (b) **recommended**: run a Cloudflare Worker `/avatar/:did/:cid` that fetches `cdn.bsky.app/img/avatar_thumbnail/plain/{did}/{cid}@webp`, adds `Access-Control-Allow-Origin: *` and caches at the edge (immutable by CID). It is cheap and keeps everything in WebGL. Do not hotlink `getBlob` from PDSes, because it serves full-size originals and puts load on the users' hosts.
3. **Accounts AppView does not know** (non-Bluesky-only, rare): resolve via Slingshot `resolveMiniDoc` (or `plc.directory` plus did:web), then call `getRecord` on their PDS for their app's profile record. Bake a 1-bit flag `hasBskyProfile`, so the client knows which path to take without a failed AppView call.
4. **Missing in a `getProfiles` response** means deleted, deactivated or takendown. Mask the plot locally right away, without waiting for `exclusions.json`.
5. Apply the `@atproto/api`-equivalent moderation rule locally: if `labels` contains `!no-unauthenticated`, hide the plot. This also covers users who set the label after the bake.

## 8. Plot customization (design notes, not v1)

- **NSID**: the domain authority is `profile.garden`, reversed as `garden.profile`. Use `garden.profile.plot` (record) and `garden.profile.preference` (opt-out). Publish the schemas as `com.atproto.lexicon.schema` records (rkey = NSID) in the project account's repo, and add DNS TXT `_lexicon.profile.garden` with value `did=did:plc:<project did>`. That is the lexicon resolution spec. Note that `garden.profile.*.*` sub-namespaces would need their own `_lexicon.<sub>.profile.garden` record.
- **Record design** (`garden.profile.plot`, key `literal:self`): small, flat and closed. For example `fence: {style: knownValues[...], color: "#rrggbb"}`, `ground: knownValues`, `sign: {text: string maxGraphemes 40}`, `decorations: array maxLength 16 of {kind: knownValues, slot: integer 0-15}`, `updatedAt`. Rules: use `knownValues` instead of a closed `enum` so new styles do not invalidate old clients. Make all fields optional except `$type`. Only ever add fields. Breaking changes get a new NSID (`garden.profile.plotV2`). Store no blobs in v1 (avoids moderation of images). Clients must validate and clamp values, since any user can write anything.
- **Reading live without an AppView**: at bake time, call `listReposByCollection(collection=garden.profile.plot)` on the relay and bake a `hasPlotRecord` bit, so the client only fetches for those DIDs. When the player is within about 50 m: resolve the DID to its PDS (Slingshot `resolveMiniDoc`, cached), then call `com.atproto.repo.getRecord` (CORS `*`) or Slingshot `getRecord` (cached, fewer hits on small PDSes). Changes between rebuilds: the live consumer (section 5) also watches `garden.profile.plot` and publishes a small `plots-updated.json` (DID list) to R2.
- **OAuth in the browser**: `@atcute/oauth-browser-client` 6.0.0. Host `https://profile.garden/oauth-client-metadata.json` (that URL is the `client_id`), use a hash-fragment redirect, and DPoP-bound tokens. Request granular scopes `atproto repo:garden.profile.plot repo:garden.profile.preference` instead of `transition:generic`. The permission syntax `repo:<nsid>` is from the atproto permission spec. Verify that the target PDSes accept granular scopes before relying on them (unverified here). Handle resolution in the browser goes through an XRPC resolver (AppView or Slingshot), because browsers have no DNS TXT lookup.

## 9. rpg.actor

- **What it is**: a "universal RPG character registry" on atproto. Users store a character (stats, sprite, items) in their own repo, and games read it. Announced on the atproto blog on 2026-06-11, with a game jam on itch.io (2026-04-01 to 04-21). Engine plugins exist for RPG Maker MZ and Godot.
- **Who**: the account `rpg.actor` (`did:plc:kwgllf365cwmxbnxitx4pjdj`, self-hosted PDS at `https://rpg.actor`, 1,012 followers). **I found no named individual or organization.** The site offers paid "Creator Accounts" (hosted PDS).
- **Lexicons** (served at `https://rpg.actor/lexicons/<nsid>.json`, authority published via `_lexicon.rpg.actor` TXT): `actor.rpg.stats` (per-system rkey, `{system, data}`), `actor.rpg.sprite`, `actor.rpg.generator` (layer config), `actor.rpg.master` (game master validation), `equipment.rpg.item`, `equipment.rpg.give`.
- **Sprite format**: `actor.rpg.sprite` requires `spriteSheet` (blob, **PNG only**, max 10 MB) and `createdAt`. The interoperable baseline is a **144x192 px PNG, 3 columns x 4 rows, 48x48 frames**. Rows are down, left, right, up. Columns are step, idle, step. The walk order is `[0,1,2,1]` at about 150 ms per frame. Optional fields include `frameOrder`, `idleFrame`, `animationSpeed`, `directionRows`, `anchor`, `displayScale`, named `animations`, and `emoteSheets` (9 conventional expressions plus talk sheets). It is a classic RPG Maker-style 2D sheet. **There is no 3D model format.**
- **License**: no license is stated for the lexicons or the code (closed-source site, as far as I can find). The ToS says users own their content, and that the generator art is "original artwork created for this project". The license for third-party re-rendering of generator-made sprites is **unclear**. Uploaded sprites may contain RPG Maker assets, which the ToS makes the user's responsibility.
- **Adoption** (UFOs, measured): `actor.rpg.sprite` 1,337 DIDs all time, 484 in 90 days, 72 in 7 days. `actor.rpg.stats` 1,704 DIDs all time. That is about 0.004% of accounts.
- **Maintenance**: active. The lexicon gained new optional fields during 2026, and weekly writes continue.
- **Rendering in Three.js**: feasible as a camera-facing billboard (`THREE.Sprite` or an instanced quad) with UV offsets into the 3x4 atlas, picking the row from the angle between camera and movement direction, and `NearestFilter` for pixel art. The blob comes from `getBlob` on the user's PDS (CORS `*`). It would look like a 2.5D "Paper Mario / Octopath" character in a 3D world. That can be charming, but it clashes with a realistic terrain style.
- **Recommendation**: **do not use it in v1.** Coverage is too low to decorate plots. **Maybe later**: an opt-in player avatar for logged-in players who have an `actor.rpg.sprite`, rendered as a billboard in third person, with our own default avatar otherwise. It costs little once OAuth exists, and it is a nice nod to the ecosystem. Before shipping, ask rpg.actor about display rights for generator-made sprites.

## Open questions for the owner

1. **Jetstream v2 API key**: create one on bsky.network and run one test snapshot (for example `collections=app.bsky.actor.profile`) to learn the byte quota. This decides between "Jetstream archive" and "artaquest graph plus our own text fetch".
2. **Plot target vs. active set**: about 3-5M accounts pass a reasonable activity filter, while the brief targets about 1M plots. Is a follower threshold acceptable as the cut, or should the world grow?
3. **Opt-out mechanism for v1**: is "block @profile.garden means excluded" acceptable? This needs an official account and a monitored contact email.
4. **Avatar rendering**: Cloudflare Worker proxy (recommended) or HTML overlays?
5. **Text features**: are cluster keywords from bios alone acceptable for v1? That avoids fetching posts at all and simplifies consent. Posts can be added later.

## Sources

- Hugging Face API and dataset cards: https://huggingface.co/datasets/artaquest/bluesky-follow-graph , https://huggingface.co/datasets/artaquest/bluesky-follow-handoff , https://huggingface.co/datasets/tiagozip/bluesky , https://huggingface.co/datasets/labofsahil/bluesky-datatset , https://huggingface.co/datasets/andrewconner/bluesky_profiles , https://huggingface.co/datasets/alpindale/two-million-bluesky-posts
- tiago.zip dataset license: https://tiago.zip/license/
- Failla and Rossetti, Bluesky Social Dataset: https://zenodo.org/records/14669616 , https://arxiv.org/abs/2404.18984
- Balduf et al., "Looking AT the Blue Skies of Bluesky", IMC 2024: https://doi.org/10.1145/3646547.3688407
- "A Blue Start": https://arxiv.org/abs/2505.11608
- microcosm (Constellation, Spacedust, Slingshot, UFOs): https://microcosm.blue/ , https://constellation.microcosm.blue/ , https://ufos-api.microcosm.blue/openapi , https://slingshot.microcosm.blue/
- lightrail: https://tangled.org/microcosm.blue/lightrail
- Jetstream v2: https://github.com/bluesky-social/jetstream (README and docs/README.md RFD), https://bsky.network/docs/jetstream , https://bsky.network/docs/jetstream-replay , npm `@bsky/jetstream`
- Tap: https://github.com/bluesky-social/indigo/tree/main/cmd/tap , https://docs.bsky.app/blog/introducing-tap
- Backfilling guide: https://atproto.com/guides/backfilling
- Rate limits: https://github.com/bluesky-social/bsky-docs/blob/main/docs/advanced-guides/rate-limits.md
- Developer guidelines: https://github.com/bluesky-social/bsky-docs/blob/main/docs/support/developer-guidelines.md
- Account status spec: https://atproto.com/specs/account
- Label spec: https://atproto.com/specs/label
- NSID and lexicon specs: https://atproto.com/specs/nsid , https://atproto.com/specs/lexicon
- Permission spec: https://atproto.com/specs/permission
- `!no-unauthenticated` usage: bluesky-social/social-app `src/screens/Settings/components/PwiOptOut.tsx`, `src/lib/moderation/useGlobalLabelStrings.ts`; bluesky-social/atproto `packages/api/src/moderation/subjects/account.ts`
- User intents proposal 0008: https://github.com/bluesky-social/proposals/blob/main/0008-user-intents/README.md , https://tangled.org/bnewbold.net/user-intents
- Community AI preference lexicon: https://github.com/lexicon-community/lexicon/tree/main/community/lexicon/preference
- 2024 dataset controversy: https://www.404media.co/bluesky-posts-machine-learning-ai-datasets-hugging-face/ , https://techcrunch.com/2024/11/27/blueskys-open-api-means-anyone-can-scrape-your-data-for-ai-training , https://techcrunch.com/2025/03/10/bluesky-is-weighing-a-proposal-that-gives-users-consent-over-how-their-data-is-used-for-ai/
- User statistics: https://techcrunch.com/2026/08/11/blueskys-active-user-base-is-shrinking-as-its-focus-expands-beyond-the-app/ , https://searchengineland.com/guide/bluesky-statistics
- atcute: https://tangled.org/mary.my.id/atcute , npm `@atcute/*`
- rpg.actor: https://atproto.com/blog/rpg-actor , https://rpg.actor/dev-guide , https://rpg.actor/lexicons/actor.rpg.sprite.json , https://rpg.actor/terms , https://itch.io/jam/rpgactor
- Hubble / Bridgy Fed export numbers: https://updates.microcosm.blue/3msgfry4zt227
- Measured endpoints (2026-12-09): `relay1.us-east.bsky.network` (`listHosts`, `listRepos`, `listReposByCollection`), `*.host.bsky.network` (`listRecords`, `getRepo`, `getRecord`, `getBlob` headers), `public.api.bsky.app` (`getProfiles`, `getFollows`), `cdn.bsky.app` (CORS headers), `plc.directory/export`, `jetstream.us-east.bsky.network` (`planSnapshot` 401)
