# 62: Cities, transitions, live names and a world architecture for steady improvement

Status: research and prototype, 2026-12-11. Code: `research/prototypes/terrain/`. Builds on 40, 60 and 61 (later
sections there still hold unless this file says otherwise). Answers the owner's walk-through feedback (points 1 to 6).
Measured on the machine in 60 "Environment" (RTX 5070 Ti, Chromium 159 headless, 1920 x 1080, capped at 30 Hz, so
per-frame numbers are `cpu`, `render()` and GPU timestamp time, not `dt`).

## TL;DR

- Reachability: blocks are now 4 x 2 cells (two plots deep), so every plot fronts a street. Long rows of 8 cells get a
  footpath through the middle. Placement (contract E) is unchanged; only the cell-to-world mapping changed. Cost: the
  world grows by about 9 % in area and the mapping is about 12 % anisotropic (17.75 m per cell along x, 19.9 m along z).
- Cities: four street kinds from a periodic gap table (main street with trees and lamps, street, lane, footpath),
  a dirt track where only homesteads are near, a smooth warp of the whole lattice (at most 9 m, so streets bend by a
  few degrees), terraced plots that follow the hills (streets slope at up to 5 %, each plot is a flat terrace with
  retaining walls), and lot kinds for empty blocks inside a city (square with fountain, park, pond, allotments, green).
- Transitions: a farmland band around every city (patchwork fields in five kinds, hedgerows, dry stone walls, dirt
  tracks, orchards, lone farms, small woods), homestead blocks with orchards and vegetable plots, and streets that
  downgrade to dirt tracks where only homesteads are near. Forest starts where the farmland ends.
- Props: they were already built in the chunk's worker job. The pop-in came from far chunks (LOD2) having no fences,
  walls or sign boards at all, so props appeared when a chunk was rebuilt at LOD1. Now every LOD has every feature
  (simplified far away), and terrain, features, sign anchors and colliders arrive as one result. Only the sign text
  arrives later, because it is live data.
- Live names: plots carry only the DID. A profile store asks the public AppView for the nearest signs in batches of up
  to 25, one request in flight, at least 1 s apart, waits up to 4 s to fill a batch, and pauses above 12 m/s. Measured:
  a 30 s walk through a dense city costs 5 requests, a 30 s flight at 30 m/s 1 request (14 without the speed gate).
  About 15 % of returned accounts carry `!no-unauthenticated`.
- Architecture: a fixed chain of pure layers (terrain, districts, streets, lots, fields, features, scatter), each a
  deterministic function of (seed, macro raster, chunk file), with data-driven registries for street, lot, field,
  surface and feature kinds, and a client asset registry keyed by feature kind. This is the common shape of
  CityEngine, Minecraft, Luanti, Veloren and Unreal PCG; nothing here is new.
- Determinism and locality hold: golden hash `c539475d` (changed intentionally) in Node 26, Chromium 159 and Firefox
  159; 16,880 chunk pairs with 0 border height mismatches; 1,978 render chunks whose features are identical whether
  built from their own chunk file or from all data merged.

## 1. Reachability: blocks two plots deep

### 1.1 Problem and choice

With 4 x 4 blocks, the 4 inner cells of every block touch no street: 25 % of all plots are boxed in. The owner's
suggestion (blocks two plots deep, plus a footpath through long blocks) is the standard urban form for this: a
"double-loaded" block of back-to-back plots, each fronting one street. I checked two alternatives:

- 4 x 4 blocks with a cross of lanes inside: same reachability, but every cell then touches two gaps, which reads as a
  grid of 2 x 2 blocks and costs more street area for no gain.
- Courtyard blocks (plots around an open inner yard): plots face inwards; reachability needs gaps in the ring. More
  geometry rules, and the owner said not to over-complicate.

Chosen: blocks of 4 cells along x by 2 cells along z. Every gap along z is a street that plots front onto. Along x,
the gaps alternate between footpaths and streets, so two blocks form a long row of 8 plots (about 140 m) with a
footpath through the middle, which is exactly "a footpath cut through long blocks". The gate of a plot faces the
street of its row (south row faces -z, north row faces +z).

### 1.2 Lattice space and the street table

Cells map to an unwarped "lattice space" in meters, then to world space by a warp (section 2.3). Per axis, the gap after
block `b` has a street kind from a periodic table (period 8 blocks), so block starts are a prefix sum over one period
and the mapping stays closed-form (`lattice.ts`: `blockStart`, `cellStart`, `locate`):

| Axis | Block | Gap kinds after blocks 0..7 | Period | Mean m per cell |
| --- | --- | --- | --- | --- |
| x | 4 cells (64 m) | footpath, street, footpath, main, footpath, street, footpath, lane | 32 cells, 568 m | 17.75 |
| z | 2 cells (32 m) | lane, street, lane, street, lane, main, lane, street | 16 cells, 318 m | 19.88 |

