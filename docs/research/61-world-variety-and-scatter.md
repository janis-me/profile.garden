# 61: World variety and scatter (trees, bushes, rocks)

Status: research and prototype, 2026-12-11. Code: `research/prototypes/terrain/`. Builds on 40 and 60 (later
sections there still hold unless this file says otherwise). Measured on the machine in 60 "Environment" (RTX 5070 Ti,
Chromium 159 headless, 1920 x 1080, capped at 30 Hz, so per-frame numbers are `cpu`, `render()` and GPU timestamp
time, not `dt`).

## TL;DR

- A large procedural world built from the real map makes sense, but not in the shape the owner pictured. The real
  placement (16 m plots, occupancy 0.7, even empty cells) is a near-continuous city carpet: 55 % of all 72 m blocks in
  the map's bounding box hold plots, and the empty ones inside the map are mostly narrow channels 1 to 4 blocks
  (72 to 290 m) wide between communities. Big open land exists only at the rim of the map. So variety has to come
  from three places: relief under the cities, green belts in the channels, and large landforms at the rim. Placement
  owns density; if the owner wants more open land, that is a placement decision (lower occupancy or a margin
  between cities), not a terrain one.
- Scatter follows the established pattern used by Minecraft, Luanti, Veloren, Valheim and Unreal PCG: candidate
  points on a jittered grid per layer, each kept by a deterministic hash against a density built from rules (biome,
  forest noise, slope, altitude, water, roads, plots). No simulation, no Poisson-disk pass. It is a pure function of
  (seed, macro raster, chunk file), so it streams per chunk with no seams and no neighbour reads.
- Rendering: keep the merged per-chunk prop mesh from 30 and 60. With trees it costs 121 to 125 draw calls and
  187k to 192k triangles standing (forest or city), GPU 0.13 ms, main-thread frame work 0.8 ms median (WebGPU) and
  1.2 to 1.3 ms (WebGL2). Scatter adds 0.4 ms per chunk in the worker. Colliders for trunks and boulders in the 3 x 3
  chunks around the player cost 0.3 to 0.6 ms per chunk to create.
- For v1: low-poly trees, bushes and rocks generated in code (as now). ez-tree is maintained but its leaf material
  patches GLSL with `onBeforeCompile`, which `WebGPURenderer` does not run. CC0 packs (Kenney Nature Kit, Quaternius)
  are the upgrade path once the rendering moves from merged meshes to instancing.
- Determinism holds: new golden hash `8ac48977`, identical in Node 26, Chromium 159 and Firefox 159. The golden value
  changed intentionally (scatter rules, city weight, block contract).

## 1. How shipped games place vegetation and props

### 1.1 The common pattern

Every engine and game I checked separates the same three steps:

1. Candidate points. Either a jittered grid (one point per cell at a hashed offset), a Poisson-disk or blue-noise
   set, or the cells of a coarse division with a count per division.
2. A density or chance per candidate from rules: biome, altitude band, slope (tilt), distance to water, roads and
   buildings, and a low-frequency "forest" noise so trees cluster into forests instead of an even spread.
3. Per-candidate variation from a hash: kind, scale, rotation, colour.

Sources, with what each one shows:

- Minecraft placed features are a chain of placement modifiers: `count`, `rarity_filter`, `in_square` (random 0 to 15
  offset on X and Z inside the chunk), `heightmap`, `surface_water_depth_filter`, `noise_based_count`,
  `noise_threshold_count`, `block_predicate_filter`, `environment_scan`, `biome`. That is candidates (count +
  in_square), then rule filters, as data.
- Luanti (Minetest) `core.register_decoration`: `place_on` (surface node), `sidelen` ("size of the square (X / Z)
  divisions of the mapchunk being generated"), `fill_ratio` ("decorations per surface node", used when there is no
  noise) or `noise_params` (density from noise), `biomes`, `y_min`/`y_max` (altitude band), `spawn_by` and
  `num_spawn_by` (only next to certain nodes). Same pattern, density per division from noise.
