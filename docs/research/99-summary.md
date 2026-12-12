# Research summary and reconciled plan

This file condenses 10, 20, 30 and 40 into one plan. Where those files disagree, this file is the reconciled decision. Details, measurements and sources are in the topic files.

## Pipeline (bake, offline, run manually)

1. Gather (TypeScript, `@atcute/*`). The follow graph comes from the Jetstream v2 archive (`@bsky/jetstream` 1.0.0, needs a free API key with an unknown quota). The fallback is the Hugging Face dataset `artaquest/bluesky-follow-graph` (CC BY 4.0, Nov 2026, 2.73B edges, 47.3M accounts, follows only). Profiles (bio, display name, handle) come from the AppView `getProfiles` at 25 per call. No post crawl in v1. Crawler state lives in `node:sqlite`, and the hand-off to ML is zstd Parquet written via DuckDB. (20)
2. Eligibility: an active account with a profile, activity in the last 90 days, at least N followers and follows, and no spam labels. Exclude `!no-unauthenticated`, explicit AI or bulk-data denials, and accounts that block the profile.garden account. That gives about 3-5M accounts before tuning N. (20)
3. Embed (Python via uv). Two-sided (followers and following) TF-IDF-weighted truncated SVD, 64+64 dims, on CPU. The upgrade path is BPR or TwHIN-style training on the GPU. The choice between them is made by held-out link prediction on a 200k-500k subgraph. (10)
4. Cluster: Leiden on a 15-NN graph of the embedding, with three nested levels and stable IDs via `initial_membership` plus overlap matching. leidenalg is GPL-3.0, which is fine for an internal tool. (10)
5. 2D: openTSNE. Version N+1 warm-starts from N, re-seeds accounts that moved to their neighbours' median, then runs 100-300 iterations without early exaggeration. The build fails if the median drift goes over the limit (about 2%). A full re-layout happens only as a "major" version. (10, section 4.3)
6. Plots: one disc per neighbourhood, sized by members / occupancy, where occupancy comes from cluster cohesion, not 2D density. Overlap between discs is removed, then members are assigned to cells with `lap.lapjv` in blocks of at most 600 points. Plots are sticky across versions. (10, section 6)
7. Names: top accounts in the cluster, c-TF-IDF over bios against sibling clusters, then one LLM call that sees the sibling names. Names need a manual review before release. (10)
8. Bake (TypeScript): the macro raster, block heights, road polylines (Delaunay -> MST -> A*), chunk files, minimap tiles, a search index (sorted pages) and a DID index (1,024 prefix shards). Output goes to one immutable folder per snapshot on R2 behind a custom domain, plus a `latest` pointer. (40)

## World geometry (reconciled 10 vs 40)

- There is one global integer lattice: a 16 m cell, 4x4 cells per block, an 8 m street, so a 72 m block pitch. These numbers are placeholders, and only their multiples matter.
- Neighbourhood discs from (10) are rasterized onto this block lattice. Every block that a disc touches is "city". LAP assigns members only to cells in those blocks. Cells left empty become gardens. This fits both docs: occupancy drives density (10), and streets stay implicit lattice gaps (40).
- Chunk sizes: the data chunk is 4x4 blocks = 288 m (40). The render chunk is 72 m, one block pitch, not the 64 m in (30). That makes 4x4 render chunks per data chunk, and LOD rings in render chunks out to about 500 m.
- Locality invariant: `h(x,z)` reads only the seed, the macro raster, block heights within one pitch, and roads within their falloff. Each chunk file duplicates that border ring, so there are no seams and no stitching. (40, section 4.4)

## Determinism

- Measured in V8 and SpiderMonkey: `+ - * /`, `sqrt`, `fround`, `floor` and `imul` are identical. `sin`, `cos`, `pow`, `hypot` and `fract(sin)` hashes differ.
- `packages/worldgen` may use only the safe set. This is enforced by a grep/lint test and by golden chunk-hash tests in vitest browser mode (Chromium, Firefox, WebKit). Safari/JSC is not yet tested.
- Noise: a vendored FastNoise Lite TS file (MIT), verified as identical in both engines. Per-cell randomness uses an imul hash.
- The client pins `worldgenVersion`, and `latest` only points to snapshots baked with that version.