| Street kind | Gap width | Surfaced strip | Surface | Furniture |
| --- | --- | --- | --- | --- |
| main | 14 m | 8 m | cobbles | trees both sides every 11 m, lamps every 22 m |
| street | 8 m | 5.5 m | cobbles | lamps every 24 m |
| lane | 6 m | 3.5 m | dirt | none |
| footpath | 5 m | 1.8 m | dirt | none |
| track (downgrade) | same gap | 2.6 m | dirt | none |

Consequences:

- Every plot fronts a street, lane or main street; the long rows are crossed by footpaths every 4 plots.
- Plot area share of the lattice falls from 79 % (4 x 4 blocks, 8 m streets) to 73 %. The real world (2.43M plots)
  grows from about 43.7 x 42.7 km to about 43.1 x 47.1 km (+9 % area). The 18 m mean pitch used so far becomes 17.75 m
  along x and 19.9 m along z.
- The mapping is 12 % anisotropic. Placement treats the lattice as isotropic, so the t-SNE map is stretched by 12 %
  along z. I judge this invisible; if not, placement can pre-scale z by 17.75 / 19.9 before snapping (a placement
  parameter, not a contract change).
- Contract E is untouched: one unique integer cell per account. Placement's "per-block LAP" blocks are assignment
  batches, not world blocks (checked in `packages/map/python/garden_map/placement.py`).

### 1.3 World spec changes (`packages/core/src/world.ts`, not edited)

| Now | Proposed |
| --- | --- |
| `WORLD_SPEC_VERSION = 1` | `2` |
| `CELL = 16` | unchanged |
| `BLOCK_CELLS = 4` | `BLOCK_X = 4`, `BLOCK_Z = 2` |
| `BLOCK_PAD = 64` | `PAD_X = 64`, `PAD_Z = 32` |
| `STREET = 8` | `STREET_KINDS` table (name, gap width, surfaced width, surface, furniture spacing) and `GAPS_X`, `GAPS_Z` (gap kind after each block of the 8-block period), as in 1.2 |
| `BLOCK_PITCH = 72` | removed; pitch varies per gap. `blockStart(axis, b)`, `cellStart(axis, c)`, `locate(axis, p)` (lattice meters) |
| `DATA_CHUNK_BLOCKS = 4`, `DATA_CHUNK = 288` | `DATA_CHUNK = 288` as a plain world-space length; data chunks no longer align with blocks |
| `RENDER_CHUNK = BLOCK_PITCH` | `RENDER_CHUNK = 72` (plain number) |
| `MACRO_CELL = BLOCK_PITCH` | `MACRO_CELL = 72` (plain number; still divides `DATA_CHUNK`) |
| none | `WARP_AMP = 9`, `WARP_CELL = 240` and `toLattice(seed, x, z)`, `toWorld(seed, px, pz)` (value noise from `hash32`, 5 fixed-point steps for the inverse; deterministic subset only) |
| `LOCALITY_RADIUS = max(72, 13)` | `LATTICE_READ = 100` (what a sample reads around its lattice point), `LOCALITY_RADIUS = LATTICE_READ + 1.5 * WARP_AMP`, `CHUNK_RING = LATTICE_READ + 3 * WARP_AMP` (ring of block rows in each chunk file, in lattice meters) |
| `blockOfCell`, `cellOrigin` | `blockOfCellX/Z`, `cellCenterX/Z` (lattice), then `toWorld` |
| `chunkKey` | unchanged |

The warp needs `hash32`, so either `hash32` moves into core or the mapping functions live in the worldgen package and
core keeps only the constants and tables. I would put the whole mapping in core: the bake, the game and the minimap
all need it, and it is about 120 lines of allowed math.

Snapshot (contract F, `packages/core/src/snapshot.ts`): the plot row `[cellX, cellZ, did]` stays as it is (it already
has no handle). The block row's last field changes from a 0/1 flag to the plot mask of the block's 8 cells (`0..255`),
which gives both the plot count and which cells are plots, without DIDs in the ring. The macro raster's city-weight
channel becomes the distance to the nearest dense block (PGMR version 3, 4 m units), so zones (city, farmland, wild)
are a worldgen rule instead of baked weights. Data chunk files now hold the block rows within `CHUNK_RING` of their
bounds and the plots whose warped cell centre lies inside them.

## 2. City variety

### 2.1 Street hierarchy

See the table in 1.2. A street segment exists where a city block (any lot kind other than open land) borders the gap.
Where every bordering block is a homestead (1 or 2 plots outside a city), lanes and streets become dirt tracks. Main
streets carry street trees on both verges and lamps; ordinary streets carry lamps on one side. Squares carry lamps at
the corners, parks one lamp.