- Veloren (open source, Rust): tree candidates come from `StructureGen2d::new(seed, 24, 10)`, a 24-block grid with a
  hashed offset of up to 10 blocks (`world/src/util/structure.rs`, `world/src/sim/mod.rs`). `world/src/layer/tree.rs`
  then rejects a candidate below water level, within 8 blocks of water, within 12 of a path, or when a hash byte
  exceeds the column's `tree_density`. This is exactly a jittered grid plus rules plus a hash test.
- Valheim: per-vegetation entries with `Biome`, `Min`/`Max` (count per 64 m zone; values below 1 act as a chance),
  `MinAltitude`/`MaxAltitude`, `MinTilt`/`MaxTilt` (slope), `InForest` with `ForestThresholdMin`/`Max` (a global
  forest-factor noise decides where forests are), `GroupSizeMin`/`Max` and `GroupRadius` (clusters), terrain-delta
  limits (`MinTerrainDelta`, `MaxTerrainDelta`, `TerrainDeltaRadius`: roughness, which is how rocks end up on rough
  or steep ground), `BlockCheck`, `ScaleMin`/`ScaleMax`, ocean depth limits. Names from the Jotunn modding API's
  `VegetationConfig`, which mirrors the game's `ZoneVegetation`. So the "rocks on steep terrain" intuition is right,
  and it is expressed as a tilt or terrain-delta band, not as a special rock system.
- Horizon Zero Dawn (GDC 2017, Jaap van Muijden): artists author placement rules as graphs of density maps; the GPU
  evaluates them around the player at run time. Guerrilla's summary: rules in a graph editor, GPU algorithms build a
  dense world on the fly; the deck cites 500+ asset types and about 250 us GPU load. Same idea, executed on the GPU
  because they have budget and a closed platform. We cannot do gameplay placement on the GPU (determinism and
  colliders, see 40), but the visual-only grass layer later can.
- Far Cry 5 (GDC 2018, Etienne Carrier): Houdini-based world tools that generate freshwater networks, cliff rocks
  and vegetation from rules. Bake-time, not run time; relevant mainly as evidence that rule-based placement scales to
  a shipped open world.
- Ghost of Tsushima (GDC 2021, Eric Wohllaib, "Procedural Grass"): grass blades generated on the GPU per tile from
  artist-painted density. Reference for a later grass layer; nothing for trees.
- Unreal: the Procedural Foliage Spawner simulates species with seeds, collision radius and shade radius over
  generations (an ecosystem simulation, bake-time). The newer PCG framework is the rule pipeline: surface sampler
  (candidates), attribute and density filters, `Distance to Density`, `Self Pruning` (removes overlaps), difference
  nodes for exclusion zones. Epic moved from simulation to rules.
- Godot: ProtonScatter (MIT, release 4.0) stacks modifiers (grid, random, along an edge, projection, exclusion
  shapes) in the editor. Terrain3D's instancer stores painted foliage in MultiMesh cells. Both are editor tools for
  hand-made levels; the idea transfers, the code does not.
- Red Blob Games, "Making maps with noise functions": for object placement use blue noise; the author recommends a
  Poisson disc or a jittered grid instead of high-frequency simplex noise. Bridson (2007) is the standard fast
  Poisson-disk algorithm. Sebastian Lague's "Procedural Object Placement (E01: Poisson disc sampling)" is the usual
  tutorial.

### 1.2 Why jittered grid and not Poisson disk here

