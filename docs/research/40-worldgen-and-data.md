# 40: World generation, biomes, procedural textures and baked data

Status: research, 2026-12-09. Builds on `00-brief.md`. Audience: the agent that builds `packages/worldgen`, the bake and the client loaders.

## TL;DR

1. Gameplay-relevant world math (heights, flattening, roads, collision, biome weights) runs in float64 JavaScript and uses only `+ - * /`, `Math.sqrt`, `Math.floor/ceil/round/trunc/abs/min/max/sign`, `Math.fround`, `Math.imul` and integer bit operations. No `Math.sin/cos/tan/exp/log/pow/atan2/hypot/cbrt`. Tested: V8 and SpiderMonkey disagree on `sin`, `cos`, `hypot` and even `Math.pow(x, 3)`, but agree bit for bit on the allowed set and on three noise libraries.
2. Noise: vendor FastNoise Lite (MIT, single TypeScript file, upstream `Auburn/FastNoiseLite/JavaScript/src/FastNoiseLite.ts`). It uses only the allowed operations, has OpenSimplex2, cellular, FBm, ridged and domain warp, and produced identical hashes in Node 26 and Firefox 161. Hashing (plot jitter, vegetation) uses a small inline `Math.imul` hash, not a PRNG stream.
3. WASM is not worth it for v1. Its floats are deterministic except NaN bits and relaxed SIMD, but the allowed JS subset already gives the same guarantee without a toolchain.
4. Terrain is a 2.5D heightfield: `h = macro(x,z) + detail(seed, warp(x,z)) * amp(macro)`, then local overrides from a block-lattice "city ground" and baked road polylines. The coarse macro field (land/sea, base elevation, city weight) is baked from the layout as a small raster. Everything else is computed at runtime from the seed plus the chunk file.
5. Seamless chunks come from one invariant: `h(x,z)` reads only features within radius R of `(x,z)`, and every chunk file contains all features within R of its bounds. Then any two chunks compute the same height at a shared border vertex.
6. Biomes: Minecraft-style multi-noise lookup in a small climate space (temperature, moisture, plus elevation), blended by a kernel on climate-space distance. Community labels later become extra climate dimensions sampled from a baked, blurred raster. No spatial Voronoi biomes.
7. Textures: CPU vertex attributes carry material weights (grass, dirt, stone, sand, path), a TSL fragment shader splats a small `DataArrayTexture` of tileable textures generated at load in a worker, sampled in world space. Stone on steep slopes uses triplanar sampling. Flat shading plus low-res, nearest-filtered textures gives the stylized look.
8. Data: R2 bucket behind a Cloudflare custom domain, one immutable folder per snapshot, one JSON file per non-empty chunk, a small binary macro raster, XYZ WebP minimap tiles, a sorted-range sharded search index and a DID-prefix sharded DID index. JSON is only about 14 percent larger than a hand-packed binary column layout after compression, because random DIDs dominate the bytes. Use JSON.
9. Chunks: fixed grid, chunk size a multiple of the city block pitch (example 288 m), empty chunks omitted, a bitmap of non-empty chunks in the manifest. No quadtree.

## 1. Cross-device determinism in JavaScript

### 1.1 What the spec guarantees