## Game client

- three 0.187 `WebGPURenderer` with automatic WebGL2 fallback and TSL shaders only. Not WebGPU-only, because that locks out roughly 10%+ of users.
- R3F 9.8.2 (v10 is beta and rapier does not support it yet), drei 10.7.9 limited to renderer-agnostic helpers, and no post-processing in v1.
- ecctrl 2.0.2 with @react-three/rapier 2.2.0. First person comes from camera distance (needs a prototype). Heightfield colliders only in the 3x3 render chunks around the player.
- A chunk manager outside React, a comlink worker pool, transferred typed arrays, and a per-frame upload budget. All static props of a chunk are merged into one vertex-colored mesh, because WebGPURenderer has a high per-object cost.
- Signs: a pool of the ~64 nearest labels drawn with Canvas 2D into an atlas texture. drei `Text` does not work on WebGPU.
- Textures: material weights per vertex from worldgen, a texture array generated in a worker at load time, world-space sampling, and triplanar only for stone.
- Biomes: Minecraft-style multi-noise nearest-point lookup with blending in climate space. Community labels can later become extra climate inputs from a baked raster.
- Minimap and fast travel: Leaflet 1.9.4 `CRS.Simple` over baked WebP tiles.
- Live metadata: `getProfiles` (CORS `*`). Avatars on cdn.bsky.app send no CORS header, so they need a Worker proxy or HTML overlays.
- Tooling: Vite 8.4.2, React 19.3.1, TS 7.0.2, zustand 5.1.0, vitest 5.1.2, stats-gl. r3f-perf does not work with WebGPU.

## Rejected, with reason