Poisson disk gives slightly better spacing but is sequential: a point depends on points placed before it, which
breaks chunk locality (a chunk would need its neighbours' points). A jittered grid with the jitter limited to the
inner 80 % of each cell guarantees a minimum spacing of 0.2 cells, needs only `hash(seed, cell)`, and every chunk
gets exactly the same answer for a cell. Veloren and Minecraft both use grid-based candidates for this reason. A
precomputed tileable Poisson pattern (one tile repeated, offset by a hash per tile) is the alternative if the grid
look ever shows; it is also local.

### 1.3 Clustering, exclusion and layering

- Forests: one low-frequency noise (Valheim's forest factor) with a threshold per biome. The biome decides how much
  land is forest; inside a forest density is high in every biome. Scaling density by the biome instead (what the
  previous prototype did) gives an even savanna everywhere, which is what looked empty.
- Groups: Valheim's group size and radius. Not needed for trees once the forest noise exists; useful later for rock
  clusters and flowers.
- Exclusion zones: roads, streets, plots and water are masks multiplied into the density. Overlap between layers
  (a rock inside a trunk) is avoided by testing small things against the tree layer's candidate points, accepted or
  not. That needs no second density evaluation and stays local. Unreal's Self Pruning and Valheim's BlockCheck solve
  the same problem with physics queries, which we do not have in the worker.

## 2. Terrain variety at 30 to 45 km without simulation

What is cheap, deterministic and established:

- Macro shaping from the layout (40 section 3): the bake knows where cities are, so it bakes base elevation, hilliness
  and a mountain mask on a 72 m raster. Red Blob's distance shaping (elevation as a function of distance to the
  coast) becomes "landform size as a function of distance to the nearest city": channels get hills and ponds, the rim
  gets ranges.
- Ridged multifractal noise for ranges, domain warping (Inigo Quilez, `f(p + h(p))`) for organic shapes, terraces by
  rounding (Red Blob) for plateaus and cliffs. All three are in the prototype and use only the allowed operations.
- Minecraft 1.18's split into continentalness (base altitude), erosion (flatness) and peaks-and-valleys (ridges,
  `1 - |3|w| - 2|`) is the same composition as above with three noise fields; for us the baked macro raster replaces
  continentalness.
- Lakes: lowland basins below a global water plane. Rivers without simulation: the usual trick is a valley along the
  zero set of a noise (`abs(noise)` carved down), or, better for us, baked polylines exactly like roads (the bake can
  run any slow algorithm on the coarse raster, see 40). Not built.
- Erosion look: runevision's "Fast and Gorgeous Erosion Filter" (2026, MPL-2.0) evaluates per point and is the best
  v2 candidate; it uses sine, so the CPU port needs a deterministic sine.

Landmarks: in this world the landmarks are the cities themselves (labels, density, relief). Distinct terrain
landmarks fit only at the rim and in the few wide gaps.

## 3. What the real map allows

Measured on the full placement (`research/data/global-test/plots.i32`, 2,428,291 plots):

| | blocks (72 m) |
| --- | --- |
| In the bounding box | 456,244 |
| With at least one plot | 249,510 (55 %) |
| Empty, 1 block from a plot block | 30,256 |
| 2 blocks | 19,157 |
| 3 blocks | 13,029 |
| 4 to 9 blocks | 32,116 |
| 10 to 29 blocks | 31,131 |
| 30 or more (outside the round map) | 81,045 |

Plots per occupied block peak at 10 to 12 of 16 cells. About 12,000 blocks hold only 1 or 2 plots: stray accounts
scattered through the channels. Around the test account (row 2001444, near the map centre) the best 6 km window has
24 % of its blocks at least one block from a dense block (3+ plots), 10 % at least two, 2 % at least three.

Consequences for worldgen:

1. The 72 m macro raster is too coarse for the city edge. The previous city weight (`1 - smoothstep(36, 180, d)` on
   the raster) filled every channel narrower than about 360 m with city ground and tilted edge pads by blending in
   up to 6 % natural terrain. Now the weight comes from the exact distance to the nearest occupied pad in the 3 x 3
   blocks around the sample (inside the locality radius): 1 on pads and streets, 0 at 56 m.
2. Stray plots must not make a city. The block row now carries the plot count instead of a flag. Blocks with 3+
   plots are dense: they form streets and the macro city distance. Sparser blocks are homesteads: a flat pad with
   fenced plot(s), trees in the free cells, no streets.
3. Streets show only where a dense block borders that street segment, so a 2-block belt does not get a street grid.

## 4. Mapping onto our architecture

- Scatter runs in the chunk worker after the terrain grid: `scatter(ctx, x0, z0, size, isPlot)` in
  `worldgen/src/scatter.ts`. It samples the full height function on a 4 m rule grid with a halo (slope from central
  differences), independent of the render LOD, so all LODs agree on where things are. A candidate belongs to the
  chunk containing its point. Inputs: seed, macro raster, chunk file (blocks, roads, plot cells). Output: a
  `Float32Array` of (kind, x, y, z, scale, rotation).