### 2.2 Lots: what an empty block becomes

Per block, from the block row (plot mask), the macro distance to the nearest dense block and a hash (`lots.ts`):

| Lot kind | When | Ground | Features |
| --- | --- | --- | --- |
| houses | 3+ plots, or 1 to 2 plots inside a city | one flat terrace per cell | fence, hedge or low wall per plot, gate, sign, decoration; gardens get trees |
| homestead | 1 to 2 plots outside a city | terraces | plots as above; free cells are orchards (fruit trees) or vegetable plots |
| square | empty, inside a city, weight 3 | one flat paved pad | fountain, 4 benches, 4 trees, 4 lamps |
| park | weight 4 | follows the street surface (sloped) | meadow, scattered trees and bushes, 2 benches, lamp |
| pond | weight 2 | flat pad with an elliptic basin | water disc, bushes on the rim, tree, bench |
| allotments | weight 1.5 | sloped | plowed ground, 3 sheds |
| green | weight 2 | sloped | natural grass with wild trees |
| none | empty, outside a city | natural terrain | fields or wild land |

"Inside a city" means a macro distance below 20 m to a dense block. The lot kind is computed in the client from data
that is in every chunk's ring, so it can change with a new worldgen version without a rebake.

### 2.3 Warp: streets that bend

`p = w + D(w)`, where `D` is a smoothstep-interpolated value noise on a 240 m grid with amplitude 9 m per axis. Its
slope is at most `1.5 * 2 * 9 / 240 = 0.11`, so streets turn by up to about 6 degrees and blocks stay convex.
Terrain samples evaluate `p` from `w` directly; features defined in lattice space (fence corners, sign, lamp, tree
positions) are placed with `toWorld`, 5 fixed-point steps of `w = p - D(w)` (error below 0.2 mm). Only corner points
are warped; straight segments between them deviate from the warped lattice by less than 1 cm over a 16 m cell edge.
Field parcels use the same lattice space, so field borders near a city line up with its streets, as in real towns.

### 2.4 Terraces instead of flat cities

Old: block heights relaxed to at most 2.4 m per 72 m (3.3 %), whole 64 m pads flat, plus a flattened per-city level.
New:

- The bake relaxes block-centre heights to at most 5 % slope between neighbours (`MAX_SLOPE`), so cities keep most of
  the relief; the macro hilliness in cities is only 15 % below open land (was 25 %).
- Streets lie on the bilinear surface between block centres: they climb and fall with the hills.
- Each cell is a flat terrace at the street surface height of its centre, quantized to 0.25 m. Within 1 m of its edge
  the terrace blends into the street surface (continuous on both sides of every edge, since both sides evaluate the
  same surface there).
- Where a terrace and the street surface at its edge differ by more than 0.45 m, a retaining wall is placed on that
  edge. Squares and ponds are flat pads at their block's centre height; parks, allotments and greens follow the slope.

### 2.5 Gaps

Placement owns where plots are. Inside a city, every empty block becomes a square, park, pond, allotment or green;
blocks with one or two plots in open land become homesteads. That is the "unplanned" part that does not need new data.

## 3. Transitions and open land

- Farmland band: weight `smoothstep(12, 72, d) * (1 - smoothstep(edge, edge + 160, d))` of the macro distance `d` to
  the nearest dense block, with `edge = 330 + 220 * noise` (so the band's outer edge wanders between about 110 and 550
  m), and none on mountains. Forest density is multiplied by `1 - farm`, so woods start where farmland ends.
- Parcels: lattice space cut into columns 112 m wide (jitter 56 m); each column is cut into rows about 88 m long at its
  own jittered positions, which gives the irregular patchwork of real field systems. Field kinds by weight: pasture 4,
  crop 3 (yellow), meadow 2, plowed 1.2 (brown), orchard 1.4 (fruit trees on a 7 m grid), farm 0.8 (barn, shed, two
  trees), copse 1 (a small wood: wild scatter runs at full density).
- Borders: each parcel owns its west and south border; kind by hash: hedgerow 5 (with a tree on 22 % of its 6 m
  segments), dry stone wall 2, dirt track 1.4 (ground surface), open 1.6. One segment in ten is left out as a gateway.
- City edge: blocks with 1 or 2 plots outside cities are homesteads (orchard or vegetable cells, dirt tracks instead
  of streets). The city weight fades over 48 m from the nearest city pad, so the street surface blends into natural
  ground.

## 4. Props appear with their chunk

Finding: fences, signs and trees were already built in the same worker job as the terrain and integrated in the same
frame (frame captures of the old build during the first 8 s after spawn show no frame with terrain but no fences).
What popped in was something else: for LOD2 chunks (beyond 3 render chunks, 216 to 520 m) the old `buildProps` drew
only flat lawn quads and skipped fences, walls and sign boards. When the player moved, chunks entering the LOD1 ring
were rebuilt and their fences appeared. Bushes and small rocks also appeared one ring later, and the sign text appears
200 ms after a sign comes within 80 m.