- UMAP and force layouts at this scale fail in known ways (Gustafson's 13M map). HDBSCAN leaves 7-78% of points unassigned.
- graphology, umap-js and tsne-js do not scale to 1M+ nodes.
- InstancedMesh2 pins three r186 and patches the renderer. pmndrs postprocessing has no WebGPU support.
- A full own crawl means TBs of downloads and days of work. MiniSearch/FlexSearch indexes are about 22 MB+ at 1M. WASM worldgen only adds a libm.
- rpg.actor: 2D pixel sprites, about 1.3k users, unknown license. Maybe later as an opt-in avatar.

## Owner decisions after review (2026-12-09)

These override the sections above where they conflict.

- Simplicity first. Code quality and reliability matter more than layout stability, and drift between versions is acceptable. v1 does a fresh layout per build, at most initialized from the previous positions. Re-seeding, drift budgets and cluster ID matching are deferred until real data shows they are needed.
- Plot placement v1: scale the t-SNE map globally so its area fits the plot count, then snap to the lattice with per-block LAP. Use neighbourhood discs only if real data shows that unbalanced density breaks this. Note: t-SNE's perplexity calibration evens out local density, so 2D density is a weak signal for real community density. Filtering out inactive accounts reduces the dense cores, but it does not remove that effect.
- Eligibility: there is no follower threshold. "Listeners" (many follows, few followers) are included, because the following-side embedding places them. The criteria are recent activity of any kind (posts, likes, follows, reposts) plus a minimum total edge count (in plus out) so the account has a meaningful position. Thresholds are to be tuned on real data.
- Opt-out: excluding `!no-unauthenticated` accounts is required. Deletions and deactivations must propagate. "Block the profile.garden account" is the v1 opt-out.
- Avatars are shown as HTML overlays, with no proxy.
- Cluster names: the bake writes one small review file per release (all clusters with level, parent, size, top accounts, keywords, name). The owner reviews it and sends corrections, and those corrections are stored as overrides that are applied on the next bake. The client loads all labels as one file, because about 3k names are well under 1 MB.
- Plot cell is 16 m. The player capsule must be set to a human scale (about 1.8 m). ecctrl's default capsule is about 1.2 m.
- The space between cities is land. Sea comes later.
- Search covers handles only. The bake stores DID and handle per plot. Display names are fetched live via `getProfiles` for nearby plots, about 3 requests for the 64 nearest labels.
- Jumping is required, so Rapier stays. Vehicles may come later.
- Touch controls are in v1 scope.

## Owner decisions after the real-data test (2026-12-09)

- No moderation role: show every eligible account, including adult-content communities. Bluesky's own avatar rules apply. Only consent exclusions (`!no-unauthenticated`, opt-out by block, deletions) remain.
- Keep 16 m plots and the real-size world (about 44 km across for 2.4M accounts). Fast travel carries navigation.
- Eligibility "a follow within 90 days and at least 50 edges" is accepted for v1, but the owner finds it too restrictive. Widen it later, when activity data from Jetstream live is available.
- Dataset attribution: the HF follow graph is CC BY 4.0 by "ArtaQuest Foundation" and must be credited in the app.

## Findings from tests (2026-12-09)

These override the sections above where they conflict.

- Layer contracts are defined in 50. Every layer must be swappable, and a fixtures world built only from fake layers must load in the game.
- Data (70): the Jetstream archive is not usable for the follow graph (about 2.2 TB, about 13 days at the quota). The bootstrap source is the HF dataset (coverage verified). Freshness comes from `listRecords` per account plus a keyless Jetstream live consumer.
- Pipeline (70): it runs end to end on 2.43M real accounts in about 1 hour on CPU with under 16 GB of RAM. Leiden must use bounded iterations. The resolutions 20 / 5 / 0.5 give a usable hierarchy. Placement uses globally even empty cells (no discs), and the world is 43.7 x 42.7 km.
- Terrain (60): determinism is confirmed in Node, Chromium and Firefox (Safari untested). There are no seams. A chunk takes 7 ms in a worker and the main-thread frame work is about 1.3 ms. The macro cell must be 72 m. Bake heights for all blocks in the city mask. Use the continuous biome kernel. Handle the three r187 `dispose()` and WebGPU fallback-adapter pitfalls. The upload budget is time-based. ecctrl capsule: radius 0.35, half-height 0.45.

## Prior-art reviews (80, 81)

- Grouping (80): keep the kNN graph, Leiden and bottom-up aggregation, because that is the standard pattern. Pick resolutions with a resolution profile and several seeds, and count single-child parents (106 of 245 cities and 50 of 84 regions had only one child in the test build). Stability comes from warm starts and Jaccard ID matching. Rank top accounts by in-group in-degree. Add the parent-consistency report as a build gate. Top-down regions are a candidate, to be decided by the starter-pack test. Seed-to-seed ARI at the neighbourhood level is 0.56, so neighbourhood borders are partly arbitrary.
- Naming (81): adopt Toponymy (MIT, 0.5.5) with our groups as input. Use anchor accounts (c-TF-IDF over followed accounts, with reach) instead of the most famous members. Apply per-language stop words and ICU segmentation. Facets: language (fastText lid.176), adult share (self-labels), and topic (Bluesky's 24 onboarding interests, with IAB 3.1 as a fallback). Review cards sorted by flags, and corrections in `overrides.yaml`. A full rename costs about $0.25 on Haiku.
- Evaluation: use starter packs (A Blue Start, 365.8k packs) as external labels, and honour `referencelistoptout`.

## Owner decisions after the prior-art reviews (2026-12-09)

- Neighbourhood borders are partly arbitrary (seed-to-seed ARI 0.56), and this is accepted. Plot positions do not depend on them. Warm starts keep the borders steady between versions.
- Topic facet: use Bluesky's own interest categories, not IAB.
- Naming runs without an API key. The bake writes one review-card file per level (anchors, keyphrases, exemplar bios, parent and sibling names), and a Claude Code subagent on Haiku writes the names into it, top level first. Toponymy is used for its keyphrase and exemplar extraction, not for its built-in LLM calls. The owner reviews the result.

## Test first

1. Get a Jetstream archive key and download the follow collection once, to learn the quota and size.
2. Run the embedding, Leiden, t-SNE and plot steps on a real 200k-500k subgraph. All numbers so far come from synthetic data.
3. Run golden worldgen hashes in Safari/WebKit.
4. Build a terrain-streaming prototype in a real browser: WebGPU frame time with chunk uploads, ecctrl on a heightfield, and the first-person toggle.