- Only the deterministic subset is used (`hash32`, FastNoise Lite, `+ - * / sqrt floor`). It is covered by the
  golden hash. Shapes, colours and rotations of the meshes are visual and may use any math (`vegetation.ts`).
- Gameplay: only trunks (cylinders) and boulders (balls) get colliders, built from the same instance list for LOD0
  chunks and attached to the chunk's fixed heightfield body. Bushes and small rocks stay visual.
- Rules (current values): trees on a 7 m grid, bushes 4 m, rocks 9 m, boulders 23 m. Trees need slope normal-Y above
  0.8, fade above 170 m altitude (tree line), avoid road shoulders, and stay off plots and fence lines (2 m). Conifer
  share rises with the biome and with altitude above 90 m. Rocks scale with the biome's rock value plus steepness;
  boulders mostly on steep ground, never in cities. Gardens (free cells of occupied blocks) get 30 % tree and 20 %
  bush chance. Plot decoration (a bush or small tree in 40 % of plots) stands in for per-plot customisation.

### 4.1 Rendering options on three r187 `WebGPURenderer`

| Option | Draw calls | Memory | Culling | Fit |
| --- | --- | --- | --- | --- |
| Merged per-chunk mesh (current) | 1 per chunk, shared with fences | high: geometry repeated per instance and per LOD (non-indexed, 28 B per vertex) | per chunk | v1: simplest, measured below |
| `InstancedMesh` per kind per chunk | kinds x chunks (5 x 193) | low | per mesh only | bad: too many objects for WebGPURenderer (issue #30560, see 30) |
| One global `InstancedMesh` per kind and LOD, chunk ranges managed by the chunk manager | about 15 | low | none per instance | good v2 if memory matters; needs slot management |
| `BatchedMesh` per prop set | 1 object; WebGPU backend issues one `drawIndexed` per run of the same geometry (`WebGPUBackend.js`, `_mergedDraw*`) | low | per instance (`perObjectFrustumCulled`), sorting | good v2 candidate; add and delete instances per chunk |
| `@three.ez/instanced-mesh` | few | low | BVH per instance, LOD | rejected in 30 (pins r186, patches the renderer) |
| Impostors (octahedral billboards) for far trees | | | | not needed at 520 m with fog; revisit for a longer view distance |

The merged mesh needs no new code path and keeps render objects in the low hundreds. Its cost is memory: 15.2 to
16.0 MB of chunk geometry for 193 chunks, about the same as before trees (15 MB in the 60 run, because the far ring
already drops small props). Switch to `BatchedMesh` when real assets (GLB, more triangles per tree) arrive, since
then repeating geometry per chunk becomes expensive.

LOD: LOD0 and LOD1 chunks get full trees (about 50 triangles each), LOD1 drops small rocks, LOD2 draws trees as one
cone or one crown blob and drops bushes and small rocks. Fog from 320 to 540 m hides the far edge.

### 4.2 Assets

- ez-tree (`@dgreenheck/ez-tree` 1.1.0, MIT, about 1.8k stars, last push 2026-07-16): a good parametric tree generator
  with LODs, but `src/lib/tree.js` builds `MeshStandardMaterial` and patches the leaf shader with `onBeforeCompile`
  (wind). Node materials in `WebGPURenderer` ignore `onBeforeCompile`, so the material would need rewriting in TSL. Its
  geometry (bark tubes, leaf cards with alpha textures) is also not the flat low-poly look. Could be used offline to
  export GLBs.
- Kenney Nature Kit (CC0, 330 assets) and Quaternius Ultimate Nature Pack (CC0, 150 models): low-poly, licence-free,
  the natural next step. They fit `BatchedMesh` (one geometry per model) better than merged meshes.
- Code-generated shapes (current): icosahedron crowns with hashed vertex jitter, stacked cones for conifers, squashed
  icosahedra for rocks, all vertex coloured and flat shaded. Zero bytes of assets, about 50 triangles per tree.

## 5. Prototype changes (this round)

Reviewed the half-finished changes from the previous agent. Kept: `scatter.ts` (sound design: jittered grid, hash
test, rules, chunk ownership by point), `vegetation.ts`, the colliders in `chunk.worker.ts` and `Player.tsx` (keyboard
bridge unchanged), macro channel `mtn`, terraces, lakes, per-city ground levels, `real-crop.ts`. Fixed or replaced:

- Crop: the old crop was centred on the test account, in the densest part of the map: a solid 6 km city with all
  variety in the artificial 1.5 km margin. New crop `research/data/global-test/terrain-crop/v2/placement.json`:
  21 x 21 data chunks (6.05 km), shifted (-6, +5) chunks, chosen to maximise land 2+ blocks from dense blocks while
  keeping the test account 5 chunks inside. 53,994 plots, 85 cities (L1 groups), 29,800 known handles.
- City weight from exact pad distance (section 3, item 1).
- Plot counts in block rows, dense vs homestead blocks, streets only next to dense blocks (items 2 and 3).
- Landform size by available room: mountains scale with `smoothstep(150, 900, d)` instead of `smoothstep(30, 250, d)`,
  so 300 m channels no longer get 170 m peaks. Road corridors (chamfer distance to the road lines on the macro raster)
  suppress mountains, basins and the broad rise, so roads are not cut through ranges or built as dams. Road lines are
  now computed before the macro raster.
- Forests: biome sets forest coverage through the threshold, density inside forests is high everywhere.
- Bushes, rocks and boulders keep out of tree candidate points (1.4 m, boulders 2 m).
- Debug tool `fixtures/src/find-spots.ts` (scatter counts per chunk, densest forest and boulder chunks) and new
  bench viewpoints.

Not changed and still weak: the dark stone-wall and hedge plot borders, blurry dirt patches, macro bilinear facets
visible in hillshade at the rim, no grass.

## 6. Measurements

Bake (Node 26): 626 ms for 53,994 plots, 7,854 block rows, 629 road segments, 575 chunk files (3.5 MB raw JSON),
macro raster 85 KB. Scatter over every fourth render chunk of the whole world (4,356 chunks): 1.96 ms per chunk in
Node, 23,052 conifers, 23,646 broadleaf trees, 33,856 bushes, 27,374 rocks, 2,701 boulders.

Worker build per 72 m render chunk (Chromium, WebGPU, during a 30 s flight at 30 m/s; median / p95):

| LOD | total | terrain | scatter | props + vegetation mesh |
| --- | --- | --- | --- | --- |
| 0 (1 m) | 5.8 / 9.2 ms | 4.9 / 7.9 | 0.4 / 0.7 | 0.4 / 0.7 |
| 1 (2 m) | 2.3 / 3.6 | 1.4 / 2.3 | 0.4 / 0.8 | 0.5 / 0.8 |
| 2 (4 m) | 1.1 / 3.3 | 0.5 / 0.9 | 0.5 / 0.7 | 0.1 / 0.2 |

During the initial load (4 workers contending, first fetch of each data chunk) LOD0 totals are 21 to 24 ms median
with terrain 8 to 9 ms.

Main thread and GPU (RTX 5070 Ti):

| | WebGPU | WebGL2 (ANGLE Vulkan) |
| --- | --- | --- |
| Standing in city: draw calls / triangles | 125 / 191.7k | same |
| of which vegetation | 1,935 instances / 39.9k triangles | same |
| Standing: frame cpu median / p95 | 0.8 / 1.2 ms | 1.2 / 1.6 ms |
| Standing: GPU median | 0.13 ms | 0.13 ms |
| Standing in densest forest: draw calls / triangles | 121 / 187.6k (vegetation 3,546 / 109.3k) | same |
| Forest: frame cpu median / p95 | 0.8 / 1.1 ms | 1.3 / 1.5 ms |
| Flight 30 m/s: frame cpu median / p95 / max | 0.9 / 2.0 / 4.0 ms | 1.4 / 5.0 / 7.3 ms |
| Flight: GPU median / p95 / max | 0.17 / 0.18 / 0.21 ms | 0.17 / 0.36 / 1.62 ms |
| Flight: draw calls / triangles median (max) | 110 / 162k (124 / 199k) | same |
| Flight: integration per chunk median / p95 / max | 0.2 / 0.8 / 1.4 ms | 0.2 / 0.8 / 1.4 ms |
| Chunk geometry, all ~193 chunks | 15.2 to 16.0 MB | same |
| JS heap standing / after flight | 31 to 38 / 85 MB | 35 to 43 / 86 MB |

Compared with 60 (no vegetation): 106 to 125 draw calls and 161k to 192k triangles standing; frame work and GPU time
did not change measurably. The one console error in every run is a 404 for a missing static file, not a chunk.

Player (ecctrl, WebGPU) in the forest: 542 to 599 trunk and boulder colliders in the 3 x 3 chunks, creation 0.3 to
0.6 ms median and 1.5 ms max per chunk (heightfield included), frame cpu 0.8 / 1.4 ms while walking. A walk aimed
0.43 m beside a trunk was deflected sideways by 0.39 m exactly at the trunk and continued, so trunk colliders work.
Jump and ground following are unchanged (rise 1.58 m).

Determinism: golden hash `8ac48977` (was `0a964021`) in Node 26.14, Chromium 159 and Firefox 159 (vitest browser
mode). The change is intentional: the golden fixture now has plot counts in its block rows and the scatter and city
weight rules changed. Firefox 161 (system, `golden.html`) and WebKit were not re-run. Seams: 0 mismatches (below).

## 7. Screenshots and judgement

All in `research/prototypes/terrain/screenshots/`, `real-webgpu-nvidia-*.png` (WebGL2 copies `real-webgl2-nvidia-*`
look the same). The margin outside the 6 km crop (rim landforms, mountains, big lakes) is synthetic: in the real
world such land exists only at the edge of the map.

- `green-belt.png`: eye level in a real channel between two cities: a mixed forest on rolling ground. Good; this is
  the first view that does not read as paddocks.
- `belt-above.png`: 70 m above the same belt: natural ground without a street grid, cities with streets on both
  sides, gardens with trees. The belt centre is a meadow with blotchy dirt patches, which still looks bare.
- `forest.png`: densest forest in the crop, broadleaf and conifers mixed, bushes under them. Reads as a forest.
- `lake-shore.png` (margin): a basin lake with forested slopes. Good.
- `mountains.png` (margin): rim ranges with tree line and conifers. Acceptable; the stone texture on slopes looks
  like cobbles.
- `rocks.png` (margin): weak. Boulders are lone icosahedra on a cliff face; there are no outcrops or rock clusters.
  Rock clusters (Valheim group size and radius) and a few larger rock meshes are the next step.
- `focus-plot.png`, `city-ground.png`, `city-above.png`: the city is still a grid of fenced lawns. Gardens with
  trees and the 2.4 m block steps help, but city variety needs plot customisation, not terrain.
- `overview.png`: 220 m up, fog dominated as before.
- Player: `player-forest-*.png`, `player-treehit-*.png`.
- `real-*-corridor.png` are stale, from the previous agent's run on the old crop.

## 8. Recommendation for v1

1. Keep the rule-based jittered-grid scatter in `worldgen` as built: layers with their own cell size, hash test
   against a rule density, forest noise threshold per biome, keep-out against tree candidates. Record the rule table
   (cell sizes, thresholds) with `worldgenVersion`. It is the pattern of Minecraft, Luanti, Veloren and Valheim, and it
   costs 0.4 ms per chunk.
2. Keep merged per-chunk prop meshes for v1 with code-generated low-poly trees, bushes and rocks. Plan `BatchedMesh`
   for when CC0 GLB assets arrive.
3. Colliders only for trunks and boulders in the 3 x 3 player chunks (measured cheap). Bushes and small rocks stay
   walk-through.
4. Make the contract changes permanent: the block row carries a plot count, worldgen derives dense blocks and the
   city weight from it, streets only next to dense blocks. The macro raster keeps only coarse channels (base,
   hilliness, mountain mask, coarse city distance).
5. Bake landforms by available room (distance to dense blocks) and keep road corridors clear. Add baked river
   polylines later with the same machinery as roads.
6. Next look work, in order: rock clusters and outcrops, grass near the player (TSL, see 30), plot customisation,
   then assets.

## Seams

`fixtures/src/check-seams.ts` on the real-crop snapshot: 8,448 render-chunk pairs across data-chunk borders, each side
built only from its own chunk file, 0 pairs with differing border heights. The new 3 x 3 block city weight stays
inside the locality radius.

## Open questions

1. Does the owner want more open land? With occupancy 0.7 and even placement the world is 55 % city blocks and the
   open land is mostly 1 to 4 block channels. A placement margin between L1 cities, or a lower occupancy, would give
   real countryside, at the cost of a larger world.
2. Should homesteads (blocks with 1 to 2 plots in open land) stay as fenced pads, or get a different look (a cabin
   plot, no fence)?
3. Is the rim (outer 1 to 3 km of the round map) where big landmarks should go: mountains, a coast, later sea?
4. Firefox 161 and Safari golden hashes were not re-run in this round.

## Sources

- Minecraft Wiki, "Placed feature": https://minecraft.wiki/w/Placed_feature ; "Terrain" (continentalness, erosion,
  peaks and valleys): https://minecraft.wiki/w/Terrain
