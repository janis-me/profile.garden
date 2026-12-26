# 72: Review of the `verify` build, and the plan for the next one

Update 2026-12-26: the build of part 2 exists (`2026-12`); its measures and decisions are in 71, section "Build `2026-12`".

Status: 2026-12-25. Part 1 is measured on `packages/map/data/builds/verify` (2,428,291 accounts, 920 groups). Parts 2 to 4
are proposals; the open decisions are in part 5. Background: 70 (first run), 71 (methods), 80 (clustering), 81 (labels).

## 1. What is good and what is bad

Good, and worth keeping:

- Similar accounts live close together. Of the 15 most similar accounts (by the similarity vectors, 1,000 random
  accounts), 61 % live within 200 m and 76 % within 500 m; the median distance is 140 m.
- Groups are dense in the graph: 94 %, 88 % and 83 % of the edge weight stays inside a region, city and neighbourhood.
- 83 % of the eight nearest plots belong to the same neighbourhood.
- The graph is the full network (47.3M accounts, 2.73B follows), not a sample. More data is not what is missing.

Bad:

| Problem | Measured | Cause |
| --- | --- | --- |
| Hidden and deleted accounts have plots | 13 % of 20,593 sampled profiles carry `!no-unauthenticated`, 2 % no longer exist | the `consent` step was never run |
| Levels that are no levels | 50 of 84 regions hold one city, 106 of 245 cities one neighbourhood; 787 distinct names for 920 groups | the resolutions 5 and 0.5 on small graphs |
| Region sizes | 17 to 291,341 accounts; 21 regions have fewer than 200 | the minimum size of 50 applies to neighbourhoods only, and not to isolated ones |
| Groups in pieces on the map | 18 % of neighbourhood members live outside its main area; 255 of 591 neighbourhoods have less than 80 % in one piece | grouping and arrangement never see each other |
| Borders depend on the seed | ARI 0.56 between two seeds for neighbourhoods (80) | many equally good solutions |
| Weak labels | 21 neighbourhoods (16,600 accounts) have no accounts that many members follow; 279 of 7,360 anchors no longer exist; "after dark" is the tag of 128 of 591 neighbourhoods | cards use few signals, and dead anchors are not replaced |
| The adult flag is a judgement | 186 groups, from the name tag | no measured share of labelled accounts |

Bias towards the owner's account:

- 12 follow edges of that account were added by hand to the graph (6 follows, 6 followers). The account is eligible
  without them, and 12 of 2.73B edges do not move the map, but a clean build must not have them. The build links the
  edge files of the research test, so it has to be converted again from the dataset.
- That account's neighbourhood was the example used to judge the results. The next build is judged by the measures in
  part 3, on random accounts.

## 2. Proposed pipeline

One command, `garden-map build <dir>`, runs a fixed graph of steps:

    source -> eligibility -> profiles -> consent -> similarity -> knn -> grouping -+-> placement -> export -> bake
                                                                      arrangement -+
                                                       grouping -> cards -> naming ---------------> export
    every step -> report

- **Skips and retries.** Each step has a key: the hash of its parameters, its code version and the keys of its inputs.
  A step whose key is stored is skipped. A step writes to a temporary folder that is renamed when it is complete, so a
  failed step leaves nothing behind and the next run continues there.
- **Parameters in one file** (`build.toml`, tracked in git), so a build is described by the commit.
- **Naming is a step like the others.** For every group it sends the card to a model and checks the answer against a
  schema (length, unique among siblings, allowed tags, no sensitive traits); a failed answer is asked again with the
  reason. A model is not deterministic, so its answers are stored by the hash of the card in a tracked file. The same
  card always gives the same name, and only new or changed groups cost a request. Corrections by the owner live in a
  second tracked file and always win.
- **Names survive a new build.** Before naming, new groups are matched to old ones by shared members. A clear match keeps
  its name; the threshold is to be set on two seeds of the same data.
- **Repeatable numbers.** Two runs with the same key must give the same bytes. The nearest-neighbour search and t-SNE
  use several threads, so this has to be tested; where it fails, the stored output is the reference.

Changes to the methods, in order of value:

1. Consent for everybody, before similarity. 2.43M profiles are about 97,000 requests; at the public limit of 3,000 per 5
   minutes that is about 2.7 hours, resumable. It also gives every bio, language and label, so the cards improve
   and `adult` can be the measured share of labelled accounts.
2. Regions from the top down (Leiden on the whole graph, then inside each region). 80 measured this as better for
   regions: modularity 0.903 against 0.889, the largest region 138k instead of 291k, 24 single-child regions
   instead of 50.
3. A minimum size on every level, and a level only where it splits something; the game must then accept a town without
   neighbourhoods instead of a copied name.
4. A cleanup after arrangement: a member far outside its group's main area joins the group around it, if the graph
   agrees that it is about as close.
5. Resolutions chosen by a scan over several seeds instead of by eye.

## 3. Measures that decide whether a build is good

The `report` step writes these and compares them with the previous build. The starting values are those of part 1.

- share of similar accounts within 200 m and 500 m;
- share of each group in one piece; single-child groups; smallest and largest group per level;
- agreement between two seeds;
- share of starter packs whose members share a neighbourhood or city (an outside check that no step was tuned on);
- neighbourhoods without a well-known anchor, dead anchors, duplicate names;
- a page with 50 random groups for the owner to read, chosen by the seed.

## 4. Order of work towards an MVP

Before the build (blocks a public release):

1. Pipeline runner, clean source, consent, report. Then the grouping changes, one at a time, each judged by the report.
2. Naming step, then the full build.

In parallel, because it does not touch `packages/map/python`:

1. Release setup: static hosting for the game and the 260 MB snapshot (17,417 chunk files), the production
   `oauth-client-metadata.json`, and CI (there is none).
2. Accounts without a plot. The map has 2.4M of 47M accounts, so most visitors who sign in own nothing today.
   This is the largest gap of the MVP.
3. The first minutes: what a new player sees, and what they are told to do.
4. Performance on phones and weak GPUs, and Safari. None of it is measured.
5. Code cleanup: `avatar/voxel.ts` (about 900 lines) holds shape, props and painting in one file.

After the MVP: the backend with multiplayer, and activity data from Jetstream.

## 5. Decisions for the owner

1. Who gets a plot. 90 days and 50 edges gives 2.43M accounts; 180 days and 20 edges gives 3.96M (70), and was never
   run, so its memory use on 30 GB is unknown.
2. What an account without a plot gets. Proposal: a free cell near the accounts it follows. The map keeps 95,997
   single empty cells and 27,997 empty blocks. Handing them out needs a small server or a scheduled rebuild.
3. Which model names the groups, and whether that may cost API requests.