Changes:

- Every LOD draws every structural feature. LOD2 uses cheaper versions: one rail per fence side instead of posts and
  rails, a thinner hedge, a sign post without a board. Only bushes (LOD2) and small rocks (LOD1 and 2) are dropped.
- One worker job builds terrain, features, the merged feature mesh, sign anchors and colliders, and the chunk manager
  integrates them in one step (`chunk.worker.ts`). Signs are part of the chunk result, not a separate pass.
- The only later part is the sign text: it needs a network round trip (section 5). A sign without a loaded name shows
  a bare board, which is also the final look for accounts without a public name.

## 5. Live names from the AppView

- The snapshot carries no handles (`real-crop.ts` writes `terrain-crop/v3/placement.json` with cells and DIDs only).
- `client/src/profiles.ts`: a session cache `DID -> { handle, displayName } | null`. A request asks
  `app.bsky.actor.getProfiles` for up to 25 DIDs. Accounts the AppView does not return, accounts with the self-label
  `!no-unauthenticated` and `handle.invalid` are cached as `null` and their sign stays without a name.
- Budget (`signs.ts`): the sign pool (64 nearest signs within 80 m) asks for the signs within 64 m, nearest first. At
  most one request in flight, at least 1 s between requests, exponential backoff on errors (up to 30 s). A request
  waits until 25 DIDs are wanted, or a sign without a name is within 24 m, or the first wanted DID has waited 4 s.
  Nothing is requested while the camera moves faster than 12 m/s.
- Benchmarks never call the AppView (`?appview=off`); `bench/appview.mjs` is the only script that does.

Measured (`bench/appview.mjs`, live public AppView, street through the largest city of the crop, z = 3254 m):

| Run | Distance | Requests during the run (start) | DIDs asked | Not shown (`!no-unauthenticated`) |
| --- | --- | --- | --- | --- |
| first version (no batching), walk 5 m/s, 30 s | 150 m | 19 (1) | 30 | 6 of 34 |
| walk 5 m/s, 30 s | 150 m | 5 (1) | 32 | 7 of 43 |
| flight 30 m/s, 30 s, speed gate 12 m/s | 900 m | 1 (1) | 16 | 3 of 27 |
| flight 30 m/s, 30 s, no speed gate | 900 m | 14 (0) | 152 | 22 of 152 |

Median latency 196 to 209 ms, max 455 ms; 0 errors, 0 missing accounts (the crop's accounts are active by
eligibility). Without batching, a walk sent one request per newly visible sign (19 requests for 30 DIDs); waiting up
to 4 s cut that to 5. So a walking player costs about 10 requests per minute, a flying player about 2, and an upper
bound for flight without the gate is about 28 per minute. About 15 % of the accounts in this crop carry
`!no-unauthenticated`: these show a bare board.

In the real game this should call core's `fetchProfiles` (`packages/core/src/atproto.ts`, already batches by 25);
the prototype has its own fetch because it is a standalone workspace.

## 6. Architecture for steady improvement

### 6.1 Prior art

What each system shows about structure (not about looks):

- Parish and Mueller 2001 ("Procedural Modeling of Cities", SIGGRAPH): a pipeline of stages, each consuming the
  previous output: input maps (population, water, elevation) -> road network grown by an extended L-system with
  global goals and local constraints -> blocks -> lots by recursive subdivision (lots without street access are
  dropped) -> buildings. Our "every plot fronts a street" rule is their lot-access rule. Read via a secondary summary;
  the primary PDF was not re-read.
- Mueller, Wonka, Haegler, Ulmer, Van Gool 2006 ("Procedural Modeling of Buildings", CGA shape): rules rewrite shapes
  (split, repeat, component split into faces). In CityEngine every lot gets a rule file with a start rule and
  attributes, so new building types are new rule files, not engine changes. Adopted idea: data per kind, one generic
  interpreter. Not adopted: a grammar interpreter; our kinds are small enough for one function each.
- Kelly and McCabe 2006 ("A Survey of Procedural Techniques for City Generation", ITB Journal 14): compares grid
  layouts, L-systems, agent-based simulation, Voronoi/template methods and shape grammars. For a streamed,
  deterministic world only the local ones fit: grids and templates (and grammars per lot). Agent simulation and
  global L-system growth need the whole city at once; they belong in an offline bake if ever.
- Watabou, Medieval Fantasy City Generator (open source as TownGeneratorOS, Haxe, GPL-3.0): the city is a set of
  patches, each assigned a ward type, and each ward type is its own class that fills its patch (devlog 0.7.0:
  districts grouped from wards of the same type). Adopted: lot kinds as a closed list with one generator each.
  (Ward class names come from my memory of the source; the fetch did not get past the README.)
