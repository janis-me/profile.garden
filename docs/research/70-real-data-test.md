# 70: Real-data test of the map pipeline

The first end-to-end run of the bake pipeline (contracts A to E from 50, plus labels) on the real Bluesky follow graph. Run on 2026-12-09 on the owner's machine: 32 cores, 30 GB RAM, CPU only. Code is in `research/prototypes/global-test/` (steps `01` to `09`, plus `check_coverage.py`, `inject_account.py` and `tune_groups.py`). Data is in `research/data/` (gitignored).

## Data source findings

- **Jetstream v2 archive is the wrong tool for the follow graph.** With the owner's key, the planner shows that `app.bsky.graph.follow` touches 8,605 of 9,136 archive segments as whole segments (about 2.2 TB). The quota headers are `headwind-quota-burst-bytes: 1000000000`, `headwind-quota-refill-bytes: 2000000` and `headwind-quota-refill-period-seconds: 1`, so a 1 GB burst and then 2 MB/s, about 170 GB per day. A full follow download would take about 13 days. Even one DID's follows span 566 plan entries, because blocks mix collections. Use Jetstream live (keyless) for freshness, not the archive for a backfill. `planSnapshot` is not exported by `@bsky/jetstream` 1.0.0, so the probe calls the XRPC procedure directly (`probe-plan.ts`).
- **The HF dataset `artaquest/bluesky-follow-graph` is good.** 59.8 GB of CSV, with sha256 verified against the HF LFS ids. It has 2.73B follows with timestamps and 47.3M accounts, crawled 2026-11-15 to 11-28.
  - Coverage check on 299 random accounts: the dataset's follow count divided by the live `followsCount` has a median of 1.00 and a p10 of 0.98.
  - For followers the median ratio is 0.40. That ratio compares against the profile's `followersCount`, which also counts hidden accounts (deactivated, taken down). For the test account, 79 followers are visible via `getFollowers` while the profile shows 118, and the dataset has 75 of the 79.
  - The test account's own follows: 290 of 296 are present. It moved PDS (to npmx.social) in 2026-03, and the crawl still got it.
- The dataset holds follows only. "Activity" can therefore only mean "created a follow recently", which misses accounts that only post or like. A Jetstream live consumer that records the last activity per DID fixes this going forward.
- Converting the CSV to flat int32/int16 arrays takes about 4 minutes in total (pyarrow streaming). One run hit a single-bit flip while reading (`9` read as `)`), although the file on disk was correct. A rerun was clean. The bake should checksum its intermediates.
- `inject_account.py` shows the "dataset plus fresh per-account data" path. It reads follows from the PDS via `listRecords` and followers from the AppView, skips edges that are already present, and appends the rest.

## Eligibility counts (activity = created a follow within D days of the crawl)

| D \ edges (in + out) | >= 1 | >= 10 | >= 20 | >= 50 | >= 100 |
|---|---|---|---|---|---|
| 30 | 2.69M | 2.18M | 2.02M | 1.73M | 1.43M |
| 90 | 4.68M | 3.36M | 3.01M | 2.44M | 1.94M |
| 180 | 7.03M | 4.55M | 3.96M | 3.09M | 2.37M |
| 365 | 11.93M | 6.91M | 5.78M | 4.23M | 3.09M |

The test used 90 days and at least 50 edges, which gives 2,428,291 accounts.

## Pipeline run (2.43M accounts)

| Step | Result | Time |
|---|---|---|
| 03 matrices | F 2.43M x 5.67M (964M nnz), G 2.43M x 6.18M (910M nnz), two streaming passes | 8 min |
| 04 SVD | 64 + 64 dims, sklearn `randomized_svd`, float32 | 16 min |
| 05 kNN | pynndescent, 15-NN cosine, recall@15 0.973 against brute force on 200 samples | minutes |
| 05 Leiden | about 7.5 min per run on the 29.7M-edge kNN graph (`n_iterations=2`); `n_iterations=-1` ran for more than 85 min without finishing | 8 min |
| 06 t-SNE | openTSNE FFT, precomputed uniform kNN affinities, 250 early exaggeration + 750 iterations | 8 min |
| 07 placement | see below | 13 min |
| 08 names | about 12k profiles via `getProfiles`, c-TF-IDF | a few min |

