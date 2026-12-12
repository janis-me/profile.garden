# 60: Terrain prototype (worldgen, textures, chunk streaming)

Status: research prototype, 2026-12-09. Code: `research/prototypes/terrain/`. Builds on 30, 40, 50 and the owner decisions in 99. Every number in this file was measured on the machine in "Environment". Software-rendering numbers do not represent real GPUs, and one high-end desktop GPU plus one integrated GPU are not a mid-range sample.

## TL;DR

- The plan in 30/40 works as written, with a few corrections (list at the end). Worldgen in the allowed math subset is bit-identical in Node 26, Chromium 159, Firefox 159 (Playwright) and Firefox 161 (system). Seams across data chunk files: 7,168 chunk pairs checked, 0 mismatches.
- Worker chunk build (72 m render chunk): LOD0 (1 m grid) median 7.1 ms, p95 9.2 ms; LOD1 (2 m) 2.1 ms; LOD2 (4 m) 0.8 ms. Main-thread integration per chunk: median 0.1 ms, p95 0.4 ms, max about 1 ms.
- Rendering is not the bottleneck: about 160k triangles and 106 draw calls standing in a city, GPU time 0.14 ms median (RTX 5070 Ti, timestamp queries). Per-frame main-thread work (streaming + signs + `render()`) is 1.2 to 1.3 ms median, 1.9 to 2.4 ms p95, on both WebGPU and WebGL2.
- Firefox 161 on Linux falls back to WebGL2 automatically and ran on the AMD Ryzen integrated GPU (radeonsi, Raphael): 60 Hz standing, flight at 30 m/s with p95 19 ms and 1.7 percent of frames over 33 ms.
- Real problems found: the city-edge cliff (block heights for empty blocks must be baked), a biome-blend discontinuity in the 40 formula, a 64 m macro cell that does not divide the 288 m data chunk, `geometry.dispose()` deleting a shared index buffer in three r187, sign atlas re-uploads costing 2 to 5 ms, the WebGPU fallback adapter (SwiftShader) rendering nothing, and an initial load that is bound by the per-frame upload budget.
- The look is functional but plain. Hills, roads and textures read well. Cities read as rows of paddocks; see "Look".

## What was built

A standalone pnpm workspace (pnpm 12.9.0, Node 26.14.0) with three packages. Pinned versions as in 30: three 0.187.0, @react-three/fiber 9.8.2, drei 10.7.9, @react-three/rapier 2.2.0, ecctrl 2.0.2, comlink 4.4.2, vite 8.4.2, react 19.3.1, typescript 7.0.2, vitest 5.1.2 (+ @vitest/browser-playwright 5.1.2), playwright 1.65.2, delaunator 5.1.0, tsx 4.23.15, puppeteer-core 25.18.1 (system Firefox only).

`worldgen/` (pure TS, no three, no DOM):
- `src/vendor/FastNoiseLite.ts`: upstream `JavaScript/src/FastNoiseLite.ts` at commit `6ccfd79f2e15` (2026-02-13), MIT header kept. Only `noise.ts` imports it.
- `spec.ts`: 16 m cell, 4 x 4 cells per block, 8 m street, 72 m pitch, 288 m data chunk, 72 m render chunk, 72 m macro cell, road half width 3 m + 10 m falloff, locality radius 72 m.
- `hash.ts` (`hash32` from 40, FNV-1a), `macro.ts` (PGMR raster reader/writer, bilinear sample), `biome.ts` (6 biomes in temperature/moisture/elevation space), `terrain.ts` (`natural`, `sample`, `height`, `materials`), `grid.ts` (`buildGrid`: heights, normals from a 1-vertex halo, 4 material weights, biome tint).
- Height = macro base + hilliness x biome amplitude x (FBm + ridged^2) on a domain-warped position, then city ground (block plateaus with smoothstep ramps across the street) blended by the macro city weight, then road polylines blended by distance and multiplied by `(1 - city)`. `Math.fround` once at the end.
- Tests: `test/forbidden.test.ts` (fails on `Math.sin/cos/tan/asin/acos/atan/atan2/*h/exp/expm1/log*/cbrt/hypot/pow/random`, `**`, `Date.now`, `performance.now` in any `src` file after stripping comments; includes a self-test), `test/golden.test.ts` (FNV hash over heights, weights, normals and tint of 7 chunks at 3 LODs of a synthetic integer-only world).