- Townscaper and Oskar Stalberg's grids: an irregular quad grid (hex grid split into quads, points relaxed) gives an
  organic town on a structure that is still a grid; modules are picked per cell from neighbour configuration, and the
  system may "fail silently". Adopted in spirit: keep a lattice for addressing and bend it (our warp) instead of
  inventing free-form geometry. Not adopted: relaxation, which is iterative and not chunk-local.
- Minecraft structures: a structure set is data (`structures` with weights, `placement` with `spacing`,
  `separation`, `salt`); the start position comes from a hash of the region, so any chunk can tell whether a structure
  starts nearby without generating its neighbours. Jigsaw pieces join templates through named connectors (pool,
  target, name). Adopted: placement by hash of a fixed cell (our lots, parcels, scatter cells), salts per layer.
- Luanti: decorations and schematics are registered as data (`register_decoration`), generated per mapchunk of
  80 x 80 x 80 nodes. Same "registry of kinds + per-chunk generator" pattern (see 61 for the decoration fields).
- Veloren sites: a town is a site with plots on a tile grid; plot kinds are an enum (`PlotKind`) with one generator
  per kind; sites are laid out at world generation and rendered per chunk. Our bake/worldgen split is the same: the
  bake decides what exists at coarse scale, chunks render it.
- Unreal PCG: graphs of sampler, filter and spawner nodes; partitioned generation on a grid, hierarchical generation
  with several grid sizes (large things on a coarse grid, small things on a fine one) and runtime generation around
  the player. Adopted: our layers already use different grids (macro 72 m, parcels about 100 m, lattice, scatter cells
  4 to 23 m), and every layer is evaluated per render chunk.
- Houdini pipelines in shipped games (Far Cry 5, GDC 2018): world tools as node networks (biomes, terrain texturing,
  freshwater, cliffs), baked offline. The lesson is the split: heavy, global decisions offline; light, local ones at
  run time.
- Red Blob Games ("Making maps with noise functions"; mapgen4): build the map as ordered layers (elevation, moisture,
  biomes, objects), each computed per point from earlier layers, so any region can be generated on demand; objects
  on blue noise or jittered grids. That is exactly the chunk-locality rule of 40 section 4.4.

Common pattern: ordered layers, each a function of earlier layers and a seed; a registry of content kinds per layer
(data, with one generator or rule set per kind); placement by hashing a cell of some grid; heavy global work offline,
local work on demand. None of the systems uses one big generator per city.

### 6.2 Proposed architecture

Layers, in order. Each layer is a pure function of (seed, macro raster, data chunk file, earlier layers at the same
point), uses only the deterministic math subset, and reads nothing beyond `LOCALITY_RADIUS`:

| Layer | Module (prototype) | Reads | Produces | Registry |
| --- | --- | --- | --- | --- |
| terrain | `terrain.ts` (`natural`), `biome.ts`, `noise.ts` | seed, macro | natural height, biome blend | biomes |
| districts | `terrain.ts` (`cityWeight`, `farmWeight`) | macro distance, lattice | city weight, farmland weight | (zones) |
| streets | `lattice.ts` | cell lattice, warp | lattice point, gap and street kind | `STREET_KINDS` |
| lots | `lots.ts`, `terrain.ts` (`cityGround`) | block rows | lot kind, ground shape, surface | `LOT_KINDS` |
| fields | `fields.ts` | lattice point, farm weight | parcel, field kind, border kind | `FIELD_KINDS`, `EDGE` |
| ground | `surfaces.ts`, `terrain.ts` (`materials`) | all above | height, 4 texture weights, tint | `SURFACES` |
| features | `features.ts`, `scatter.ts`, `rulegrid.ts` | all above | one instance list per render chunk | `FEATURE_KINDS` |
| assets (client) | `client/src/chunks/assets.ts` | instance list | merged mesh per chunk, colliders, sign anchors | `ASSETS` by kind name |

Data flow per render chunk (in a worker): data chunk file -> `createCtx` (block rows with lot kinds, roads) ->
`buildGrid` (terrain mesh data, calls `sample` per vertex) -> `chunkFeatures` (a 4 m rule grid of `sample`, then
plots, lots, street furniture, fields, scatter, in that order) -> `buildFeatures` (asset registry) -> one transferable
result. A feature instance is 8 floats: kind, x, y, z, a direction or edge vector, scale, variant. Ownership: plot and
cell features belong to the render chunk containing the warped cell centre, all others to the chunk containing their
own (start) point, so no feature is built twice or missed.

