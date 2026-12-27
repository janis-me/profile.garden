# 71: Methods log of the real-data test

This is a complete record of what the test build in 70 did: the data fetched, every parameter, every choice made without discussion, and every manual change. Each choice is marked as **decided** (agreed with the owner), **assumed** (chosen by the agent without discussion), or **manual** (a one-off change to data or code during the run). Code: `research/prototypes/global-test/`.

## Data fetched

| What | From | Amount | Notes |
|---|---|---|---|
| Follow graph | HF `artaquest/bluesky-follow-graph` (CC BY 4.0, "ArtaQuest Foundation") | All 8 edge chunks + `accounts.csv` + `graph_meta.json`, 59.8 GB | sha256 of chunks 6 and 7 checked against the HF LFS ids; the others were not checked individually |
| Archive plans | Jetstream v2 `network.bsky.jetstream.planSnapshot`, owner's key from `.local.env` | About 6 plan requests (metadata only) | No segments or blocks were downloaded |
| Profiles | Public AppView `app.bsky.actor.getProfiles`, 25 per call, about 4 calls/s | About 28k profiles (handle, display name, bio, follower count, labels), cached in `research/data/global-test/profiles.jsonl` | Missing profiles (deleted, taken down, deactivated) are cached as empty |
| Coverage sample | Same endpoint | 300 random accounts | For the dataset-vs-live comparison |
| Test account edges | `listRecords` on npmx.social (follows) and AppView `getFollowers` | 296 follows, 79 followers | See "Manual changes" |

## Manual changes

- **manual:** 12 edges for the test account were appended to the edge arrays with day = 1414: follows and followers that are live but were missing from the dataset (`inject_account.py`). No other account was changed.
- **manual:** a conversion run failed on a one-bit read error. The partial output was truncated back to row 2,048,042,486 and the chunks were converted again.
- **manual:** grouping was run twice. The first resolutions (1 / 0.15 / 0.02) gave one region of 1.2M accounts and were rejected after looking at the result. The final run uses 20 / 5 / 0.5.
- **manual:** placement was run twice. The first version left wedge-shaped empty areas and was replaced (see "Placement").
- **manual:** Leiden's `n_iterations=-1` ran for more than 85 min without finishing and was changed to 2.
- **manual:** the viewer's region-label size threshold was raised to 15,000 after looking at a screenshot.

## Conversion (01)

