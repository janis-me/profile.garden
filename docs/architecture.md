# Architecture

profile.garden is a client-side web game. Every relevant atproto account gets a garden plot in one large procedural
world, placed by similarity so communities form cities. The map is baked offline into static files; the game streams
them and fetches live profile data from the public AppView. No backend in v1; one is planned for multiplayer.

## Layers

The bake is a chain of layers. Each reads only the outputs (contracts) of earlier layers, so any layer can be replaced
without touching the others. Only placement knows about density and world size; the game sees only the snapshot.

| Layer       | Contract                                       | Current method                                                   |
| ----------- | ---------------------------------------------- | ---------------------------------------------------------------- |
| Source      | A: accounts, follow edges with day             | HF dataset `artaquest/bluesky-follow-graph`                      |
| Eligibility | A': node ids that get a plot                   | activity and edge thresholds, exclusion list                     |
| Similarity  | B: vectors, cosine = alike                     | two-sided TF-IDF SVD of the follow graph                         |
| Grouping    | C: nested groups region > city > neighbourhood | Leiden on a 15-NN graph, levels aggregated bottom-up             |
| Arrangement | D: 2D points, unitless                         | openTSNE on the kNN graph                                        |
| Placement   | E: one lattice cell per account, landforms     | global scale, planned empty space and spawn, per-block LAP       |
| Naming      | L: names and keywords per group                | anchor-account cards, named by an LLM agent, reviewed by a human |
| Bake        | F: snapshot (manifest, chunk files, labels)    | TypeScript, uses worldgen for baked heights                      |

Contracts B to E are arrays aligned with the eligible set. Each file stores the node ids of its rows, and loading
checks them, so a layer that reorders or drops rows fails instead of mixing up accounts. A build made only from the
fake layers (`garden_map/fakes.py`) must pass validation; this is the test that the layers are independent. The
snapshot schema lives in `@profile-garden/core` (`src/snapshot.ts`) and contains no method-specific data.

## Data

- Source: a full crawl of Bluesky follow records (2.73B follows, 47.3M accounts, Nov 2026), CC BY 4.0. Credit it in
  the game. Its follow counts match live data (median ratio 1.00 on a random sample). It has follows only, so
  "active" means "created a follow recently".
- The Jetstream v2 archive is not used for the graph: follows touch almost every archive segment (about 2.2 TB at a
  quota of about 170 GB per day). Jetstream live (keyless) is the planned freshness source.
- Eligibility v1: a follow created within 90 days of the crawl, at least 50 follows plus followers, at most 10,000
  follows. This gives 2.43M accounts. Deliberately strict; widen it once activity data from Jetstream exists.
- Plots carry only a DID. The game loads handle, display name, avatar (as an HTML overlay; `cdn.bsky.app` sends no
  CORS headers) and labels for the nearest plots from the public AppView (`getProfiles`, 25 per call, throttled and
  cached). Each player's requests count against their own IP, so no backend is needed in v1. Search resolves a handle
  to a DID (`resolveHandle`) and finds the plot in a static DID index.
- Consent: deleted, deactivated and `!no-unauthenticated` accounts render without name or avatar, live. Open: the
  snapshot still lists their DID and position; a bake-time exclusion (for example from a Jetstream consumer that
  collects these labels) would remove them entirely. The `consent` step in `packages/map` does this with one bulk
  AppView pass and also excludes accounts that block the project account (the v1 opt-out). Never publish post text.
  No other moderation: every eligible account is shown.
- Bake-time profile data for naming (anchor handles, sample bios) comes from the same AppView endpoint.

## Map bake at full scale

Measured on 2.43M accounts, one machine (32 threads, 30 GB RAM, CPU only): about one hour end to end.

- Grouping: resolutions 20 / 5 / 0.5 give 591 neighbourhoods (median 3.6k accounts), 245 cities and 84 regions.
  Choose resolutions with a resolution scan and several seeds, not by eye. Neighbourhood borders are partly arbitrary
  (seed-to-seed ARI 0.56); accepted, because plot positions do not depend on them.