- Luanti Lua API, decoration definition: https://api.luanti.org/definition-tables/ and
  https://github.com/luanti-org/luanti/blob/master/doc/lua_api.md
- Veloren source: https://gitlab.com/veloren/veloren/-/blob/master/world/src/layer/tree.rs ,
  https://gitlab.com/veloren/veloren/-/blob/master/world/src/util/structure.rs ,
  https://gitlab.com/veloren/veloren/-/blob/master/world/src/sim/mod.rs
- Jotunn `VegetationConfig` (Valheim modding API): https://valheim-modding.github.io/Jotunn/api/Jotunn.Configs.VegetationConfig.html ;
  zones: https://valheim-modding.github.io/Jotunn/tutorials/zones.html
- Guerrilla, "GPU-Based Procedural Placement in Horizon Zero Dawn": https://www.guerrilla-games.com/read/gpu-based-procedural-placement-in-horizon-zero-dawn ;
  GDC Vault: https://www.gdcvault.com/play/1024120/GPU-Based-Run-Time-Procedural
- Etienne Carrier, "Procedural World Generation of Far Cry 5", GDC 2018: https://www.gdcvault.com/play/1025557/Procedural-World-Generation-of-Far ;
  SideFX: https://www.sidefx.com/learn/talks/procedural-world-generation-far-cry-5/