Baked (bake, global knowledge): block heights (relaxed), plot masks, plots with DIDs, road polylines, the macro raster
(base elevation, distance to dense blocks, hilliness, mountains), labels. Computed in the client: everything else, and
all of it is versioned with `worldgenVersion`. Rule of thumb: bake what needs global context or is expensive
(relaxation, road routing, distances); compute what is local and cheap. Lot kinds are computed, not baked, because the
macro distance gives them enough context; that keeps new lot kinds a client-only change.

Adding a feature kind (example: a well in some squares):

1. `kinds.ts`: append `{ name: "well" }` to `FEATURE_KINDS` (and to `K`).
2. The generator that places it, for example `lotFeatures` for squares in `features.ts`: `e.point(K.WELL, ...)`.
3. `client/src/chunks/assets.ts`: add `well(b, i, detail) { ... }`. The registry throws at startup if a kind has no
   asset, so a missing step 3 fails loudly.
4. Golden hash changes: bump `WORLDGEN_VERSION`, update the golden value, rebake nothing (unless the bake reads the
   new rule).

Adding a lot kind, street kind, field kind or surface is one table row plus, if it places things, one generator
branch. A new layer is a new module between existing ones that reads only earlier layers; the locality check
(`check-seams.ts`, height seams plus own-file versus merged-data features) tells whether it stays inside the ring.

Rendering path: now every feature is code-generated geometry merged into one mesh per render chunk (draw calls stay at
about one per chunk). When real assets arrive (CC0 GLBs, see 61), an asset entry switches to "instanced": the worker
returns per-kind instance matrices instead of triangles, and the main thread adds them to one `BatchedMesh` per asset
set (one draw per geometry run on WebGPU). The worldgen side does not change.

Keep out of v1: grammars (CGA-like), wave function collapse, agent simulation, relaxation of the lattice, buildings
with interiors. All of them either break chunk locality or are larger than the problem.

## 7. Measurements

Bake (Node 26, real crop `terrain-crop/v3`, 53,994 plots): 2.0 s; 15,569 block rows (was 7,854: more, smaller
blocks, plus the wider ring), 650 road segments, 596 chunk files, 3.4 MB raw JSON, 1.59 MB gzip in total, largest
file 5.0 KB gzip; macro raster 85 KB raw, 33 KB gzip.

Features over every second render chunk of the crop and its margin (Node, `find-spots.ts`): 3.0 ms median, 4.3 ms
p95 per chunk; per 4,352 chunks: 26,680 fence sides, 25,421 hedge segments, 31,386 wall segments (plot, retaining and
field walls), 13,445 signs, 6,221 lamps, 6,774 fruit trees, 47 fountains, 32 ponds, 17 farms, 85 sheds, plus the wild
scatter (17,986 conifers, 25,577 broadleaf trees, 37,701 bushes, 22,878 rocks, 2,226 boulders).

Worker build per 72 m render chunk (Chromium, WebGPU, during a 30 s flight at 30 m/s; median / p95 ms). "features" is
`chunkFeatures` (all layers including scatter), "mesh" is the asset registry plus sign anchors and colliders:

| LOD | total | terrain | features | mesh | 61 (total) |
| --- | --- | --- | --- | --- | --- |
| 0 (1 m) | 9.8 / 12.0 | 8.2 / 9.9 | 1.0 / 1.3 | 0.6 / 0.9 | 5.8 / 9.2 |
| 1 (2 m) | 4.0 / 5.3 | 2.4 / 3.4 | 1.0 / 1.4 | 0.5 / 0.9 | 2.3 / 3.6 |
| 2 (4 m) | 2.2 / 4.6 | 0.8 / 1.3 | 1.0 / 1.5 | 0.2 / 0.4 | 1.1 / 3.3 |

Terrain per sample got about 70 % more expensive (warp, lattice lookups, street surface, field parcels). It is
still well inside the budget: at 30 m/s the request backlog peaked at 56 and drained, as before. Features cost the
same at every LOD (they do not depend on it); LOD2 could skip the small layers if far chunks ever matter.

Main thread and GPU (RTX 5070 Ti):

| | WebGPU | WebGL2 (ANGLE Vulkan) | 61 (WebGPU) |
| --- | --- | --- | --- |
| Initial load to all ~193 chunks (budget 2) | 4.2 s | 4.1 s | |
| Standing in city: draw calls / triangles | 125 / 216k | 125 / 216k | 125 / 192k |
| Standing: frame cpu median / p95 | 0.7 / 1.1 ms | 1.3 / 1.5 ms | 0.8 / 1.2 ms |
| Standing: GPU median | 0.15 ms | 0.15 ms | 0.13 ms |
| Standing in densest forest: draw calls / triangles | 117 / 177k | 117 / 177k | 121 / 188k |
| Flight 30 m/s: frame cpu median / p95 / max | 0.9 / 2.0 / 4.2 ms | 1.4 / 2.1 / 3.7 ms | 0.9 / 2.0 / 4.0 ms |
| Flight: GPU median / p95 / max | 0.16 / 0.17 / 0.18 ms | 0.17 / 0.20 / 1.71 ms | 0.17 / 0.18 / 0.21 ms |
| Flight: draw calls / triangles median (max) | 112 / 192k (125 / 229k) | same | 110 / 162k (124 / 199k) |
| Flight: integration per chunk median / p95 / max | 0.3 / 1.1 / 1.4 ms | 0.3 / 0.9 / 1.3 ms | 0.2 / 0.8 / 1.4 ms |
| Flight: request backlog max | 56 | | |
| Chunk geometry, all ~193 chunks | 23.5 to 24.7 MB | same | 15.2 to 16.0 MB |
| JS heap standing / after flight | 45 / 112 MB | 40 / 111 MB | 31 to 38 / 85 MB |