`fixtures/`:
- `placement.ts` (fake contract E): 6 city blobs with core occupancy 0.95 to 0.3 and radius 220 to 650 m, plots on the global cell lattice, fake `did:plc` and handles, all from `hash32(seed, ...)`. Output: 4,119 plots (928, 1,053, 835, 425, 647, 231), written to `fixtures/out/E/`.
- `bake.ts` (fake contract F): chamfer distance transform of occupied blocks on the 72 m macro grid, `cityWeight = 1 - smoothstep(100, 400, d)`, hilliness, base elevation from a low-frequency FNL field; block heights for every block inside the city mask (natural height at the block center, relaxed to at most 1 m between neighbours, quantized to 0.2 m); Delaunay (delaunator) -> Kruskal MST between city centroids -> straight polylines with a noise wobble, 24 m vertex spacing, heights from `natural` smoothed 6 passes; chunk files with all blocks and road segments within R of their bounds; manifest with a base64 bitmap.
- Output (`client/public/snapshot/`): 286 chunk files (2,546 block rows, 455 road segments), 467 KB raw, 192 KB gzip total, largest 6.3 KB gzip; `macro.bin` 132 x 112 cells, 58 KB raw, 23 KB gzip. Bake time 166 ms.
- `preview.ts` (top-down PNG + Node timing), `check-seams.ts` (locality invariant check).

`client/` (Vite + R3F 9, `WebGPURenderer` with `forceWebGL` via `?webgl`):
- `chunks/ChunkManager.ts`: plain class outside React. Render chunks in Chebyshev rings: d <= 1 LOD0 (72 segs, 1 m), d <= 3 LOD1 (2 m), else LOD2 (4 m), cut to a 520 m circle (about 193 chunks). Requests sorted by distance, at most 2 jobs in flight per worker, old mesh kept until the replacement arrives, per-frame upload budget (`?budget=`, default 2). One shared index buffer per LOD, skirts 3 m deep.
- `chunks/chunk.worker.ts`: comlink worker pool (`min(4, cores - 1)`); each worker fetches and caches data chunks, runs `buildGrid`, builds props and (LOD0) Rapier heights, and returns everything as transferred typed arrays.
- `chunks/props.ts`: per render chunk one merged, vertex-colored, flat-shaded mesh: fences (posts every 3.7 m, two rails, 3 m gate towards the street) and a sign post + board for LOD0/1; flat pad quads only for LOD2. About 320 triangles per plot near.
- `signs.ts`: 64 nearest signs within 80 m (updated every 200 ms), Canvas2D atlas 2048 x 512 (8 x 8 slots of 256 x 64), one merged quad mesh, one draw call. Fake handles.
- `textures/`: a worker generates 4 tileable 256 x 256 layers (grass, dirt, stone, path cobbles) from periodic value noise and periodic Worley noise in about 130 ms; uploaded as a `DataArrayTexture` with GPU-generated mipmaps. TSL `colorNode`: world-space XZ sampling (4 m per tile) for grass, dirt and path, 3-sample triplanar for stone, per-vertex weights and tint, plus `mx_noise_float` macro variation. `MeshLambertNodeMaterial`, fog 320 to 540 m.
- `FlyCamera.tsx` (free fly), `Player.tsx` (lazy: ecctrl + Rapier heightfield colliders for the 3 x 3 chunks, capsule radius 0.35 m, half height 0.45 m, float 0.2 m = 1.8 m, jump enabled, `V` toggles first person by setting CameraControls distance to 0.01).
- `bench.ts`: `window.__bench` hooks (views, flight, frame recording, chunk stats, canvas capture). `golden.html`: the golden hash as a plain page for engines vitest cannot drive.

`bench/`: `run.mjs` (Playwright Chromium configs), `player.mjs` (ecctrl check), `firefox.mjs` (system Firefox via puppeteer-core / WebDriver BiDi), `probe-gpu.mjs`, `browser-env.mjs` + `resolve-libs.sh` + `ldpath.json` (NixOS library paths), `results/*.json` (raw results).

Reproduce: `pnpm install`, `PLAYWRIGHT_BROWSERS_PATH=$PWD/.pw-browsers pnpm exec playwright install chromium firefox`, `pnpm fixtures`, `pnpm test`, `pnpm test:browser`, `pnpm build`, `cd client && pnpm preview`, then `node bench/run.mjs`, `node bench/player.mjs`, `node bench/firefox.mjs [webgpu]`.