- Placement: 16 m plots, occupancy 0.9: most of the empty land is whole empty blocks spread evenly, the rest single
  empty cells, and a spawn green near the middle on a border between cities (landforms). The world is about 44 x 43 km
  (world spec 2). 56 % of each account's 10 nearest neighbours in the arrangement stay among its 10 nearest plots.
- Naming: groups are described by anchor accounts (accounts the members follow, scored with c-TF-IDF, with reach),
  not by their most famous members. Topics come from Bluesky's own interest categories. A Claude Code agent on Haiku
  writes names from the cards; the owner reviews them; corrections live in an overrides file.
- Each step writes `<step>.json` with its parameters and metrics. Manual changes to data are not allowed in a release
  build.
- Bake (TypeScript): about 9 s for 2.43M plots, 23k chunk files and 4,096 DID index shards, 275 MB of JSON before
  compression. Cities with at least 300 plots get their own ground level and a country road (a spanning tree of the
  city centres).

## World

- Geometry (`@profile-garden/core`, `src/world.ts`, world spec 2): 16 m cells in blocks of 4 x 2 cells, so every plot
  fronts a street. The gap after each block has a street kind from a periodic table (footpath, lane, street, main
  street), and a smooth warp of at most 9 m bends the lattice. A cell averages 17.75 m along x and 19.875 m along z;
  placement scales the arrangement by that pitch, so it keeps its proportions in meters. Data chunks (288 m, one file
  each), render chunks (72 m) and the macro raster (72 m) are world-space squares. Everything a height sample reads
  lies within `LOCALITY_RADIUS`, and each chunk file carries that ring, so chunks need no stitching.
- Worldgen (`@profile-garden/worldgen`) = f(seed, macro raster, chunk file), in ordered layers: terrain, streets and
  lots, fields, ground, features. Each layer has a data registry of kinds (street, lot, field, surface, feature). A new
  feature kind is one registry row, one generator line and one asset in `@profile-garden/assets`; the asset registry
  is typed by kind, so a missing asset does not compile. The bake keeps only what needs global context or is
  expensive: block heights (relaxed to a 5 % street slope), plot masks, roads, the macro raster, labels.
- Landforms: land that placement plans for the world rather than for an account (`landforms.json` in contract E,
  `manifest.landforms` in world meters, snapshot format 3). Each kind is planned by placement, shaped at large scale
  by the bake (macro raster, roads) and finished by worldgen (`landforms.ts` and a feature generator). The only kind
  so far is the spawn green, where new players start (`spawnStart`).
- Determinism: all gameplay-relevant world generation runs on the CPU in TypeScript and may use only `+ - * /`,
  `sqrt`, the floor family, `Math.fround` and `Math.imul`. `Math.sin`, `cos`, `pow`, `hypot` and `**` differ between
  JS engines. Noise is a vendored FastNoise Lite. The golden hash is identical in Node, Chromium and Firefox
  (`test:browser` in worldgen); WebKit/Safari is not yet tested. GPU shaders handle visual detail only.
- The client pins a worldgen version; the `latest` pointer only moves to snapshots baked with that version.

## Game

- three.js with `WebGPURenderer` and its automatic WebGL2 fallback, all shaders in TSL. React Three Fiber 9 (v10 is
  in beta and not yet supported by the Rapier bindings). Post-processing uses three's own `RenderPipeline` (GTAO,
  bloom, a colour grade, SMAA), which runs on both backends; `@react-three/postprocessing` is WebGL-only and not used.
  `?quality=low` turns off shadows, AO, grass and SMAA (FXAA instead).
- Ground: worldgen writes a control map per chunk (two strongest of seven ground materials, their share, flags), packed
  into one atlas texture. The terrain material blends the two materials by height, with normal maps, world-space UVs
  and side projection on steep faces. Textures come from `@profile-garden/assets`. Grass blades are one instanced mesh
  wrapped around the camera; they read height and grass share from a near-ground texture built from the LOD 0
  chunks. Wind is done in the vertex shader: templates carry a sway weight in the vertex colour alpha (`<Sway>` in
  the asset components).