Rendering cost barely moved: about 10 % more triangles in a city (fences at every LOD, walls, street trees,
lamps) and the same draw calls. Memory for chunk geometry rose by about half, because the merged meshes repeat
geometry per instance (61 4.1); this is the first thing `BatchedMesh` would fix. The one console error in every run is
the same missing static file as in 61, not a chunk.

Player (`bench/player.mjs`, `?player`, spawn at the test account's plot): spawned on the ground, walked 54 m out of
the plot (no fence colliders yet) and across a street, climbing 2.75 m over terrace steps of 0.25 to 0.55 m without
leaving the ground; jump rise 1.59 m as before; frame cpu 1.1 / 1.6 ms while walking.

## 8. Screenshots and judgement

All in `research/prototypes/terrain/screenshots/`, `real3-webgpu-nvidia-*.png` (WebGL2 copies
`real3-webgl2-nvidia-*` from the bench run look the same, but their focus-plot, city-street and forest views were taken before the bench camera stopped landing on hedges and treetops; the WebGPU ones were retaken). `real3-signs-live.png` is the end of the AppView walk.
Previews: `research/data/global-test/terrain-crop/v3/preview-4m.png` (whole crop) and `preview-belt-2m.png`.

- `main-street.png`: a tree-lined avenue with lamps, cobbles, plots on both sides. The best view of this round; it
  reads as a street in a town, not as paddocks.
- `square.png`: a paved square with fountain, benches, lamps and corner trees. Good. `pond.png`: a pond with bushes
  on the rim, a bench and a square behind it. Good. `park.png`: meadow, footpath, benches, trees. Plausible, plain.
- `city-street.png`, `focus-plot.png`, `real3-signs-live.png`: every plot faces a street with a gate and a sign; live
  handles show on the boards. Weak: hedges are long dark boxes that dominate at eye level, retaining walls read as
  grey ledges rather than walls, and dirt lanes have soft, blurry edges (per-vertex material weights, see 60).
- `city-above.png`, `overview.png`: the street hierarchy and the warp are visible: main streets, lanes and footpaths
  differ, rows bend slightly, empty blocks are squares, parks and ponds. Still a regular rhythm; the period of 8 blocks
  is visible from above.
- `city-edge.png`: the best answer to point 3: plots thin out into homesteads with orchards, then hedged fields,
  orchards on the hill and a pond; no hard edge. Good.
- `fields.png`: patchwork with dry stone walls and hedgerows, woods beyond. The field kinds are too subtle: crop and
  pasture differ only slightly in tint at this angle; plowed fields read better from above.
- `lone-farm.png`: a red barn with a shed and a tree in a pasture, a field wall behind. Reads as a farm; the roof
  geometry is crude.
- `forest.png`: unchanged from 61 (wild scatter beyond the farmland).
- Not built: houses on plots, fence and wall colliders, grass, shadows. These remain the biggest visual gaps; with
  houses (a plot feature in the registry) the city would stop reading as gardens only.

## 9. Determinism and seams

- Golden hash `c539475d` (was `8ac48977`) in Node 26.14 (vitest), Chromium 159 and Firefox 159 (vitest browser mode).
  The change is intentional: new lattice mapping, block masks, macro distance channel, terraces, lots, fields and
  the feature list (the golden now hashes all features of 9 chunks, 425 instances, not only scatter). Firefox 161
  (`golden.html`) and WebKit were not run.
- Forbidden-call lint: passes on all 17 worldgen source files. Rings of directions are literal constants, never
  `Math.cos/sin`.
- `check-seams.ts` on the real crop: 16,880 render-chunk pairs across data-chunk borders (both directions now, at 1 m
  and 4 m spacing), 0 with differing border heights. New second check: for 1,978 render chunks (every third in x and
  z), the 97,484 feature instances built from the chunk's own file are identical to those built from all chunk files
  merged, so no feature reads data outside the ring.

## 10. Files

Prototype (`research/prototypes/terrain/`):

- worldgen: `spec.ts` (constants), `lattice.ts` (street kinds, gap tables, warp), `lots.ts`, `fields.ts`,
  `surfaces.ts`, `kinds.ts` (feature registry), `rulegrid.ts`, `features.ts`, `scatter.ts`, `terrain.ts`, `grid.ts`,
  `macro.ts` (version 3).
- fixtures: `bake.ts` (new mapping, masks, world-space chunks, no handles), `real-crop.ts` (writes `v3`, no
  handles), `check-seams.ts` (heights both directions + feature locality), `find-spots.ts` (timing, counts,
  viewpoints), `preview.ts`.
- client: `chunks/assets.ts` (asset registry), `chunks/builder.ts`, `chunks/chunk.worker.ts`, `profiles.ts`,
  `signs.ts`; `props.ts` and `vegetation.ts` were folded into the registry.
- bench: `run.mjs` (new viewpoints, `appview=off`), `appview.mjs` (request counts), `shots.mjs` (ad hoc views),
  `popin.mjs` (frame captures during load).
- Data: `research/data/global-test/terrain-crop/v3/placement.json` (same crop as v2, without handles) and previews.

## Open questions

1. Is the 12 % anisotropy of the lattice acceptable, or should placement pre-scale z (section 1.2)?
2. Retaining walls: at 5 % street slope many plot edges get a wall. Is that the hill-town look the owner wants, or
   should terraces be coarser (quantize to 0.5 m, wall threshold 0.7 m) for a calmer city?
3. Lot weights (square 3, park 4, pond 2, allotments 1.5, green 2 per empty block inside a city) and the farmland band
   (about 110 to 550 m wide) are taste. They are table rows and can be tuned without a rebake.
4. Should the bare boards of hidden accounts (15 % here) be visually different from "not loaded yet", or stay
   identical (no information leaks about who opted out)? I kept them identical.
5. Plots have no houses yet; the lot and feature registries are where buildings would go (a "house" feature per plot
   with a CC0 asset set).

## Sources

- Y. Parish, P. Mueller, "Procedural Modeling of Cities", SIGGRAPH 2001: https://doi.org/10.1145/383259.383292 ;
  summary used: https://phiresky.github.io/procedural-cities/presentation.html
- P. Mueller, P. Wonka, S. Haegler, A. Ulmer, L. Van Gool, "Procedural Modeling of Buildings", ACM TOG 25(3), 2006:
  https://doi.org/10.1145/1141911.1141931 ; CityEngine CGA: https://doc.arcgis.com/en/cityengine/2021.1/tutorials/tutorial-6-basic-shape-grammar.htm
  and https://doc.arcgis.com/en/cityengine/2026.0/help/help-rules-attributes.htm
- G. Kelly, H. McCabe, "A Survey of Procedural Techniques for City Generation", ITB Journal 14, 2006; summary:
  https://citygen.pages.dev/2006/11/Procedural-City-Generation-Survey
- Watabou, Medieval Fantasy City Generator source: https://github.com/watabou/TownGeneratorOS ; devlog 0.7.0:
  https://watabou.itch.io/medieval-fantasy-city-generator/devlog/85275/070-districts
- Townscaper: https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making
- Minecraft Wiki, "Structure set": https://minecraft.wiki/w/Structure_set ; "Jigsaw Block":
  https://minecraft.wiki/w/Jigsaw_Block
- Luanti Lua API (mapchunk, decorations): https://github.com/luanti-org/luanti/blob/master/doc/lua_api.md
- Veloren `site2` (`Plot`, `PlotKind`): https://docs.veloren.net/veloren_world/site2/index.html ; devblog 220:
  https://veloren.net/devblog-220/
- Unreal Engine PCG, hierarchical and runtime generation:
  https://dev.epicgames.com/documentation/unreal-engine/hierarchical-generation and
  https://dev.epicgames.com/documentation/unreal-engine/runtime-hierarchical-generation
- E. Carrier, "Procedural World Generation of Far Cry 5", GDC 2018: https://gdcvault.com/play/1025557/Procedural-World-Generation-of-Far ;
  summary: https://80.lv/articles/houdini-procedural-world-generation-of-far-cry-5/
- Red Blob Games, "Making maps with noise functions": https://www.redblobgames.com/maps/terrain-from-noise/ ;
  mapgen4: https://www.redblobgames.com/maps/mapgen4/
- AppView `app.bsky.actor.getProfiles` (25 actors per call), as used by `packages/core/src/atproto.ts`.
- Not verified from the primary source: the Parish and Mueller and Mueller et al. papers (read via summaries),
  Watabou's ward class list (README only), Townscaper's grid construction details (article, not Stalberg's talk),
  Veloren plot kinds and Unreal PCG node names (search snippets), Kelly and McCabe's comparison criteria.