## Environment

- NixOS 27.05 (kernel 6.18.66), AMD Ryzen 9 9950X3D (32 threads), 30 GB RAM, NVIDIA GeForce RTX 5070 Ti (driver 620.73.04), plus the CPU's integrated Radeon (Raphael).
- Browsers: Playwright Chromium 159.0.8154.6 and Firefox 159.0 (downloaded into `.pw-browsers/`, 1.3 GB), system Firefox 161.0.
- Viewport 1920 x 1080 for all rendering runs.
- Frame pacing: headless Chromium paces frames at 30 Hz, headless system Firefox at 60 Hz. With `--disable-frame-rate-limit --disable-gpu-vsync` Chromium runs uncapped. `dt` in capped runs is the pacing, so the meaningful per-frame numbers there are `cpu` (main-thread frame work), `render` (`renderer.render()` CPU time) and `gpu` (timestamp queries, `?ts`).
- Firefox timers are coarsened to 1 ms, so its build and CPU numbers are integers.

### Playwright and browsers on NixOS

- Downloaded Chromium and Firefox do not start out of the box (missing `libglib-2.0.so.0`, `libX11.so.6` and others). They start with `LD_LIBRARY_PATH` pointing at 64-bit library dirs that already exist in `/nix/store` (found by `bench/resolve-libs.sh`; first matches were often 32-bit and had to be filtered by ELF class). Nothing was installed. Firefox additionally needs its own directory first in the path (it ships newer NSS).
- Playwright WebKit does not run: it needs `libicu*.so.74`, `libjpeg.so.8` and `libxml2.so.2`, which are not in the store. Safari/JavaScriptCore is still untested.
- `WAYLAND_DISPLAY` must be removed from the browser environment, otherwise ANGLE fails on `VK_KHR_wayland_surface` and WebGL is unavailable.
- Hardware WebGPU in headless Chromium works with the host driver exposed (`LD_LIBRARY_PATH=/run/opengl-driver/lib:...`, `VK_ICD_FILENAMES=/run/opengl-driver/share/vulkan/icd.d/nvidia_icd.json`), the full Chromium build (`channel: "chromium"`, not the headless shell) and `--enable-unsafe-webgpu --ignore-gpu-blocklist --enable-features=Vulkan --use-vulkan --use-angle=vulkan --ozone-platform=headless --disable-vulkan-surface`, and only with `requestAdapter({ powerPreference: "high-performance" })`. Without `--disable-vulkan-surface` the adapter is SwiftShader (`isFallbackAdapter: true`). With it, the default request returns null and high-performance returns `nvidia/blackwell`. WebGPU needs a secure context: probes on `about:blank` report no `navigator.gpu`; `http://localhost` works.
- In that mode `page.screenshot()` captures a blank page for the WebGPU canvas; `canvas.toDataURL()` in the next animation frame works. All screenshots here use that.
- Playwright Firefox 159 headless has no WebGL on this machine (cause not found; tried prefs and glvnd/EGL paths). System Firefox 161 headless has WebGL2 and, with `dom.webgpu.enabled`, WebGPU. Puppeteer-core drives it over WebDriver BiDi.
- With `webgl.sanitize-unmasked-renderer = false`, system Firefox reports its WebGL renderer as the integrated "AMD Ryzen 9 9950X3D (radeonsi, raphael_mendocino, ACO)", not the NVIDIA card. That gave a low-end GPU data point by accident.

## Determinism

| Engine | How | Golden hash `3ab205c2` |
| --- | --- | --- |
| Node 26.14.0 (V8) | vitest, project `node` | match |
| Chromium 159 (V8) | vitest browser mode, Playwright | match |
| Firefox 159 (SpiderMonkey) | vitest browser mode, Playwright | match |
| Firefox 161 (SpiderMonkey) | `client/golden.html` via puppeteer-core | match |
| WebKit / JSC | not run (missing libraries, see above) | untested |

- The forbidden-call test passes on all 10 source files, including the vendored FastNoise Lite. Its doc comments contain `/**`, so a plain `rg '\*\*'` as suggested in 40 section 1.5 matches the vendored file; the test strips comments first.
- Seam check (`fixtures/src/check-seams.ts`): for every render chunk on the +x border of every data chunk, the chunk and its neighbour were built from their own data chunk files only, at 1 m and 4 m spacing. 7,168 pairs, 0 differing border heights. This confirms the locality invariant of 40 section 4.4 on baked data. Run time 200 s in Node.