Peak RAM stayed under about 16 GB. The GPU was not needed. A full rebuild at this size takes about 1 hour.

## Grouping

- Leiden resolution sets the group size: RB modularity on the kNN graph at resolution 1, 5, 20 and 60 gives 100, 233, 600 and 1,430 groups. The median sizes are about 24k, 9.5k, 3.7k and 1.7k accounts, and no account ends up in a group smaller than 50.
- Aggregating levels with very low resolutions (0.15, then 0.02) produced one region of 1.2M accounts. With 20 / 5 / 0.5 the result is 591 neighbourhoods (median 3.6k), 245 cities (median 7.5k, max 50k) and 84 regions (max 291k). That is a usable shape.
- The groups are recognizable: US politics and news, academia and science, UK, Spain, Brazil, Germany, France, Korea, Japanese pixiv artists, furries, gaming and streaming, Hazbin Hotel fandom, VRChat, pro wrestling, sports, NFT and tech (with pfrazee.com and atproto.com), and several adult-content regions. Small Thai and Korean roleplay "commu" groups form their own islands.
- Known flaw: aggregation is greedy. The test account's 833-account dev neighbourhood was attached to the French politics city (L1-1, mediapart), probably through French developer accounts in it. The plot itself sits next to similar accounts (see below), so only the label hierarchy is wrong. The hierarchy needs a quality check, for example by comparing each neighbourhood's parent with its strongest neighbour under a different method.
- The c-TF-IDF keywords plus the top accounts are enough for a human or an LLM to name groups. Raw keywords alone are noisy (pronouns, link hosts, "dni", stop words in many languages).

## Placement (contract E)

- The policy is the owner's simple idea. D is scaled globally so that the land (cells within 2 cells of a point) holds N / 0.7 cells. Points are then snapped to cells by recursive bisection and `lap.lapjv` in blocks of 600.
- First version: every block had about 30% spare cells, and the spare cells clumped into wedges and stripes at block edges, which looked like an obvious artifact. Fix: pick the empty cells evenly at random over the land first, so every block is exactly full. The result looks organic and assignment became 2x faster (764 s instead of 1,573 s).
- World: 2,732 x 2,670 cells = 43.7 x 42.7 km with 16 m cells. 33% of the bounding box is plots, and the rest is open land between groups.
- Distortion: the median displacement from the scaled t-SNE position is 33 cells (530 m), p95 90 cells. 55% of each account's 10 nearest neighbours in D are still among its 10 nearest plots.
- Test account: 10 of its 15 most similar accounts (web and JS developers) are within 112 m of its plot, and the farthest is 769 m. Its plot neighbours are developers too.

## Consequences for the plan

1. Data source: use the HF dataset as the bootstrap graph, refresh accounts on non-Bluesky PDSes and recently changed accounts via `listRecords`, and run a Jetstream live consumer for activity, deletions and new follows. Do not use the archive for follows.
2. The pipeline as designed is fast enough on one CPU machine at 2.4M accounts. 4M (180 days, at least 20 edges) should fit in 30 GB with care. Untested.
3. Placement: keep "density from D" with globally even empty cells. It is simple and looks good. Disc-based placement is not needed so far.
4. The world is large: 43 km across for 2.4M accounts at 16 m cells. Fast travel is essential, and the terrain must handle about 1,900 km^2.
5. Moderation is a product question: several regions are dominated by adult content. Self-labels and moderation labels (`porn`, `sexual`, `nudity`, `graphic-media`) are available per account from `getProfiles`. Whether such accounts are excluded, placed in separate regions, or shown without avatars is an owner decision.