- Character: ecctrl with Rapier, a 1.8 m capsule, jumping, a first-person toggle. ecctrl 2.0.2 does not read drei
  `KeyboardControls`, so keys are forwarded to `setMovement` every frame. Touch controls are in v1 scope.
- Assets are R3F components (`apps/game/src/assets`, one per feature kind, with detail levels and variants). At
  startup the game renders each once, hidden, and keeps its triangles and colours as a template. Workers stamp the
  templates into one merged mesh per chunk (about one draw call per chunk). So a component may use shapes and plain
  colours only: hooks, animation, textures and per-plot state do not survive. Animated or interactive things (plot
  customizations, houses with state) will need a second path, for example instanced or individual R3F objects for
  the few plots near the player.
- Chunk streaming outside React: a worker pool (comlink) builds chunk meshes (`buildChunk` in `@profile-garden/assets`),
  stamping the asset templates into one merged mesh per chunk, and transfers typed arrays; the main thread integrates
  at most two chunks per frame. Merging matters because `WebGPURenderer` has a high cost per object. Heightfield
  colliders only for the 3 x 3 chunks around the player.
- Plot cards instead of name signs: worldgen places an invisible plot anchor on the gate post on the lattice +x side
  of each gate, and the game shows a card with the owner's name and actions over the nearest one (it moves to another
  plot once that one is 1 m nearer). Names come from a `ProfileSource` (now the public AppView through core's
  `fetchProfiles`; later possibly the backend), requested for the plots around the player. Hidden, deleted and
  unknown accounts get no card, so the game does not single them out.
- Spawn and teleport: `?plot=<handle or DID>` and the search field in the menu (`/`) resolve the handle
  (`resolveHandle`), read one shard of the DID index, and the player starts or jumps in front of that plot, facing it.
  Minimap and fast travel (planned): Leaflet with `CRS.Simple` over baked image tiles.
- Measured on an RTX 5070 Ti: about 7 ms to build a chunk in a worker, 1.3 ms of main-thread work per frame. An
  integrated GPU (Firefox, WebGL2) keeps 60 fps standing but stutters when moving fast; the low quality preset
  (`?quality=low`) is not measured on that GPU yet.

## Backend (decided, not built yet)

There will be a backend: Node.js with hono and oRPC, in `apps/server`. The split: whatever the client can do itself it
does, through `@profile-garden/core` (live profiles, handle resolution, the DID index). Heavy work that profits from a
shared cache goes to the backend: per-chunk batches of plot content (bios, customizations, integration activity),
indexers fed by Jetstream, and multiplayer. atproto stays the store for persistent player data such as plot
customizations. The game reads profiles through a `ProfileSource`, so a backend source can replace the AppView
without other changes. Plan, open in its details:

- An oRPC API for request/response calls (opt-out, customization writes, chunk content) and real-time rooms over
  WebSockets. Each room covers an area of the world (a group of data chunks); a client joins the rooms around it and
  receives nearby positions at about 10 Hz as small binary messages, interpolated on the client (interest management
  on the chunk grid).
- Message types and the API contract live in `@profile-garden/core`, like the snapshot schema.
- Until then the game keeps player state behind a small interface, so remote players can be added without rework.
- Browsers cannot use native gRPC. WebTransport (datagrams) would suit positions better than WebSockets; check its
  browser support before choosing it.

## Open

- Hidden accounts (`!no-unauthenticated`, about 15 %): the snapshot still lists their DID and plot. Recommended: run
  the `consent` exclusion before any public release.
- WebKit/Safari golden hash (WebKit does not start on the dev machine yet), and a full bake with names.
- Safari determinism, weak-GPU and mobile performance.
- Terrain variety and vegetation placement (in progress).
- Starter packs (A Blue Start dataset, 365.8k packs) as an external check of grouping quality; honour
  `app.bsky.graph.referencelistoptout`.