## Measurements

### Worldgen in Node (fixture world, 40 chunks per LOD)

| Grid | Samples (with halo) | median | p95 |
| --- | --- | --- | --- |
| 72 x 72 segs (1 m) | 75 x 75 | 11.6 ms | 15.2 ms |
| 36 x 36 (2 m) | 39 x 39 | 3.1 ms | 3.2 ms |
| 18 x 18 (4 m) | 21 x 21 | 0.9 ms | 0.9 ms |

That is about 2 microseconds per sample with warp + 5-octave FBm + 4-octave ridged + 2 climate fields. The browser workers below are faster for the same work (7 ms for LOD0); the Node run times only 40 chunks per LOD, so JIT warm-up is a likely but unverified reason.

### Worker build per chunk (in the browser, during a 30 s flight)

Total = data chunk fetch (cached after the first) + terrain + props + collider heights.

| Run | LOD0 median / p95 | LOD1 median / p95 | LOD2 median / p95 |
| --- | --- | --- | --- |
| Chromium WebGPU, NVIDIA | 7.1 / 9.2 ms (n 36) | 2.1 / 3.0 ms (n 120) | 0.8 / 3.4 ms (n 264) |
| Chromium WebGL2, NVIDIA | 6.8 / 8.1 ms | 1.9 / 2.7 ms | 0.7 / 3.0 ms |
| Firefox 161 WebGL2 | 7 / 12 ms | 2 / 5 ms | 1 / 7 ms |

Props are 0.1 ms median. Terrain dominates. Texture generation in the worker: 130 to 140 ms (Chromium), 90 ms (Firefox), once at load.

### Main thread and GPU (Chromium, capped at 30 Hz, 1920 x 1080)

| | WebGPU, NVIDIA | WebGL2 (ANGLE Vulkan), NVIDIA |
| --- | --- | --- |
| Initial load to all ~193 chunks, budget 2 | 4.0 s | 0.8 s (*) |
| Standing in city: draw calls / triangles | 106 / 160.7k | 106 / 160.7k |
| Standing: frame cpu median / p95 | 1.3 / 1.9 ms | 1.3 / 1.8 ms |
| Standing: GPU median / p95 | 0.14 / 0.93 ms | 0.13 / 0.80 ms |
| Flight 30 m/s: frame cpu median / p95 / max | 1.3 / 2.4 / 6.2 ms | 1.1 / 4.9 / 9.0 ms |
| Flight: `render()` on frames without uploads/sign redraws, p95 | 1.5 ms | 1.4 ms |
| Flight: `render()` on frames with chunk uploads, p95 | 2.1 ms | 3.9 ms |
| Flight: `render()` on frames with a sign atlas redraw, median | 1.9 ms | 4.6 ms |
| Flight: integration per chunk median / p95 / max | 0.1 / 0.4 / 0.9 ms | 0.1 / 0.4 / 1.0 ms |
| Flight: GPU median / p99 / max | 0.17 / 2.2 / 13.5 ms | 0.19 / 3.1 / 21.1 ms |
| Flight: draw calls median / max | 58 / 113 | 58 / 113 |
| Flight: triangles median / max | 135k / 229k | 135k / 229k |
| Flight: chunks integrated in 30 s | 420 | 420 |
| Flight: request backlog median / max | 0 / 52 | 0 / 52 |
| JS heap after standing / after flight | 34 / 53 MB | 34 / 55 MB |
| Chunk vertex data in city / in open land | 18.1 / 5.3 MB | same |

(*) The WebGL2 run reported ready before its first frames were counted (`ic: 0` initial chunks), so 0.8 s understates it. Initial load is bound by budget x frame rate: at 30 Hz, budget 1 took 7.2 s, budget 2 4.0 s, budget 8 1.8 s. Budget 8 produced one 19.4 ms upload frame during flight; budget 1 and 2 stayed under 8 ms.

The backlog spikes to 44 to 62 requests at each chunk-border crossing (ring shift plus LOD changes) and drains within a second; median 0. Streaming at 30 m/s is not limited by workers or budget.

### Uncapped (Chromium, NVIDIA): throughput and stalls