- Eric Wohllaib, "Procedural Grass in Ghost of Tsushima", GDC 2021: https://gdcvault.com/play/1027214/
- Unreal PCG node reference: https://dev.epicgames.com/documentation/en-us/unreal-engine/procedural-content-generation-framework-node-reference-in-unreal-engine ;
  Procedural Foliage Tool: https://dev.epicgames.com/documentation/unreal-engine/procedural-foliage-tool-in-unreal-engine
- ProtonScatter: https://github.com/HungryProton/scatter ; Terrain3D: https://github.com/TokisanGames/Terrain3D and
  https://terrain3d.readthedocs.io/
- Red Blob Games, "Making maps with noise functions": https://www.redblobgames.com/maps/terrain-from-noise/
- R. Bridson, "Fast Poisson Disk Sampling in Arbitrary Dimensions", SIGGRAPH 2007 sketches:
  https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph07-poissondisk.pdf
- Inigo Quilez, domain warping: https://iquilezles.org/articles/warp/
- runevision blog (erosion filter, March 2026): https://blog.runevision.com/2026/03/
- ez-tree: https://github.com/dgreenheck/ez-tree (`package.json`, `src/lib/tree.js`)
- Kenney Nature Kit: https://kenney.nl/assets/nature-kit ; Quaternius Ultimate Nature Pack:
  https://quaternius.com/packs/ultimatenature.html
- three.js r187 source in `node_modules/three`: `src/renderers/webgpu/WebGPUBackend.js` (BatchedMesh draw loop),
  `src/objects/BatchedMesh.js` (`perObjectFrustumCulled`); BatchedMesh docs: https://threejs.org/docs/pages/BatchedMesh.html
- Not verified from the primary source: Horizon's exact rule inputs (deck too large to fetch), Valheim's internal
  forest-factor function, Sebastian Lague's YouTube URL (found only via a mirror).