- **assumed:** timestamps are reduced to whole days since 2023-01-01 UTC (int16).
- **assumed:** the crawl day is fixed at 1414 (2026-11-15, the dataset's documented crawl start). Repos crawled up to 2026-11-28 have later days, which counts them as slightly more active.

## Eligibility (03)

- **decided** (v1, owner finds it too strict): the account created a follow within 90 days of the crawl day, and in + out >= 50 edges.
- **assumed:** activity means "created a follow", because the dataset has follows only. Posting, liking and other apps do not count.
- **assumed:** accounts that follow more than 10,000 accounts are dropped as bot-like (theo.io used a similar cut).
- **not done:** no consent or status filter. `!no-unauthenticated`, opt-out blocks, deactivated, taken-down and deleted accounts were not excluded. A real build must apply these (see 20, section 6).

## Similarity (03, 04): contract B

- **assumed:** both directions of the follow graph are used. F has eligible accounts as rows and the accounts they follow as columns. G has eligible accounts as rows and their followers as columns.
- **assumed:** columns with fewer than 5 entries are dropped. G's columns are limited to followers who created a follow within 365 days. The matrices are binary, so every follow counts the same regardless of age.
- **assumed:** weighting `W = D_rows^-1/2 * A * diag(log((n+1)/(df+1)))`, then sklearn `randomized_svd` with 64 components per side, `n_iter=4` and `random_state=0`. Each side is L2-normalized, the two are concatenated, and the result is L2-normalized again (128 dims). 21,431 accounts have an empty G row, so only their following side counts.
- Only follows are used. Likes, reposts, posts and bios play no part in placement.

## Grouping (05): contract C

- **assumed:** 15-NN cosine graph built with pynndescent (`low_memory=True`, `random_state=0`). It is symmetrized with the max weight, and the weight is 1 - cosine distance.
- **assumed:** Leiden `RBConfigurationVertexPartition` (modularity with a resolution parameter), `n_iterations=2`, `seed=0`. Neighbourhoods use resolution 20 on the account graph. Cities use resolution 5 on the neighbourhood graph (summed edge weights, self-loops kept). Regions use resolution 0.5 on the city graph.
- **assumed:** groups smaller than 50 accounts are merged into the neighbour group they share the most edge weight with (up to 20 rounds). Small isolated components can stay below 50 (min 17).
- **assumed:** cohesion = the share of a group's kNN edge weight that stays inside the group. It is computed, but nothing uses it yet.
- **not done** (recommended in 10): warm starts, cluster ID matching across versions, and the 2D contiguity cleanup.

## Arrangement (06): contract D

- **assumed:** openTSNE on uniform affinities from the symmetrized 15-NN graph (not perplexity-based), PCA initialization, FFT gradients, `random_state=0`.
- **assumed:** 250 iterations with early exaggeration 12 and momentum 0.5, then 750 iterations with exaggeration 1 and momentum 0.8. The learning rate is openTSNE's default ("auto").
- The output is normalized so that the longer bounding-box axis spans [0, 1].

## Placement (07): contract E

- **decided:** 16 m cells, and the policy "scale D globally, keep empty space empty" (owner's idea).
- **assumed:** land = every cell within 2 cells of any point (disc dilation). The scale is found by binary search so that land = N / 0.7 cells.
- **assumed:** empty cells are chosen uniformly at random over the land (seed 0) before assignment.
- **assumed:** assignment by recursive bisection along the longer axis, in blocks of at most 600 points, then `lap.lapjv` on squared distance per block.
- **not done:** sticky plots across versions, streets and blocks (worldgen's 4x4 block lattice is not applied here, so plots are single cells), and any link to cohesion.

## Naming (08): contract L

- **assumed:** samples are drawn per neighbourhood: the 8 members with the highest global in-degree plus 25 random members. Cities and regions reuse their neighbourhoods' samples.
- **assumed:** text is display name plus bio, lowercased, with a Unicode word regex (hashtags kept) and an ad-hoc stop-word list for English, German, Spanish, French and Portuguese. Thai, Korean and Japanese are not tokenized properly.
- **assumed:** c-TF-IDF (BERTopic formula) per level against all groups of that level, with terms that occur at least twice. The label is the top 2 keywords.
- **known flaw:** "top accounts" are ranked by global in-degree, not by followers inside the group. Labels therefore come from the most famous members, which can describe a minority of the group. This caused the test account's dev neighbourhood to look "French".
- **not done:** LLM naming, sibling-aware names, and manual overrides.

### Names of build `verify` (2026-12-25)

- `cards.json` (920 groups) from the `cards` step: 8 anchor accounts per group by c-TF-IDF, and up to 20 sample bios.
- **manual step:** a Claude Code agent (Opus) read the anchors with their reach and the most frequent bio words of every group, and wrote `names.json`: name, tags and one sentence. 84 regions, 218 towns and 485 neighbourhoods were named by hand; the others are the only child of their parent and share its name. The owner has not reviewed them yet.
- **assumed:** names describe what a group follows, not who its members are. Sensitive traits were left out on purpose, and adult groups are tagged "after dark".
- **manual step:** the `adult` flag of a group was set from its "after dark" tag: 186 of 920 groups (9 regions, the others towns and neighbourhoods).
- **known flaw:** groups that follow almost nobody have weak cards. They are called "new gardens" or "mixed".
- `names.json` belongs to one build, because group ids change with every grouping run.

## Build `2026-12`

The first build of the pipeline in `packages/map/python/garden_map/pipeline.py`, from a clean conversion of the dataset
(without the 12 edges that were added by hand to the test build). Parameters are the defaults in code.

- **decided:** candidates created a follow within 120 days and have 50 follows plus followers, or have 1,000 followers and
  a follow within a year. 2,719,009 candidates.
- **decided:** consent before everything else. 27,752 accounts are gone and 399,290 ask to be shown to signed-in users
  only; nobody has opted out yet. 2,291,967 accounts have a plot.
- **assumed:** grouping from the top down (Leiden with modularity, sizes per level from `GroupingParams`), then detached
  pieces join the neighbourhood around them. Because of that last step some groups are smaller than the minimum size.
- **assumed:** territories: the arrangement is cut along the regions and the pieces are moved apart, farther the less
  the regions have in common.
- **manual step:** names. 750 entries of the `verify` names were put into `names.json` with their anchor accounts (entries
  with fewer than 5 known anchors were left out). About 20 names of tiny old groups did not fit and were written again, and
  every entry now has the 20 anchors of its new group. 618 of 1,139 groups found a name there or in their parent. A Claude
  Code agent named the other 521 from the anchors, terms and the share of adult labels. The owner has not reviewed them.
- **manual step:** `adult` follows from the tag "after dark" (296 of 1,139 groups). The measured share of accounts with an
  adult label was read, but is low even where the anchors are plainly adult, because few accounts label themselves.
- **manual step:** the check in `73-after-dark-check.md` found nine wrong groups, which were corrected. Adult groups whose
  other tags are about drawn art or fan fiction now have the tag "18+ art" instead of "after dark" (Cloud Nine, Goth
  Booth and Studio Velours keep it, because they are not mainly about drawn art). 293 of 1,139 groups are `adult`.

| Measure | `verify` | `2026-12` |
| --- | --- | --- |
| Similar accounts within 200 m / 500 m | 61 % / 76 % | 64 % / 79 % |
| Median distance of similar accounts | 140 m | 124 m |
| Nearest plots in the same neighbourhood | 83 % | 93 % |
| Neighbourhood members outside its main area | 18 % | 10 % |
| Smallest neighbourhood | 17 | 820 |
| Regions with one city, cities with one neighbourhood | 50, 106 | 4, 8 |

## Viewer (09, 10)

- Colours: the region sets the hue and the city varies hue and brightness. The image has 1 px per plot. Labels sit at the median plot position of a group. Thresholds: regions of at least 15k accounts are shown at the overview, cities of at least 2k from zoom -0.5, and neighbourhoods of at least 800 from zoom 1.5.

## Environment

- The machine has a Ryzen 9 9950X3D (32 threads), 30 GB RAM and an RTX 5070 Ti, and the GPU was not used. Python 3.15 via `uv run` with inline script dependencies. Library versions are whatever uv resolved on 2026-12-09, because they are not pinned in the scripts.
- Python's SSL needs `SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt` on this machine.

## Terrain prototype

The world spec numbers and fixture data come from 40 and 60. The prototype's own choices (LOD rings, budgets, materials, fixture cities) are documented in 60. One manual change was made afterwards: the keyboard-to-ecctrl bridge in `client/src/Player.tsx`, because ecctrl 2.0.2 does not read drei `KeyboardControls`.