| | WebGPU | WebGL2 |
| --- | --- | --- |
| Standing dt median / p95 | 1.2 / 1.8 ms | 4.5 / 7.5 ms |
| Flight dt median / p95 / p99 / max | 2.2 / 3.2 / 6.1 / 81.7 ms | 4.3 / 5.6 / 8.2 / 13.5 ms |

The WebGPU max of 81.7 ms was a single main-thread stall (`cpu` 81.3 ms) on a frame without uploads. Cause not identified (GC or pipeline compile are guesses). An earlier uncapped run had `render()` p95 around 9 ms during flight even on frames without any upload; it disappeared in capped runs and in the final uncapped run, so it was queue backpressure from running at 500+ fps, not real work.

### Firefox 161 (system), 60 Hz, 1920 x 1080

| | stock prefs -> WebGL2, AMD iGPU | `dom.webgpu.enabled` -> WebGPU |
| --- | --- | --- |
| Standing dt median / p95 / max | 17 / 18 / 19 ms | 17 / 18 / 26 ms |
| Flight dt median / p95 / p99 / max | 17 / 19 / 34 / 67 ms | 17 / 18 / 19 / 83 ms |
| Flight frames over 33 ms | 30 of 1,718 | 1 of 1,796 |
| Flight frame cpu median / p95 | 1 / 2 ms | 1 / 3 ms |
| Sign redraw frame `render()` median | 2 ms | 4 ms |

The WebGPU adapter in Firefox reports empty vendor and architecture, so it is unknown which GPU it used. The WebGL2 run is on the integrated GPU.

### Software rendering (not representative)

- Chromium headless shell, WebGL2 on SwiftShader: 290 ms median frame standing, 390 ms in flight, backlog up to 262 chunks. Unusable, as expected.
- Chromium WebGPU on the SwiftShader fallback adapter: nothing rendered. Every vertex buffer creation failed with `createBuffer failed, size (11880..63360) is too large for the implementation when mappedAtCreation == true` (2,895 errors). three does not fall back to WebGL2 here, because `navigator.gpu` exists and an adapter is returned.

### Physics (ecctrl + Rapier, Chromium WebGPU, NVIDIA)

- Heightfield creation for a 73 x 73 LOD0 chunk (body + collider, `FIX_INTERNAL_EDGES`): median 0.2 ms, max 0.4 ms (n 12).
- Data layout verified in Node with `castRay`: Rapier wants column-major with rows along z, index `z + x * (segs + 1)`. Row-major input is silently transposed.
- Capsule centre settles 1.0 m above ground (0.2 m float + 0.8 m half capsule), so the character is 1.8 m tall. Running 8 s along a street at about 7 m/s stayed on the ground, including a 1.2 m block-height step across a street ramp. Jump (`jumpVel` 5) rises 1.58 m and lands at the start height.
- Frame cpu while walking: 0.6 ms median, 1.2 ms p95.
- No fence or sign colliders: the player walks through fences.

### Bundle (vite build, minified)

| Chunk | raw | gzip |
| --- | --- | --- |
| main (three both renderers, R3F, React, drei, worldgen copy) | 1,892 KB | 515 KB |
| Player (lazy: Rapier compat WASM base64 + ecctrl) | 2,331 KB | 860 KB |
| chunk worker | 70 KB | 23 KB |
| shared worldgen chunk | 61 KB | 19 KB |
| texture worker | 6 KB | 3 KB |

Total about 1.42 MB gzip, matching the estimate in 30. `node_modules` has two Rapier versions (0.19.2 for rapier, 0.12.0 pulled in only by `@types/three`); only 0.19.2 is bundled.

## Screenshots

All in `research/prototypes/terrain/screenshots/`:

- `topdown-8m.png`: whole fixture world, worldgen output rendered in Node (hillshade x material colour).
- `webgpu-nvidia-city-ground.png`, `webgpu-nvidia-city-ground-2.png`: eye level in the densest city and in a sparse one.
- `webgpu-nvidia-city-boundary-above.png`: 70 m above the edge of the sparsest city.
- `webgpu-nvidia-road-between-cities.png`: on an inter-city road in the hills.
- `webgpu-nvidia-overview.png`: 220 m up (fog dominated, as intended for ground play).
- `webgl2-nvidia-*.png`: the same five views on the WebGL2 backend. They are visually identical to WebGPU.
- `firefox-default-city-ground.png` (WebGL2, AMD iGPU), `firefox-webgpu-city-ground.png`.
- `player-third-person.png`, `player-first-person.png`.