- Number arithmetic (`+ - * / %`) is IEEE 754-2019 binary64 with round-to-nearest-ties-to-even. Every conforming engine must give the same bits. JITs may not fuse `a*b+c` into an FMA or use extended precision, because the spec defines each operation's rounding.
- `Math.sqrt` is exactly specified: "Return F(the square root of R(n))" (the spec's F and R mark conversion between Number values and exact mathematical values), meaning the correctly rounded result. Deterministic.
- `Math.floor/ceil/round/trunc/abs/min/max/sign`, `Math.fround`, `Math.imul`, `Math.clz32`, bitwise operators, and Float32Array/Float64Array storage are exact by definition (storing to Float32Array is the same rounding as `Math.fround`).
- `Math.sin, cos, tan, asin, acos, atan, atan2, sinh, cosh, tanh, asinh, acosh, atanh, exp, expm1, log, log1p, log2, log10, cbrt, hypot` return "an implementation-approximated Number value". `Number::exponentiate` (used by `**` and `Math.pow`) is also "an implementation-approximated value". These are not portable.
- Other traps: `Math.random`, `Date`, iteration over `Set`/`Map` is insertion order (fine), `Array.prototype.sort` is stable since ES2019 but the comparator must be a total order, `Intl`/`localeCompare` differ by locale and ICU version (never use them for ordering baked data; compare code units).

### 1.2 Measured (this research)

Test harness: 200,000 pseudo-random inputs (x in [-1000, 1000], y in [-10, 10]), FNV-1a hash over the result bits. Code in the job tmp dir (`pkgs/det/det.mjs`). Engines: Node v26.14.0 (V8, x86_64) and Firefox 161.0 headless (SpiderMonkey, x86_64, same machine).

| Operation | V8 vs SpiderMonkey |
|---|---|
| `((x*y + x/(y+0.5)) - y) * 1.000001` | identical |
| `Math.sqrt` | identical |
| `Math.fround` chain | identical |
| `Math.floor` + `Math.imul` | identical |
| `Math.sin`, `Math.cos` | differ |
| `Math.pow(x, 3)` | differ (SpiderMonkey returns exactly `x*x*x` for all 200k inputs, V8 differs from `x*x*x` on 51,002 of 200k) |
| `Math.hypot` | differ (neither equals `Math.sqrt(x*x+y*y)` everywhere: V8 85,056 mismatches, SpiderMonkey 25,859) |
| `Math.pow(x, 2)` vs `x*x` | equal in both engines |
| `tan, exp, log, pow(x, frac), atan, atan2, cbrt, tanh, asin` | identical on this machine (no guarantee) |
| `fract(sin(dot(p, k)) * 43758.5453)` hash (the common shader trick) | differ |
| simplex-noise 4.0.3, 2D | identical |
| open-simplex-noise 3.0.0, 2D | identical |
| fastnoise-lite 1.1.1, OpenSimplex2 FBm 6 octaves + progressive domain warp | identical |
| fastnoise-lite 1.1.1, cellular | identical |

V8 vs glibc 2.44 libm (via Python 3.12 `math`, same inputs): `sin` differs on 3.3 percent of inputs, `cos` 3.3, `exp` 9.7, `atan2` 12.7, `log` 1.9, `tan` 3.7, `cbrt` 41 percent (up to 3 ulp). `pow` with a fractional exponent matched. This is a good proxy for JavaScriptCore, which (to my knowledge, not verified here) calls the platform libm on Apple devices, so Safari likely differs from both V8 and SpiderMonkey on transcendental functions. JavaScriptCore was not tested: no WebKit build was available on this machine. Unverified.

A 1-ulp difference is enough to break determinism once it passes through `floor`, a threshold or a hash.

### 1.3 What deterministic-lockstep developers do

The common practice (Gaffer on Games, and lockstep RTS and physics engines generally) is: same binary, same instruction set, no transcendental library calls, or fixed point. In JS the "same binary" problem disappears for basic arithmetic because the language pins the rounding, so the only remaining risk is the implementation-approximated `Math` functions. Rapier's docs state the same rule for its JS/WASM build: "The WASM/Typescript/JavaScript version of Rapier is fully cross-platform deterministic", but warn that "transcendental functions like `Math.sin, Math.cos` are not cross-platform determinism" and must not be used for initial values. For v1 we do not need physics determinism (no multiplayer), only an identical heightfield fed to it, which the rules below give.

### 1.4 WASM

The WebAssembly numerics spec says float results are deterministic except NaN sign and payload ("Some operators are non-deterministic, because they can return one of several possible results (such as different NaN values)"), and relaxed SIMD instructions are explicitly implementation-dependent. WASM has no `sin` instruction, so a WASM module ships its own libm (for example Rust `libm`), which then gives the same `sin` everywhere. That is the only real gain over JS. It costs a second toolchain and a JS/WASM boundary for every chunk. Not worth it for v1. Revisit only if we need many transcendental functions in gameplay code.

### 1.5 Rules for `packages/worldgen`

1. Allowed in any code that affects heights, flattening, roads, collision, plot placement or biome weights: `+ - * /`, `%` (prefer floor-based mod), `Math.sqrt`, `Math.floor/ceil/round/trunc/abs/min/max/sign/fround/imul/clz32`, bit operations, comparisons.
2. Forbidden there: `Math.sin/cos/tan/asin/acos/atan/atan2/sinh/cosh/tanh/exp/expm1/log*/cbrt/hypot/pow` and `**`. Write `x*x*x`, not `x ** 3`. Enforce with a lint rule (Biome `noRestrictedGlobals` does not cover member access; use a small custom grep test in CI: `rg 'Math\.(sin|cos|tan|a?tan2?|exp|log|pow|cbrt|hypot|sinh|cosh|tanh)|\*\*' packages/worldgen/src` must return nothing).
3. If a trig function is needed (rotated features, the runevision erosion filter uses sine stripes), use our own polynomial (for example a minimax sine on a range-reduced argument) written in plain arithmetic. It is deterministic by rule 1. Prefer avoiding angles: use vectors and normalized directions.
4. Compute in float64, round once at the output (`Float32Array` store). Collision and rendering read the same Float32Array.
5. Randomness is a pure hash of `(seed, integer coords, salt)` using `Math.imul`. Never a shared stream whose result depends on call order. Streams (`pure-rand`) are allowed only inside the bake, where the output is stored.
6. Never recompute in the client something the bake computed in Python. Floats from Python (layout positions) are baked as data and quantized to integers (plot lattice coordinates).
7. Visual-only code (shaders, grass sway, vegetation rotation, texture generation) may use anything.
8. Golden tests: a fixed list of probe points with expected Float32 bit patterns, run in Node and, in CI, in Playwright Chromium, Firefox and WebKit. A changed golden means a new `worldgenVersion` and a new bake.

## 2. Noise and PRNG libraries

Checked by grepping the installed sources for `Math.*` calls.

| Package | Version, last publish | Math calls used | Features | Verdict |
|---|---|---|---|---|
| `fastnoise-lite` | 1.1.1, 2024-03 (upstream repo active, TypeScript source added 2026-02, not yet on npm) | `abs, floor, imul, max, min, round, sqrt, trunc` | OpenSimplex2, OpenSimplex2S, Cellular (distance/value returns), Perlin, ValueCubic, Value; FBm, Ridged, PingPong; domain warp (single, progressive, independent) | Recommended. Vendor the upstream TS file |
| `simplex-noise` | 4.0.3, 2024-07 | `sqrt`, `floor` | 2D/3D/4D simplex, takes a `random` function for the permutation | Good, but no fractal, warp or cellular |
| `open-simplex-noise` | 3.0.0, 2026-08 | `sqrt` | 2D/3D/4D OpenSimplex (original) | Fine, no extras |
| `alea` | 1.0.1, 2022-06 | `floor` (and `Math.random` only for unseeded use) | seeded PRNG | Unmaintained but tiny |
| `seedrandom` | 3.0.5, 2022-06 | `floor`, `max` (and `Math.random` for autoseed) | several PRNGs | Unmaintained, patches `Math` in old modes; avoid |
| `pure-rand` | 8.4.2, 2026-07 | `imul` | xoroshiro128plus, xorshift128plus, mersenne, congruential32; `uniformInt(rng, from, to)` via subpath imports, generators mutate in v8 | Use in the bake for streams |

Notes:
- FastNoise Lite 1.1.1 release notes say the JS port switched hashing to integer multiply to match the other language ports, so output differs from 1.0.x. This is why we pin and vendor.
- FastNoise Lite's `DomainWrap` (sic, spelled that way in the JS API) mutates the passed `{x, y}` object in place and returns nothing.
- Performance (Node 26, x86_64): FastNoise Lite OpenSimplex2 FBm with 6 octaves: about 9.6 ms per 257 x 257 grid (6.9 M samples/s). Hand-rolled 6-octave FBm over simplex-noise: 9.0 ms. A full chunk height pass is roughly 10 to 20 ms in a worker. Fine.
- npm `fastnoise-lite` has no type definitions. Vendoring the upstream `FastNoiseLite.ts` (MIT) into `packages/worldgen/src/vendor/` fixes types and pins the algorithm. Wrap it behind `noise.ts` so the rest of worldgen never imports it directly.

Hash for per-cell randomness (allowed ops only):

```ts
export function hash32(seed: number, x: number, z: number, salt: number): number {
  let h = Math.imul(seed ^ salt, 0x9e3779b1);
  h = Math.imul(h ^ x, 0x85ebca6b);
  h = Math.imul(h ^ z, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  return h >>> 0;
}
export const hash01 = (h: number) => h / 4294967296;
```

The constants are the usual murmur3/lowbias32 mixing constants; any good 32-bit integer mixer works. What matters is that it is integer-only.

## 3. Terrain for a finite 30 x 30 km world

### 3.1 How others shape land from a 2D map

- Red Blob Games, "Making maps with noise functions": elevation from octave noise, then island shaping `e = lerp(e, 1 - d, mix)` with a distance function `d` (square bump `1 - (1-nx^2)(1-ny^2)` or Euclidean squared), redistribution with a power curve, terraces by rounding. Biomes from elevation plus a second "moisture" noise.
- Azgaar's Fantasy Map Generator: heightmap templates made of primitives applied in order (Hill, Pit, Range, Trough, Strait, Mask) on a Voronoi graph. This is the closest match to "land from a layout": each primitive is a blob or a ridge placed by the template.
- Minecraft 1.18+: height is built from noise fields named continentalness, erosion and peaks-and-valleys (derived from weirdness), mapped through splines to a height offset and a vertical stretch factor. "The larger the continentalness, the higher the average terrain height." "The higher the erosion at a location, the lower the terrain height and the flatter the terrain." The same fields feed biome selection, which "creates a soft link between biome and terrain".
- Inigo Quilez: domain warping `f(p + h(p))` for organic shapes, and FBm that accumulates analytic noise derivatives and scales each octave by `1/(1 + dot(d, d))`, which keeps detail off steep slopes and gives erosion-like terrain.
- runevision, "Fast and Gorgeous Erosion Filter" (2026): a per-point filter that adds branching gullies and ridges on top of any height function, "every point to be evaluated in isolation". MPL-2.0 shader code, C# gist. It uses sine stripes, so the CPU port needs our own deterministic sine (rule 3). Good v2 candidate.

### 3.2 Recommended composition

Our layout replaces Minecraft's continentalness noise: the bake knows where cities are, so it bakes the large-scale shape. Runtime noise only adds detail.

Bake (once per snapshot, any algorithm, output stored):

1. Rasterize the layout onto a macro grid (64 m cells, 30 km -> 469 x 469).
2. `cityWeight`: 1 on occupied blocks, falling to 0 over about 300 m (distance transform, then smoothstep).
3. `land`: city weight blurred wide (1 to 3 km), plus Azgaar-style blobs for wilderness islands, thresholded so cities sit inland with a beach margin. Empty space far from all cities becomes sea or wild land (owner decision, see open questions).
4. `baseElev`: a smooth function of `land`, distance from coast and a low-frequency noise (seeded, evaluated by worldgen in the bake). Because it is baked, the bake may also run a real erosion simulation or anything slow on this coarse grid.
5. `hilliness`: low inside cities, high in wild land; drives detail amplitude.

Runtime, per sample (all allowed ops):

```
m        = macro.bilinear(x, z)                 // baseElev, land, cityWeight, hilliness
(wx, wz) = (x, z) + warpNoise(seed)             // FNL domain warp, amp 50-150 m
hills    = fbm(seed, wx, wz)                     // OpenSimplex2 FBm, 5-6 octaves
ridge    = ridged(seed+1, wx, wz)                // FNL Ridged for mountains
natural  = m.baseElev + m.hilliness * (A * hills + B * ridge * ridge)
ground   = lerp(natural, cityGround(x, z), m.cityWeight)   // section 4
h        = applyRoads(ground, x, z)              // section 4
return fround(h)
```

Use simple polynomial curves (`t*t*(3-2*t)`, `x*x`) in place of `Math.pow` redistribution. Sea level is a constant; water is a flat plane.

## 4. Plots, streets and roads: local, seam-free flattening

### 4.1 Geometry assumption

Use one global lattice for all plots (axis aligned, integer coordinates). Example numbers (the layout research may change them; only the multiples matter):

- plot cell 16 m (plot pad plus a footpath share),
- block = 4 x 4 cells = 64 m, plus an 8 m street -> block pitch 72 m,
- chunk = 4 x 4 blocks = 288 m. 30 km / 288 m = 105 chunks per side, at most 11,025 chunks.
- 1M plots / 16 per block = 62,500 blocks x 72^2 m^2 = 324 km^2, about 36 percent of a 900 km^2 world. That leaves open land between cities.

A plot is addressed by integer `(cellX, cellZ)`. The block containing it is `floor(cell / 4)`. City streets do not need to be baked: they are the lattice gaps next to occupied blocks. Per-city rotated grids would look more organic but break this integer addressing; keep them out of v1.

### 4.2 City ground

Each occupied block has one pad height `blockH` (all its plots share it, so plots in a block never step). The bake computes `blockH` from the natural terrain at the block center, then relaxes it so neighboring blocks differ by at most a fixed step (for example 1.0 m), then quantizes to 0.25 m. Stored as int16 decimeters (or quarter meters).

`cityGround(x, z)` is a heightfield on the block lattice with plateaus:

```
bx = (x - origin) / 72, bz = ...           // continuous block coords
i = floor(bx - 0.5), j = floor(bz - 0.5)    // 4 surrounding block centers
fx = plateau(frac(bx - 0.5)), fz = ...      // plateau: 0 on the pad part, smooth ramp across the street gap
cityGround = bilinear(blockH[i..i+1][j..j+1], fx, fz)
```

`plateau(t)` is 0 for the part of the cell covered by the left pad, 1 for the right pad, and a smoothstep across the street. Inside a pad the result is exactly `blockH`, so plots are perfectly flat. Missing blocks (not occupied) use the natural height at that block center, which the client computes itself. This needs only the 4 nearest block heights, so the data dependency radius is one block pitch.

### 4.3 Roads between cities

- Graph: Delaunay triangulation of city centers (`delaunator` 5.1.0 or `d3-delaunay` 6.0.6), then a minimum spanning tree (Kruskal), then add back a few short Delaunay edges for loops (for example edges whose length is below 1.3 times the MST path length between their ends). This is the usual "MST plus some extra edges" pattern; a Gabriel or relative neighborhood graph is an alternative with the same effect.
- Routing: in the bake, A* on the macro grid with a slope and water cost, then simplify (Douglas-Peucker) and smooth to a polyline with about 20 to 50 m between vertices. Bake a height per vertex, smoothed to a maximum grade.
- Runtime: for a sample within `halfWidth + falloff` of a segment, project onto the segment (dot products and `sqrt`), interpolate the vertex heights, and blend `h = lerp(h, roadH, w)` with `w` a smoothstep of distance. Process segments in baked order (canonical, by id) so the result is deterministic when roads cross.
- Road surface material weight comes from the same distance, so the path texture and the flattened ground always agree.

### 4.4 The locality invariant (no seams)

`h(x, z)` depends only on: the seed, the macro raster (global, small), block heights within one block pitch, and road segments within `halfWidth + falloff` of `(x, z)`. Choose `R = max(72 m, road influence)`. Each chunk file contains every block height and road segment within R of the chunk's bounding box (so neighbors duplicate a thin ring of data). Then two chunks compute bit-identical heights at shared border vertices, with no neighbor loading and no stitching. Normals on border vertices need one extra sample outside the chunk; compute them from `h` directly (finite differences on the function, not the mesh).

### 4.5 Dependency graph

```
                        +-----------------+
 seed ----------------->| worldgen (pure) |<---------- worldgenVersion (code)
                        |  noise.ts (FNL) |
                        |  hash32         |
                        +--------+--------+
                                 |
 similarity + layout (bake) -----+--------------------------------------+
   |                             |                                      |
   v                             v                                      v
 plot lattice coords     macro raster (bake)              block heights, road polylines (bake)
 (cellX, cellZ, DID,     baseElev, land, cityWeight,      computed with worldgen natural terrain,
  handle, displayName)   hilliness [, community dims]     relaxed, quantized
   |                             |                                      |
   v                             v                                      v
 chunks/<cx>_<cz>.json  <--------+------- per chunk: plots + blocks + roads within R
   |
   v  (client, worker)
 terrain(x,z) = f(seed, macro, chunk file)  ->  Float32 heights  ->  mesh + Rapier heightfield
 biome weights(x,z) = g(seed, macro, height)  ->  vertex attributes  ->  TSL splat shader
 vegetation = hash32(seed, cell) filtered by biome, slope, plot/road masks (visual only)

 metadata (live, not in worldgen): avatar, bio, PDS customization records
```

Baked: plot records, block heights, road polylines with heights, macro raster, minimap tiles, search and DID indexes, city labels.
Runtime: detail noise, warp, city ground, road blending, biome weights, normals, materials, vegetation, collision heightfield.

The snapshot manifest records `seed` and `worldgenVersion`. The client must run the same worldgen version as the bake, because block and road heights were computed from worldgen's natural terrain. In practice the client bundle pins a `worldgenVersion`, and the `latest` pointer only moves to snapshots baked with that version.

## 5. Biomes

### 5.1 Known systems

- Whittaker diagram: biome as a function of temperature and precipitation. Red Blob uses elevation and moisture with a small lookup table, noting "one noise value doesn't produce enough diversity, but two is pretty good".
- Minecraft 1.18+ multi-noise: each biome is a set of intervals in a 6D parameter space (temperature, humidity, continentalness, erosion, weirdness, depth). If a point is outside all intervals, "the game uses the closest biome interval in the 6D space". Implementation detail (from decompiled `Climate.java` and the SteelMC port, not from official docs): fitness is the sum of squared distances to each interval plus an offset term, quantized to longs, searched with an R-tree.
- Voronoi or cellular biomes (FNL cellular with cell-value return): gives distinct regions with sharp borders. Good for "patches", bad for smooth transitions.
- Blending: most voxel games blend biome properties by weighting nearby biomes, either in space (sample a grid around the point, weight by distance) or in parameter space.

### 5.2 Recommendation

v1:
- Climate inputs: `temperature` and `moisture` from two very low-frequency FNL OpenSimplex2 fields (wavelength 4 to 8 km, seeded with salts), plus `elevation` from the final height (so beaches and high stone appear naturally).
- Biome table: 6 to 10 biomes, each a point (or box) in climate space with its parameters (grass color, ground mix, vegetation densities, detail amplitude multiplier).
- Weights: `w_i = max(0, r^2 - d_i^2)^2` with `d_i` the climate-space distance to biome i, normalized; if all weights are 0, take the nearest. Pure arithmetic, so deterministic. Because the climate fields are continuous, parameter-space blending gives smooth spatial borders automatically, with no neighborhood sampling.
- Biome affects height only through a blended amplitude multiplier, which keeps terrain continuous.

Later (community labels as inputs): add dimensions to the climate vector. The bake rasterizes community labels (for example "art", "tech") onto the macro grid as weights, blurs them (Gaussian, 0.5 to 2 km) and ships them as extra macro channels. A biome can then declare a target value for a label dimension. Blending across city borders comes for free from the blur plus the kernel. This is the Minecraft model with more parameters, so no new mechanism.

## 6. Procedural textures for a stylized low-poly look

Options compared:

| Option | Look | Cost per frame | Effort | Notes |
|---|---|---|---|---|
| Vertex colors + flat shading | clean low-poly | lowest | lowest | No surface detail. Good baseline. |
| TSL procedural noise per fragment (`mx_noise_float`, `mx_fractal_noise_float`, `mx_worley_noise_float` in `three/tsl`) | detailed, no tiling | high: several noise octaves per material per pixel | low | No UVs or triplanar needed when evaluated on world position in 3D. Expensive at 1080p with 5 materials. three.js example `webgpu_tsl_procedural_terrain` does height/slope color bands with `mx_noise_float`. |
| Textures generated at load into a texture array, splatted by vertex weights | stylized, cheap, swappable | low: one sample per active layer | medium | Recommended |
| Files from Material Maker or similar | best | low | needs an asset pipeline | Can replace layers later without shader changes |

Recommendation:

1. Worldgen computes per vertex: material weights (grass, dirt, stone, sand, path) from biome, slope (from the analytic normal), road distance, plot pads and elevation, plus a biome tint color. Pack as a `vec4` of weights plus one implicit remainder, or as two `vec4` if we need more layers.
2. At load, a worker generates tileable 256 x 256 RGBA layers (grass, dirt, stone, sand, path cobbles) on the CPU. Tileable noise via 4D simplex on a torus (`createNoise4D` from simplex-noise, using `cos/sin` of the texel angle, visual only) plus FNL cellular for stones and cobbles. Upload as a `THREE.DataArrayTexture`. Generate mips on the CPU with a box filter (simple, and avoids relying on GPU mip generation for array textures in the WebGPU backend, which I did not verify).
3. TSL material: world-space XZ projection for all layers, `triplanarTexture`-style 3-sample projection only for stone, weights from attributes, a cheap `mx_noise_float` macro variation multiplied on top to break tiling, tinted by the biome color. Use `flatShading` or face normals for the low-poly look.
4. For the Valheim-like feel: low resolution (128 to 256 px per 2 to 4 m), nearest or nearest-mipmap filtering, strong fog and a warm fixed light. Speculation: this is closer to that look than high-detail PBR.

`three/tsl` exports checked in three 0.187.0: `mx_noise_float`, `mx_noise_vec3`, `mx_fractal_noise_float`, `mx_worley_noise_float`, `mx_cell_noise_float`, `mx_unifiednoise2d`, `mx_ramplr`, `mx_hsvtorgb`, `triplanarTexture(textureX, textureY?, textureZ?, scale, position, normal)`, and `convertToTexture(node, width, height)` (render a node graph into a texture once). `triplanarTexture` takes texture nodes, not array layers, so the stone triplanar on a texture array needs a small custom `Fn` (about 10 lines, same math as the built-in). An alternative to step 2 is to write the layer generators in TSL and bake them with `convertToTexture` on the GPU; that keeps one shading language but makes the textures depend on GPU float behavior, which is fine because they are visual only.

## 7. Baked data formats and delivery

### 7.1 Hosting

- Pages and Workers static assets: 20,000 files per deployment on Free, 100,000 on Paid, 25 MiB per file. One snapshot already needs about 15k to 20k files (below), and old snapshots must stay reachable while clients still hold them. Use R2.
- R2: $0.0185 per GB-month (Standard), Class A $4.50 and Class B $0.36 per million, free tier 10 GB, 1M Class A and 10M Class B per month, egress free. Serve through a custom domain so Cloudflare's cache absorbs most reads (cache hits do not reach R2).
- Compression: Cloudflare compresses JSON responses at the edge by default (zstd on Free, Brotli on Pro and Business, gzip on Enterprise, depending on the client's `accept-encoding`). Store JSON uncompressed with `content-type: application/json`. For binary files (macro raster), store gzip-compressed bytes and decompress in the client with `DecompressionStream('gzip')`, which every modern browser supports (brotli in DecompressionStream is not universal). Speculation, check during setup: R2 custom-domain responses get the same edge compression as other proxied origins.
- Caching: everything under `/s/<snapshotId>/` gets `cache-control: public, max-age=31536000, immutable`. Only `latest.json` is short-lived (for example `max-age=60`).

### 7.2 Layout

```
/latest.json                              {"snapshot":"2026-12-09a","worldgenVersion":"1.0.0"}
/s/2026-12-09a/manifest.json              format, seed, worldgenVersion, world size and origin,
                                          lattice (cell, block, chunk sizes), chunk grid size,
                                          nonEmptyChunks (base64 bitmap, 11,025 bits = 1.4 KB),
                                          file names of the indexes, counts
/s/2026-12-09a/macro.bin.gz               header + channels (see 7.4)
/s/2026-12-09a/labels.json                city and region names, positions, hierarchy
/s/2026-12-09a/chunks/<cx>_<cz>.json      only non-empty chunks
/s/2026-12-09a/map/<z>/<x>/<y>.webp       minimap tiles
/s/2026-12-09a/search/root.json           first key of every search page
/s/2026-12-09a/search/<n>.json            sorted-range pages
/s/2026-12-09a/did/<aa>.json              DID -> (cellX, cellZ), sharded by DID prefix
```

### 7.3 Chunk file

```json
{
  "v": 1,
  "plots": [[cellIndexInChunk, "did:plc:...", "handle", "Display Name"], ...],
  "blocks": [[blockX, blockZ, heightDm], ...],
  "roads": [[segmentId, x0, z0, h0, x1, z1, h1, halfWidth], ...]
}
```

Coordinates are integers (decimeters or lattice units). `blocks` and `roads` include the ring within R (section 4.4). Plot records stay exactly DID, handle, display name, as decided.

Measured sizes (synthetic data, 200 chunks of about 205 plots each; handles and names are synthetic, DIDs are random base32 like real `did:plc` identifiers):

| Encoding | Raw per chunk | gzip | brotli | 1M plots, gzip total |
|---|---|---|---|---|
| JSON arrays | 15.0 KB | 6.5 KB | 5.8 KB | 31.9 MB |
| MessagePack (`@msgpack/msgpack` 3.1.3) | 13.4 KB | 6.8 KB | 6.0 KB | 33.0 MB |
| Hand-packed binary (cell u8, DID 15 bytes, strings) | 9.1 KB | 5.6 KB | 5.1 KB | 27.6 MB |

A whole-world single file for comparison (1M records with random positions): JSON 114.8 MB raw, 37.3 MB gzip, 30.5 MB brotli; MessagePack 93.2 MB raw, 38.1 MB gzip, 29.2 MB brotli. The CBOR and global columnar runs were stopped (brotli 11 on 100 MB inputs was too slow) and are not reported.

Why the formats are so close: a `did:plc` identifier is 24 base32 characters of hash output, 120 bits that do not compress. 1M DIDs alone are 15 MB minimum. Real handles and display names have more variety than the synthetic ones, so real totals will be somewhat higher. Conclusion: JSON per chunk. `JSON.parse` on 15 KB is negligible, debugging is easy, and binary saves only about 14 percent. FlatBuffers, protobuf, CBOR and Arrow/Parquet add a schema or a decoder for no real gain at 5 to 15 KB per file. Arrow/Parquet in the browser (`apache-arrow` 21.2.0, `hyparquet` 1.34.3) make sense only for whole-world analytic queries, which the client does not do. Handle the rare `did:web` by keeping DIDs as strings.

### 7.4 Macro raster

Binary with a fixed little-endian header: magic `PGMR`, version u16, width u16, height u16, cell size in meters f32, origin x/z f32, channel count u8, then one Uint8Array or Uint16Array per channel, row major. Read with `DataView` for the header and a typed-array view for the rest. 469 x 469 cells x (u16 baseElev + u8 land + u8 cityWeight + u8 hilliness) = about 1.1 MB raw; smooth data compresses well (expect a few hundred KB gzip, not measured). Loaded once at startup, shared by terrain, biomes and the minimap fallback.

### 7.5 Minimap

- Render at bake time with worldgen (hillshade from heights, water, biome colors, roads, city blocks), plus labels as a separate vector overlay from `labels.json` drawn in the UI.
- Pyramid: at the deepest zoom 1 px = 2 m gives 15,000 px per side, 256 px tiles -> 59 x 59 = 3,481 tiles, about 4,600 tiles for all zoom levels. WebP.
- Format: plain XYZ files under the snapshot folder. Simple, each tile cached by the CDN, no range requests. The client draws them with Leaflet `CRS.Simple`, OpenLayers with a custom projection, or a small custom canvas view.
- PMTiles (v3, single file, Hilbert tile IDs, 127-byte header, root directory in the first 16 KiB, supports PNG, JPEG, WebP, AVIF tiles; client `pmtiles` 4.5.0) is the alternative if file count becomes a problem. Its header stores geographic bounds, but `getZxy(z, x, y)` works on plain tile coordinates, so a non-geographic square world works if we treat the whole world as zoom 0. Not needed on R2.

### 7.6 Search index for 1M+ handles

Measured on 200,000 synthetic records (handle plus display name):

| Approach | Size | Notes |
|---|---|---|
| MiniSearch 7.2.0 serialized | 18.4 MB JSON, 4.38 MB gzip (about 22 MB gzip at 1M, extrapolated) | Whole index must load; too big |
| FlexSearch 0.8.212 Index, `tokenize: 'forward'`, exported | 29.5 MB, 9.9 MB gzip | Bigger still |
| Sorted rows `handle \t display \t plot`, split into pages | 7.05 MB, 1.89 MB gzip total (about 9.5 MB gzip at 1M); one page is 20 to 75 KB gzip | Client loads one page per query |
| Orama 3.1.18 | not measured | Same problem as MiniSearch: a client-side full index |
| Worker + D1 | D1 10 GB per database on Paid, 500 MB on Free | Dynamic, costs per query, more moving parts |

Recommendation: a static sorted-range index ("static B-tree leaf pages").
- Keys: lowercased handle, plus lowercased display-name tokens (each token row points to the same plot). Sort by UTF-16 code units in the bake.
- Cut into pages of about 2,000 rows. `search/root.json` holds the first key of every page (about 500 to 1,000 keys, tens of KB).
- Query: binary search `root.json` for the prefix, fetch the one or two pages that cover it, filter by prefix in memory. Typo tolerance is out of scope for v1.
- Live alternative: Bluesky's public `app.bsky.actor.searchActorsTypeahead` gives fuzzy results; map the returned DIDs to plots through the DID index. Both paths end in the DID index.
- DID index: `did/<aa>.json`, `aa` = first two base32 characters after `did:plc:` (1,024 shards, about 1,000 entries each, about 20 KB). `did:web` entries go to a separate `did/web.json`. Needed for "go to my plot", search results and deep links.

## 8. Spatial indexing and loading

- Fixed grid of chunks, chunk key `<cx>_<cz>` from integer division of world coordinates. No quadtree: the world is finite and the grid is at most 105 x 105, so the manifest bitmap (1.4 KB) already tells the client which files exist. Empty chunks (wilderness, sea) are not fetched; their terrain comes from seed plus macro raster alone.
- Chunk size: a multiple of the block pitch so no block crosses a chunk border. 288 m (4 x 4 blocks of 72 m) fits the 500 m full-detail radius: the 500 m circle covers about 10 chunks of area and touches 16 to 25 chunk files. A 1 m height grid is 289 x 289 = 83,521 samples, about 12 to 20 ms of noise in a worker.
- 100 m chunks would mean about 90,000 grid cells and many tiny files; 500 m chunks mean 35 to 60 KB JSON files and coarse loading. 256 to 300 m is the sweet spot.
- Load order: chunk file (plots, blocks, roads) -> worker computes heights, normals, material weights -> main thread builds the mesh and the Rapier heightfield. The far terrain (beyond the loaded files, under fog) can be computed from seed plus macro raster without any chunk file, at low resolution.
- Region packing (several chunks per file, Minecraft `.mca` style) is unnecessary at this file count on R2.

File count per snapshot: up to about 7k to 11k chunk files (non-empty only), about 4.6k minimap tiles, about 500 to 1,000 search pages, 1,025 DID shards: about 13k to 18k objects. Uploading is about that many Class A operations per snapshot, well inside the free tier.

## Decisions

| # | Decision | Rationale |
|---|---|---|
| D1 | Gameplay math uses only exact JS operations (list in 1.5), enforced by a grep test and golden tests in three engines | Measured: transcendental `Math` functions and `Math.pow` differ between V8 and SpiderMonkey; basic arithmetic and `sqrt` do not |
| D2 | No WASM in v1 | Same guarantee as the JS subset, plus a toolchain |
| D3 | Vendor FastNoise Lite (TS source, MIT) behind `noise.ts`, pin the commit | Only safe ops, broad feature set, identical results in V8 and SpiderMonkey, upstream npm lacks types |
| D4 | Per-cell randomness via `hash32`, PRNG streams (`pure-rand`) only in the bake | Order independence, locality |
| D5 | Large-scale land shape is a baked macro raster derived from the layout | The layout is the continentalness; baking allows slow and non-local algorithms |
| D6 | One global plot lattice, blocks of plots share one pad height, streets are lattice gaps | Integer addressing, no baked street geometry, flat plots by construction |
| D7 | Inter-city roads: Delaunay + MST + a few loops, A* routed in the bake, baked polylines with heights | Standard approach, deterministic because it is data |
| D8 | Locality invariant with influence radius R and ring duplication in chunk files | Seam-free chunks without neighbor loading |
| D9 | Biomes: multi-noise nearest-point lookup in climate space, kernel blending, future community dimensions from blurred baked rasters | Known system, smooth borders, extends without a new mechanism |
| D10 | Textures: vertex material weights + world-space splatting of a load-time generated texture array, triplanar only for stone | Cheap per frame, fully procedural, swappable for authored textures |
| D11 | Hosting on R2 behind a custom domain, immutable snapshot folders, short-lived `latest.json` | File counts exceed Pages limits, egress free |
| D12 | JSON chunk files, binary only for the macro raster | Measured: binary saves only about 14 percent because DIDs dominate |
| D13 | Minimap as XYZ WebP tiles, labels as JSON overlay | Simplest on R2; PMTiles is the fallback |
| D14 | Search as a static sorted-range index plus a DID-prefix index | Small per-query downloads, no server |
| D15 | Fixed chunk grid, chunk size a multiple of the block pitch (example 288 m), bitmap of non-empty chunks | Finite world, tiny manifest, no quadtree needed |
| D16 | Snapshots pin `seed` and `worldgenVersion`; a worldgen output change means a new bake | Baked heights depend on worldgen's natural terrain |

## Open questions for the project owner

1. What fills the space between cities: sea (islands and archipelagos), wild land, or a mix chosen by distance? This drives the `land` channel.
2. Is a global axis-aligned plot lattice acceptable for v1, or must cities have their own orientation?
3. Plot and block dimensions (cell 16 m and 4 x 4 blocks are placeholders). The layout research should confirm them.
4. Do display names need search (adds token rows and about doubles the index), or is handle prefix search enough for v1?
5. Should the client allow fuzzy search through the Bluesky typeahead API (live dependency) or only the static index?
6. Is a new bake on every worldgen change acceptable, or should block and road heights be stored so that only detail noise is versioned? (The design above already stores them; the question is how often terrain changes are allowed to move things.)

## Unverified or speculative

- JavaScriptCore (Safari) was not tested. The rules avoid all functions that could differ, so this matters only if a rule is broken.
- Whether R2 custom-domain responses get default edge compression for JSON. Check during setup.
- WebGPU mipmap generation for `DataArrayTexture` in three's WebGPU backend; the plan avoids depending on it.
- Size numbers use synthetic handles and names. DIDs were realistic (random base32), so totals are within a small factor.
- The Minecraft fitness formula is from decompiled code and a bug report, not from official documentation.

## Sources

- ECMAScript 2027 draft, Numbers and Dates (`Math.sqrt`, `Math.sin`, implementation-approximated): https://tc39.es/ecma262/multipage/numbers-and-dates.html
- ECMAScript, `Number::exponentiate`: https://tc39.es/ecma262/multipage/ecmascript-data-types-and-values.html
- WebAssembly spec, Numerics (NaN nondeterminism, relaxed SIMD): https://webassembly.github.io/spec/core/exec/numerics.html
- Glenn Fiedler, Floating Point Determinism: https://gafferongames.com/post/floating_point_determinism/
- Rapier, cross-platform determinism: https://rapier.rs/docs/user_guides/javascript/determinism
- FastNoise Lite repository and JavaScript port: https://github.com/Auburn/FastNoiseLite and https://www.npmjs.com/package/fastnoise-lite
- FastNoise Lite releases (1.1.1 integer hashing fix): https://github.com/Auburn/FastNoiseLite/releases
- simplex-noise: https://github.com/jwagner/simplex-noise.js
- open-simplex-noise: https://www.npmjs.com/package/open-simplex-noise
- pure-rand: https://github.com/dubzzz/pure-rand
- Red Blob Games, Making maps with noise functions: https://www.redblobgames.com/maps/terrain-from-noise/
- Red Blob Games, Polygonal map generation for games: http://www-cs-students.stanford.edu/~amitp/game-programming/polygon-map-generation/ (timed out from the test machine; successor article: https://www.redblobgames.com/maps/mapgen2/)
- Azgaar, Heightmap template editor: https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Heightmap-template-editor
- Minecraft Wiki, World generation (noise parameters, splines, biome selection): https://minecraft.wiki/w/World_generation
- Minecraft Wiki, Biome source: https://minecraft.wiki/w/Biome_source
- NeoForge Javadoc, `Climate.ParameterPoint` and `Climate.RTree`: https://nekoyue.github.io/ForgeJavaDocs-NG/javadoc/1.21.x-neoforge/net/minecraft/world/level/biome/Climate.ParameterPoint.html
- Mojang bug MC-277173 (fitness function): https://bugs-legacy.mojang.com/browse/MC-277173
- Inigo Quilez, Domain warping: https://iquilezles.org/articles/warp/
- Inigo Quilez, Value noise derivatives (erosion-like FBm): https://iquilezles.org/articles/morenoise/
- Rune Skovbo Johansen, Fast and Gorgeous Erosion Filter: https://blog.runevision.com/2026/03/fast-and-gorgeous-erosion-filter.html
- three.js source, `src/nodes/materialx/MaterialXNodes.js`, `src/nodes/utils/TriplanarTextures.js`, `src/nodes/utils/RTTNode.js` (three 0.187.0)
- three.js examples `webgpu_tsl_procedural_terrain`, `webgpu_procedural_texture`: https://github.com/mrdoob/three.js/tree/dev/examples
- Cloudflare Pages limits: https://developers.cloudflare.com/pages/platform/limits/
- Cloudflare Workers limits (static assets): https://developers.cloudflare.com/workers/platform/limits/
- Cloudflare Workers static assets billing: https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Cloudflare D1 limits: https://developers.cloudflare.com/d1/platform/limits/
- Cloudflare content compression: https://developers.cloudflare.com/speed/optimization/content/compression/
- MDN, DecompressionStream: https://developer.mozilla.org/docs/Web/API/DecompressionStream
- caniuse, DecompressionStream brotli: https://caniuse.com/mdn-api_decompressionstream_decompressionstream_brotli
- PMTiles v3 spec: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md
- npm registry metadata for all package versions and dates above (queried 2026-12-09 with `npm view`).
- Local tests: Node v26.14.0, Firefox 161.0 headless, Python 3.12.16 with glibc 2.44, x86_64.