## Look (my judgement)

- Good: hills from warp + FBm + ridged read as natural rolling land; the road (cobbles + flattening) sits cleanly in the hills; the world-space textures have no visible seams between chunks or LODs; the 1 m / 2 m / 4 m rings show no cracks; fog hides the edge at ground level; WebGPU, WebGL2 and Firefox look the same.
- Weak: cities read as farm paddocks. Every plot is the same flat lawn square with the same fence; flat plateaus over a whole city remove all relief. Most sign boards are blank dark rectangles because only 64 get text, which reads as clutter at eye level. Dirt patches from per-vertex weights look like soft blurry blobs. Streets are drawn around empty blocks too. No vegetation, no grass, no shadows, so depth cues are weak. The grass texture tiles visibly at low angles despite the macro noise. These are art problems, not pipeline problems, but they say that plots need variety (customization, vegetation, props) before the world looks like a garden.

## What worked

- The 40 design end to end: seed + macro raster + chunk files -> worker -> mesh, deterministic and seam-free. Fixture bake in 166 ms.
- 72 m render chunks with three rings and skirts: 193 chunks for 520 m, about 100 to 113 draw calls, 135k to 229k triangles. The "few hundred render objects" target in 30 holds with room to spare.
- Worker pool + transferables + per-frame budget: integration is about 0.1 ms per chunk; flight at 30 m/s never starved.
- TSL splat material with a `DataArrayTexture` and GPU mipmaps works on both backends unchanged. `texture(tex, uv).depth(int(i))` is the array-layer API.
- ecctrl 2.0.2 on raw Rapier heightfields, including jump and the first-person distance toggle.
- Hardware WebGPU in headless Chromium on Linux, which 30 had not been able to verify.

## What did not work or is missing

- WebKit/Safari golden hash (Playwright WebKit cannot run here).
- Playwright Firefox rendering (no WebGL); the system Firefox replaced it.
- WebGPU on a fallback adapter renders nothing (see above).
- Not built: LOD hysteresis (LODs switch at the exact ring border; no flicker was visible in the flight, but it was not tested by walking back and forth), shadows, grass, vegetation, water, fence colliders, touch controls, minimap.
- No measurement on a mid-range discrete GPU or on a phone.

## Surprises

1. 64 m macro cells (40 section 3.2) do not divide the 288 m data chunk (4.5 cells). The first bake produced a fractional raster width and garbage. 72 m (one block pitch) fixes it and aligns macro cells with blocks.
2. A city-edge cliff: with only occupied blocks baked, empty blocks inside the city fell back to "natural height at the block centre" (40 section 4.2). The relaxed occupied blocks and those unrelaxed plateaus differ by metres across an 8 m street, which showed as dark outlines around every city. Baking heights for every block inside the city mask and relaxing them together removed it (2,546 block rows instead of 678).
3. The biome weight in 40 section 5.2 (`max(0, r^2 - d^2)^2`, nearest biome if all are 0) is discontinuous where the last weight reaches 0: hard biome borders in the top-down render. Weights relative to the nearest biome, `max(0, 1 - (d_i^2 - d_min^2) / band)^2`, are continuous and fixed it.
4. three r187 `WebGPURenderer` uploads a geometry when it is first drawn, not when it is added. Chunks added outside the frustum upload later, outside the budget. In the final flight run 237 first-draw uploads were counted for 420 added chunks (the counter is approximate: it is the per-frame increase of `info.memory.geometries`).
5. `geometry.dispose()` deletes the GPU buffers of all its attributes, including an index shared with other chunks (`Geometries.js`, `onDispose`). The fix is `geometry.setIndex(null)` before `dispose()`.
6. Re-uploading the whole 2048 x 512 sign atlas on each change costs about 4.6 ms on WebGL2 and 1.9 ms on WebGPU per redraw, more than everything else in the frame.
7. GPU time is negligible at this scale (0.14 ms on an RTX 5070 Ti). The frame is CPU-bound by a small margin, and the risk is main-thread spikes, not triangle count.
8. `**` inside JSDoc comments of the vendored noise file makes the suggested grep lint fail.

## Recommended changes

To 30 (game stack):
- Section 4.2/4.3: render chunk 72 m (confirmed in 99), rings 1 m / 2 m / 4 m at Chebyshev 1 / 3 / beyond, 520 m circle. Measured worker cost per chunk: about 7 / 2 / 1 ms.
- Section 4.3: the upload budget should be time-based (for example 2 ms per frame) or much larger during the loading screen; a fixed count of 2 per frame makes the first load take 4 s at 30 Hz. Call out that `WebGPURenderer` uploads on first draw, so the budget limits object creation, not GPU uploads; if spikes matter, pre-warm with `renderer.compileAsync` or by drawing new chunks once.
- Section 4.3: when sharing index buffers per LOD, call `setIndex(null)` before `dispose()`.
- Section 2.6: after `renderer.init()`, check the adapter (`isFallbackAdapter`) and recreate with `forceWebGL: true` if it is a fallback adapter; the SwiftShader WebGPU path renders nothing.
- Section 6: update the sign atlas per slot (sub-region upload) or use a smaller atlas; full re-upload is 2 to 5 ms per change. Consider not showing a sign board at all for plots without a label in range, or a texture-free board design.
- Section 3: confirmed ecctrl settings for 1.8 m: `capsuleRadius 0.35`, `capsuleHalfHeight 0.45`, default `floatHeight 0.2`. Heightfield data must be column-major `z + x * (segs + 1)`. Collider creation 0.2 ms per chunk, so no time-slicing needed.
- Section 5: near chunks do not need a separate pad mesh; the terrain material already marks pads as lawn. Pads as quads only for far rings.
- Section 9: add the headless WebGPU recipe (flags, `powerPreference`, `toDataURL` for screenshots, secure context) and note that headless Chromium paces at 30 Hz unless uncapped; measure `cpu`, `render()` and timestamp-query GPU time, not `dt`.

To 40 (worldgen and data):
- Section 3.2 / 7.4: macro cell 72 m (block pitch) instead of 64 m, so it divides the data chunk.
- Section 4.2: bake heights for every block inside the city mask, not only occupied ones, relax them together, and add an `occupied` flag to each block row (`[bx, bz, heightDm, occupied]`). The client fallback to natural height is then only needed where the city weight is close to 0.
- Section 4.3: roads should not modify city ground; multiplying the road weight by `(1 - cityWeight)` was enough. Simple MST lines without A* look acceptable in rolling hills; A* matters only for steep terrain and water.
- Section 5.2: replace the biome kernel with the nearest-relative form above (continuous everywhere).
- Section 1.5 rule 2: the lint must strip comments before matching (or exclude JSDoc), since the vendored file contains `/**`.
- Section 6: per-vertex dirt patches at 1 to 4 m spacing look blurry; patch detail should come from the shader (texture or noise threshold), with vertex weights only for large-scale mixing.
- Section 7.3: measured chunk sizes for this fixture: about 0.7 KB gzip average and 6.3 KB max per 288 m chunk without display names, plus 23 KB gzip for the macro raster of a 9.5 x 8 km world.

## Open problems

1. Safari/JSC determinism is still untested.
2. No numbers on a mid-range discrete GPU or on mobile; the integrated-GPU Firefox run (1.7 percent of flight frames over 33 ms) is the only weak-hardware data.
3. Occasional single main-thread stalls of 60 to 80 ms during flight on WebGPU (Chromium uncapped and Firefox): cause unknown.
4. City look: plots need variety and vegetation; blank sign boards and identical fences dominate at eye level.
5. Fence and sign colliders, grass, water, shadows and LOD hysteresis are not prototyped.

## Sources

- Code and raw results: `research/prototypes/terrain/` (`bench/results/*.json`).
- FastNoise Lite: https://github.com/Auburn/FastNoiseLite (commit 6ccfd79f2e153f1c3eb64ec4039cd4b61d0df785).
- three.js r187 source in `node_modules/three`: `src/renderers/common/Geometries.js` (dispose), `src/renderers/webgpu/utils/WebGPUTextureUtils.js` and `WebGPUTexturePassUtils.js` (array texture upload and mipmaps), `src/nodes/accessors/TextureNode.js` (`depth()`), `src/renderers/webgpu/WebGPUBackend.js` (adapter request, timestamps).
- ecctrl 2.0.2 README and `dist/character/Ecctrl.d.ts` (props and defaults).
- Rapier compat 0.19.2 (`ColliderDesc.heightfield`), layout checked with `castRay` in Node.
