# 30 - Game client rendering stack and performance

Status: research, 2026-12-09. Builds on `00-brief.md`. All versions were checked against the npm registry and GitHub on this date. Claims marked "(speculation)" were not measured.

## Summary of decisions

- Renderer: three.js `WebGPURenderer` (r187) with its automatic WebGL2 fallback. All custom shading in TSL. No GLSL, no `onBeforeCompile`, no `ShaderMaterial`.
- React binding: `@react-three/fiber` 9.8.2 (stable) with an async `gl` factory. Do not start on R3F v10 (beta.1, published 2026-12-05) because `@react-three/rapier` and therefore `ecctrl` do not support it yet. Plan a v10 migration once drei 11 and rapier 3 are stable; the change is small (see section 2.2).
- drei 10.7.9 only for renderer-agnostic helpers (`KeyboardControls`, `CameraControls`, `useGLTF`, `Html`, `Detailed`, `Instances`). Never its shader-based components.
- Post-processing: none in v1 except renderer MSAA and renderer tone mapping. If needed later, use three's own `RenderPipeline` with TSL nodes. `postprocessing` / `@react-three/postprocessing` do not work with `WebGPURenderer`.
- Character: `ecctrl` 2.0.2 + `@react-three/rapier` 2.2.0. Colliders only in the 3x3 chunks around the player (heightfield + simple primitives), created with the raw Rapier API. Hide the controller behind a small interface so it can be swapped for Rapier's built-in `KinematicCharacterController`.
- Terrain: fixed-size square chunks (64 m) on a grid, 3 discrete LOD rings, skirts to hide cracks, meshes built in a Web Worker pool with comlink and transferable typed arrays, added to the scene by an imperative chunk manager (not React state), with a per-frame upload budget. No clipmaps, no CDLOD, no terrain library.
- Many objects: per-chunk merged static geometry with vertex colors (one draw call per chunk for all props), built in the same worker. Grass as one instanced blade mesh per near chunk with TSL wind. Do not adopt InstancedMesh2 or BatchedMesh extensions in v1.
- Plot name signs: a pooled set of the N nearest labels (about 64), text drawn with Canvas 2D into a texture atlas, so any Unicode display name and emoji works. Not troika, not SDF/MSDF atlases, not thousands of DOM nodes.
- Minimap and fast travel: Leaflet with `CRS.Simple` showing baked raster tiles from R2. No second 3D camera.
- Tooling: Vite 8.4.2, React 19.3.1, TypeScript 7.0.2, zustand 5.1.0, vitest 5.1.2 (with browser mode for cross-engine determinism tests), stats-gl 4.2.3 and three's `Inspector` for profiling and debug parameters. No ECS. No leva, no r3f-perf.

## 1. Lessons from cancun (packages/game)

Read from `janis-me/cancun` (last push 2026-09-16): `package.json`, `world.tsx`, `chunk-utils.ts`, `terrain-chunk.tsx`, `chunk-colliders.tsx`, `asset-loader.ts`, `instanced-models.tsx`, `grass-field.tsx`, `noise.ts`, `post-processing.tsx`, `scene.tsx`.

Libraries used: three 0.186, R3F 9.7, drei 10.7.8, `@react-three/rapier` 2.2.0, `ecctrl` 2.0.2, `postprocessing` 6.39.5 + `@react-three/postprocessing` 3.1.1 (N8AO, SMAA, Bloom, Vignette, custom grading, ACES tone mapping), `r3f-perf` 7.2.3, `three-stdlib` (GLTFLoader), zustand 5, Vite 8, TypeScript 7, Biome. WebGLRenderer only.

Concrete weaknesses:

1. All world generation runs on the main thread, inside React render. `buildTerrain` (heights, normals, per-vertex weights for every biome), scatter decorations, city content and 40,000 grass blades per chunk are computed in `useMemo` during render. Any chunk mount is a main-thread stall. There is no Web Worker anywhere in the repo.
2. Chunk streaming is driven by React state from `useFrame`. `World` calls `setCenter` and `setMounted` every frame, rebuilds and sorts the desired list every frame (`desiredChunks` + `Math.hypot` sort), and mounts one chunk per frame. React reconciliation then becomes part of the streaming cost. Throttling "one chunk per frame" does not help when one chunk alone costs more than a frame.
3. LOD promotion rebuilds the mesh from scratch. A "far" chunk (16 segments) becoming "full" (64 segments) re-runs the full `buildTerrain`, again on the main thread.
4. Small view distance for the cost: 128 m chunks, full detail only within +-1 chunk, one far ring, so terrain ends at about 320 m. Exponential fog hides the edge. profile.garden needs 500 m.
5. Too many draw calls by construction. `InstancedModels` creates one `InstancedMesh` per (model URL, mesh part) per chunk. Draw calls scale with chunks x model parts. Culling is per chunk bounding sphere only.
6. Scene-graph hacks to fight per-frame cost: the chunk group overrides `updateMatrixWorld` with a no-op and freezes matrices. This shows the scene graph had too many objects, and it caused a "flash at origin" bug that needed a layout effect.
7. Asset loading is "load everything up front", without compression. About 240 files under `public/assets`, PNG textures up to 5.7 MB each (bark normal maps), no KTX2, no meshopt/Draco. The ground array texture is assembled on the main thread by drawing each 1024x1024 image to a 2D canvas and calling `getImageData` per layer.
8. Collider creation is time-sliced on the main thread (16 per frame via `requestAnimationFrame`) and trimesh colliders are built from render geometry, scaled per instance in JS. The good part worth keeping: all static colliders of a chunk sit on one fixed body created with the raw Rapier API, which avoids `@react-three/rapier` component overhead.
9. Physics stepping is frame-coupled. `<Physics timeStep="vary">` was needed because ecctrl 2 applies impulses once per rendered frame scaled by `world.timestep` (confirmed in `ecctrl/dist/src-*.js`: impulses in `useFrame`, `frameRateCorrection = 60 * world.timestep`). Physics behaviour then depends on frame rate.
10. Shaders are WebGL-only: terrain splatting via `onBeforeCompile` string replacement on `MeshStandardMaterial`, grass via `ShaderMaterial` GLSL. None of this ports to `WebGPURenderer`.
11. Non-deterministic world: `WORLD_SEED` is random per page load unless `?seed=` is set, and noise lives in the game package. profile.garden needs one shared `worldgen` package.
12. Heavy post stack (N8AO, SMAA, Bloom, grading) on WebGL `EffectComposer`, with `dpr={1}` fixed to stay within budget.
13. No tests.

What to carry over: one fixed Rapier body per chunk; halo heights for seam-free normals (central differences across chunk borders); colliders only near the player; deterministic per-chunk RNG seeded from chunk coordinates.

## 2. WebGPU in the three.js + R3F ecosystem

### 2.1 three.js

- `three` 0.187.0 (r187, 2026-10-30). Releases are monthly or so: r184 2026-04-16, r185 2026-07-01, r186 2026-09-24, r187 2026-10-30.
- `WebGPURenderer` is in `three/webgpu`; TSL in `three/tsl`. It falls back to a WebGL2 backend automatically when `navigator.gpu` is missing, and the same TSL materials compile to GLSL there. `forceWebGL: true` forces the fallback for testing.
- `three` and `three/webgpu` share `build/three.core.js` (checked in r187), so classes such as `Vector3` or `Mesh` are identical across both entries. Importing anything from `three` still pulls the WebGLRenderer into the bundle.
- Since r184, `WebGLRenderer` can also run node materials through `WebGLNodesHandler` (`three/addons/tsl/WebGLNodesHandler.js`, PR #32851). This is a migration aid, not a reason to stay on WebGLRenderer.
- Post-processing class: `PostProcessing` was renamed `RenderPipeline` in r183 (the old name warns). Available TSL effect nodes in `examples/jsm/tsl/display/`: `BloomNode`, `FXAANode`, `SMAANode`, `GTAONode`, `SSAONode`, `OutlineNode`, and more.
- Built-in profiler: `examples/jsm/inspector/Inspector.js` (`renderer.inspector = new Inspector()`), with Performance, Memory, Timeline, Viewer tabs and a `createParameters()` panel with `add`, `addFolder`, `addColor` (lil-gui-like).
- Known performance caveat: per-object overhead. Issue #30560 (open, updated 2026-09-15): 20,000 non-instanced meshes run about 4x slower than in WebGLRenderer, and on the WebGL2 fallback each render item uploads its own uniform group (a user measured +31% `render()` time and +80% GL calls on r186). Consequence for us: keep the number of render objects low (hundreds, not thousands). The chunk-merge strategy below is designed for this.
- r187 merges consecutive `BatchedMesh` draws that share a geometry range (#35259). On the WebGPU backend, a `BatchedMesh` still issues one `drawIndexed` per run of instances (checked in `WebGPUBackend.js`), because WebGPU has no multi-draw.

### 2.2 R3F

- Stable: `@react-three/fiber` 9.8.2. Peer: `react >=19 <19.4`, `three >=0.156`. WebGPU works through an async `gl` factory (`gl={async (props) => { const r = new WebGPURenderer(props); await r.init(); return r }}`) plus `extend(THREE)` from `three/webgpu` for node-material JSX. 9.8.0 made root configuration synchronous and gated on async renderers, which fixed StrictMode issues with WebGPU.
- Type gotcha (verified with `tsc` in a throwaway app): the documented augmentation `interface ThreeElements extends ThreeToJSXElements<typeof THREE> {}` fails with TS2320 on `pMREMGenerator` against `@types/three` 0.187. Working form:
  ```ts
  declare module "@react-three/fiber" {
    interface ThreeElements extends Omit<ThreeToJSXElements<typeof THREE>, "pMREMGenerator"> {}
  }
  ```
- Next: v10.0.0-beta.1 (2026-12-05, tag `beta`). The default `<Canvas>` renders with `WebGPURenderer` (with WebGL2 fallback); `WebGLRenderer` moved to `@react-three/fiber/legacy`; `state.gl` is deprecated in favour of `state.renderer`; TSL hooks (`useUniforms`, `useNodes`, `useLocalNodes`, `useRenderPipeline`) moved to `@react-three/tsl`; renderer is lazy-loaded so only one renderer ships. A GLSL `ShaderMaterial` on the default canvas renders as a blank default material with a dev warning.
- Why not v10 now: `@react-three/rapier` 2.2.0 declares `@react-three/fiber ^9.0.4`, and its 3.0 work (PRs #787 "r3f v10 stack", #788 "step physics in the r3f v10 scheduler") is unmerged. `ecctrl` 2.0.2 requires `@react-three/rapier >=2.2.0`. drei for v10 is 11.0.0-alpha.8.
- Migration cost v9 -> v10 later, if we write TSL from day one: replace the `gl` factory with the default `<Canvas>` (or `renderer={{...}}`), rename `gl` to `renderer` in hooks, drop the `extend`/augmentation block, move drei imports to v11. Small.

### 2.3 drei

- 10.7.9 (stable, for R3F 9) imports from `three`, so it does not know about node materials. Its shader-based helpers break on `WebGPURenderer`.
- drei 11 (alpha.8, 2026-12-03) splits code into `core` (renderer-agnostic), `webgpu` and `legacy`. Its tree is the best compatibility list. Legacy-only (GLSL) in v11, so broken on WebGPU in v10: `Text` (troika), `Stars`, `Sparkles`, `Trail`, `Line`, `Segments`, `Wireframe`, `shaderMaterial`, `MeshReflectorMaterial`, `MeshTransmissionMaterial`, `MeshDistortMaterial`, `MeshWobbleMaterial`, `MeshPortalMaterial`, `ContactShadows`, `AccumulativeShadows`, `SoftShadows`, `Caustics`, `Grid`, `SpotLight`, `GradientTexture`, `Effects`, `AsciiRenderer`, `Hud`, `RenderTexture`. Renderer-agnostic (core) and safe to use from drei 10: `KeyboardControls`, `CameraControls`, `PointerLockControls`, `useGLTF`, `useKTX2`, `useTexture`, `Html`, `Detailed`, `Instances`, `Merged`, `Billboard`, `Bounds`, `PerformanceMonitor`, `AdaptiveDpr`, `Preload`.
- `Text` on WebGPU in drei 11 is on an unmerged branch (`claude/v11-text-glyph`), built on `@pmndrs/glyph` 0.1.0 (published December 2026, fonts must be pre-baked to `.font.glb`, peer `react <19.3`). Not usable yet.

### 2.4 Post-processing

- `postprocessing` 6.39.6 and `@react-three/postprocessing` 3.2.2 are WebGLRenderer-only. Maintainer (issue #700, 2025-04): WebGPU "eventually", not the focus. The `postprocessing` 7 beta peers `three <0.184` and was last published 2026-02.
- Use three's `RenderPipeline` with TSL nodes if post is needed. With R3F 9, create it once and render it in a `useFrame` with priority 1 (which disables R3F's own render call). With R3F 10, `useRenderPipeline` in `@react-three/tsl` does this.
- For v1 (fixed lighting, stylized look) no post pass is needed: `antialias: true` gives 4x MSAA, `renderer.toneMapping = AgXToneMapping` or `ACESFilmicToneMapping` handles tone mapping, and baked vertex AO replaces SSAO. This saves a full-screen pass and a render target on weak GPUs.

### 2.5 Browser support (caniuse `webgpu.json`, updated 2026-12-07)

| Browser | WebGPU by default |
| --- | --- |
| Chrome / Edge desktop | Yes since 113 (Windows, macOS, ChromeOS). Linux: depends on hardware and drivers. |
| Chrome Android | Yes (158) |
| Samsung Internet | Yes since 24 |
| Firefox desktop | Partial: on by default only on Windows and on macOS 26+ Apple Silicon (164). Not on Linux. |
| Firefox Android | No (flag only) |
| Safari macOS | Partial: on by default only on macOS 26 Tahoe or later (Safari 26) |
| Safari iOS / iPadOS | Yes since 26.0 |

Global usage with full support: 86.7%, partial 3.3%. A WebGPU-only build would lock out Firefox on Linux and Android, Safari on macOS before 26, and older Android devices.

### 2.6 Recommendation: WebGPURenderer with WebGL2 fallback

- WebGPU-only: rejected. It buys nothing we need (we are not using compute-heavy features in v1) and loses at least 10% of users, including all Linux Firefox users.
- WebGLRenderer: rejected. three.js development is centred on `WebGPURenderer` and TSL; R3F v10 calls WebGLRenderer "legacy"; new libraries (InstancedMesh2 1.0, hello-terrain, drei 11 Text) target the node system. Starting on GLSL means a rewrite later.
- `WebGPURenderer` + automatic WebGL2 fallback: one code path (TSL), runs everywhere WebGL2 runs. Cost: per-object overhead (section 2.1), most visible on the WebGL2 fallback. Our design keeps render objects to a few hundred. Test the fallback in CI and by hand with `forceWebGL: true`.

## 3. Character control and physics

### 3.1 ecctrl

- `ecctrl` 2.0.2 (2026-09-06). Repo pmndrs/ecctrl, 826 stars, 53 open issues, last commit 2026-09-06 (2.0 rewrite released 2026-06). Single main author (ErdongChen-Andrew).
- Peers: `three >=0.184`, `@react-three/fiber >=9.4`, `@react-three/rapier >=2.2.0`, `react >=19.2.7`; `@react-three/drei` and `leva` are optional. Verified: installs with R3F 9.8.2 + drei 10.7.9 + rapier 2.2.0 with zero peer warnings, and a probe app with `Ecctrl` + `EcctrlCameraControls` on a `WebGPURenderer` canvas typechecks and builds with Vite 8.4.2. Not verified at runtime in a browser (no GPU browser available in this environment).
- `@react-three/rapier` 2.2.0 pins `@dimforge/rapier3d-compat` 0.19.2 (latest Rapier is 0.21.0). The compat build embeds WASM as base64: about 2.2 MB raw, 0.84 MB gzipped.
- Subpath exports: `ecctrl`, `ecctrl/camera` (`EcctrlCameraControls`, a wrapper around drei `CameraControls`), `ecctrl/animation`, `ecctrl/input` (DOM joystick and buttons for touch), `ecctrl/time`, `ecctrl/vehicle`, `ecctrl/gravity`.
- First/third person: 2.x has no explicit first-person mode. Toggle by setting the `CameraControls` distance to a minimum (for example `minDistance = maxDistance = 0.01`) and hiding the character model (layers or `visible=false`), then back. Needs a small prototype to tune.
- Known issues: frame-coupled impulses (section 1, item 9) so use `timeStep="vary"`; open issues include "Sloped map constant sliding and no jumping" (#139) and sleeping-body gravity (#148).

### 3.2 Alternatives

- Rapier's own `KinematicCharacterController` (`world.createCharacterController(offset)`, in `@dimforge/rapier3d-compat`). Handles slopes, step-up, snap-to-ground and sliding along walls, is deterministic and stepped with the physics. You write input, camera and animation yourself (about 150 lines). This is the fallback if ecctrl's floating dynamic body misbehaves.
- `bvhecctrl` 0.0.18 (pmndrs/BVHEcctrl): no physics engine, `three-mesh-bvh` based, 145 stars, last commit 2025-08-14, depends on `three-mesh-bvh ^0.9` (current is 0.10.0). Stale. Not recommended.
- Heightfield sampling without physics: since `worldgen` already gives `height(x, z)` on the CPU, a controller could set `y = height(x, z)` and collide against plot fences as 2D segments. Cheapest at runtime, but it is custom code and grows (slopes, steps, trees, signs, jumping). It contradicts the "reuse, do not invent" goal.

### 3.3 Is full physics needed?

Strictly no: v1 is walking through static scenery. But Rapier with a few hundred static colliders near the player is cheap, gives correct collision with fences, trees and signs for free, and ecctrl gives camera, animation states and touch input. Recommendation: keep Rapier and ecctrl, with these rules:

- Colliders only for the 3x3 chunks around the player (64 m chunks, so 192 m x 192 m). The view distance does not matter for physics.
- Per chunk: one fixed rigid body, one heightfield collider (`ColliderDesc.heightfield(nrows, ncols, heights, scale, HeightFieldFlags.FIX_INTERNAL_EDGES)`, heights column-major, `(nrows+1)*(ncols+1)` values) built from the same LOD0 height grid as the render mesh, plus cuboids for fence segments and signs and capsules/cylinders for trees. No trimesh colliders.
- Collider descriptors (heights + primitive list) come from the chunk worker; the main thread only calls `world.createCollider`. Rapier 0.18+ has an incremental broad-phase BVH, so adding and removing colliders no longer rebuilds the acceleration structure each step. Creation cost for a 65x65 heightfield plus about 200 primitives is expected to be well below 1 ms (speculation; measure with `world.profilerEnabled`).
- Teleport and spawn: put the body to sleep or set it kinematic, move it to `worldgen.height(x, z) + 1`, wait until the destination chunk colliders exist, then release. This avoids cancun's falling-through-ground class of bugs.
- Keep a `PlayerController` interface (`position`, `teleport(x, z)`, `setFirstPerson(bool)`) so ecctrl can be replaced by Rapier KCC without touching the rest.

## 4. Terrain rendering and chunk streaming

### 4.1 Existing libraries and examples

| Project | What it is | Fit |
| --- | --- | --- |
| `@hello-terrain/three` 0.0.0-alpha.15 (+ `@hello-terrain/react`), kenjinp/hello-terrain | Quadtree LOD terrain, TSL elevation nodes, compute stages, R3F 10 support (2026-10-31). 44 stars, one maintainer. | Elevation is a GPU (TSL) function. Our gameplay heights must come from CPU `worldgen`. Alpha. Not recommended for v1; worth watching. |
| three.js `webgpu_tsl_procedural_terrain` | Single mesh, GPU noise displacement in TSL | Shows TSL terrain shading and normal reconstruction. Heights on GPU, so not our model. |
| `@takram/three-geospatial` 0.9.1 | Ellipsoid/geospatial helpers, atmosphere, 3D Tiles integration | Earth-scale geospatial. Not relevant. |
| `3d-tiles-renderer` 0.5.4 | 3D Tiles streaming with LOD | Would require baking terrain to 3D Tiles; our terrain is computed client-side. Overkill. |
| Bruno Simon folio-2025 (MIT) | Shipped game on `three/webgpu` + TSL + raw Rapier 0.19 | Good reference for TSL grass, water and materials. Terrain is a single small area, not streaming. |
| SimonDev quadtree terrain tutorials | Educational quadtree LOD code | Not a maintained library. |
| THREE.Terrain, three-geo, geo-three | Old or geographic | Not suitable. |

There is no maintained, widely used chunked-terrain library for R3F that takes CPU heights. Build the small chunk manager described below; it is a well-known pattern, not an invention.

### 4.2 Chunk grid with LOD rings vs clipmaps

Clipmaps and CDLOD shine when the view distance is many kilometres and heights live in a GPU texture. Our case: 500 m view, then fog, heights must be computed on the CPU for determinism and collision. With a CPU heightfield, clipmaps would need a toroidally updated height texture plus vertex texture fetch, and morphing; more code, harder to debug, and the physics heightfield is a separate path anyway.

Vertex budget for a fixed chunk grid (64 m chunks, square view of +-512 m = 16 x 16 = 256 chunks):

| Ring (Chebyshev distance) | Chunks | Grid spacing | Vertices per chunk (+skirt) | Vertices |
| --- | --- | --- | --- | --- |
| LOD0: within +-128 m | 16 | 1 m | 65 x 65 = 4,225 | 68 k |
| LOD1: to +-256 m | 48 | 2 m | 33 x 33 = 1,089 | 52 k |
| LOD2: to +-512 m | 192 | 4 m | 17 x 17 = 289 | 55 k |

About 175 k vertices and 350 k triangles total, which is trivial for a mid-range GPU, and 256 terrain draw calls. Even a uniform 2 m grid everywhere (262 k vertices) would work; the rings mostly save worker time and memory.

Recommendation:

- Chunk size 64 m. Plots, paths and flattening must align to the 1 m LOD0 grid (coordinate with the worldgen doc).
- LOD per chunk from Chebyshev distance to the player's chunk, with hysteresis (switch down only after moving half a chunk further) to avoid flicker.
- Cracks: add a skirt (one row of vertices pushed down a few metres) around each chunk. Simplest robust fix, no stitching between neighbour levels.
- Normals: compute from a 1-vertex halo of heights (as cancun did) so edges match across chunks of the same level.
- Look: vertex colors for biome and plot ground (plot ground color baked into the terrain vertex color costs nothing), `flatShading: true` on a `MeshLambertNodeMaterial` or `MeshStandardNodeMaterial` (node builder honours `material.flatShading`), plus cheap TSL detail noise (`mx_noise_float` on `positionWorld.xz`) for procedural grass/dirt/stone/path variation. No texture downloads.
- Fog: `scene.fog = new Fog(color, 300, 500)` works on `WebGPURenderer`. Set camera `far` to about 600 m.
- Precision: a 1M-plot world is roughly 20 km x 20 km (speculation; depends on layout). Centre the world at the origin. Float32 spacing at 10 km is about 1 mm, which is fine for rendering and Rapier. A floating origin is not needed in v1.
- Shadows: one directional light whose shadow camera follows the player and covers about 150 m; fixed lighting means AO can be baked into vertex colors. `CSMShadowNode` exists for WebGPU if one map is not enough.

### 4.3 Generating chunks in workers without frame drops

- Worker pool: `min(4, navigator.hardwareConcurrency - 1)` module workers (`new Worker(new URL("./chunk.worker.ts", import.meta.url), { type: "module" })`, native in Vite), each wrapped with `comlink` 4.4.2. Verified: a comlink worker that returns `Comlink.transfer({ positions }, [positions.buffer])` builds with Vite 8.4.2 into its own chunk.
- The worker imports `worldgen` (pure TypeScript, no three, no DOM) and the baked plot data for the chunk (fetched by the worker from R2, so parsing also stays off the main thread). It returns one transferable payload per chunk: positions, normals, colors (`Uint8Array`, normalized), heights for the collider, the merged prop geometry, grass instance data, collider primitives and plot metadata for labels and picking.
- Index buffers per LOD level are identical for every chunk: build them once on the main thread and share them.
- Main thread chunk manager: a plain class outside React, owned by one `<World>` component that holds a `Group`. Each frame: compute the wanted set only when the player crosses a chunk border; cancel requests that are no longer wanted; keep the old mesh until its replacement arrives (no holes); add at most 2 to 4 new geometries per frame (each upload is small; tune with the profiler); dispose geometries that left the set; keep a small LRU of recently dropped chunks.
- Prioritize requests nearest first, LOD0 and colliders before far rings.
- Loading screen: request the 3x3 LOD0 ring plus colliders first, then show the world; far rings fill in behind the fog.
- Determinism: JavaScript's `Math.sin`, `Math.exp`, `Math.pow` and similar are implementation-approximated in the spec and can differ between engines. Gameplay-relevant worldgen should use only `+ - * /`, `Math.sqrt`, `Math.floor`, `Math.fround` and integer hashing (worldgen doc to confirm). Test it with golden hashes in Chromium, Firefox and WebKit (section 9).

## 5. Many objects: plots, fences, signs, trees, rocks, grass

| Option | Version | WebGPURenderer | Notes |
| --- | --- | --- | --- |
| three `InstancedMesh` | r187 | Yes | One draw per mesh; whole-mesh culling only. |
| three `BatchedMesh` | r187 | Yes | Per-instance culling and sorting; on WebGPU one `drawIndexed` per run of same-geometry instances. |
| `@three.ez/instanced-mesh` (InstancedMesh2) | 0.3.16 stable; 1.0.0-beta.1 (2026-11-04) | 0.3.x: no (uses `onBeforeCompile`). 1.0 beta: yes, WebGPU and WebGL2 fallback | 1.0 peers `three >=0.186.0 <0.187.0` (does not accept r187), ESM only, requires `prepareInstancedRenderer(renderer)` which patches the renderer. Per-instance BVH frustum culling, LOD, shadow LOD. 488 stars, active. |
| `@three.ez/batched-mesh-extensions` | 0.0.12 (2026-06) | Yes via `build/webgpu.js` entry, but per-instance uniforms are WebGLRenderer-only | BVH culling and LOD for `BatchedMesh`. |
| drei `Instances` / `Merged` | drei 10.7.9 | Yes (core in drei 11) | Declarative wrappers over `InstancedMesh`. React component per instance does not scale to tens of thousands. |
| drei `Detailed` | drei 10.7.9 | Yes | A `THREE.LOD` per object. Fine for a few landmarks, wrong for 20,000 objects. |

Recommendation for 2,000 to 20,000 visible plots plus vegetation:

- Everything static in a chunk (fence segments, sign posts and boards, rocks, low-poly trees, path borders) is merged by the worker into one `BufferGeometry` per chunk with vertex colors, drawn with one shared flat-shaded node material. Draw calls: one per chunk with props. Culling: per chunk (64 m is fine-grained enough). This keeps render objects in the hundreds, which is what `WebGPURenderer` handles best (issue #30560).
- Prop detail by ring: LOD0 chunks full props; LOD1 chunks simplified props (fences as single boxes, trees as low-poly cones, no signs); LOD2 chunks only trees as very low-poly shapes, plots visible only as terrain color. Estimate (speculation): 20,000 plots x about 100 triangles for nearby fences would be 2 M triangles, which is why far rings must drop them.
- Grass: one blade geometry instanced per LOD0 chunk (positions, rotation, scale and color from the worker, density from biome and plot masks), wind and distance fade in a TSL vertex node, max radius about 60 to 80 m. Reference implementation for the TSL side: Bruno Simon's folio-2025 `Grass.js` (MIT), which builds blades from `vertexIndex` in TSL.
- Do not use InstancedMesh2 in v1: the beta pins three r186 and patches the renderer. Revisit when 1.0 is stable if per-instance culling or GPU culling (on its roadmap) becomes necessary.
- Picking (hover or click a plot): do not raycast meshes. Raycast the terrain (or intersect the camera ray with the plot ground plane), convert to world `x, z`, and look up the plot in the chunk's plot table.

## 6. Plot name signs

- `troika-three-text` 0.54.0 (2026-11-25) has no WebGPU support in a release. PR #393 ("WebGPURenderer support via `troika-three-text/webgpu`") is open since 2026-09-28 and unmerged. drei's `Text` is troika, so it is legacy-only.
- `@pmndrs/glyph` 0.1.0 (drei 11's future `Text`): MSDF, fonts pre-baked to a fixed Unicode range, peer `react <19.3`, brand new.
- SDF/MSDF atlases in general need the character set up front. Display names contain any script and emoji, so a baked atlas either misses glyphs or becomes huge.
- `HTMLTexture` exists in three r187 but relies on an experimental HTML-in-canvas browser feature. Not viable.

Recommendation: a pooled set of the N nearest labels (N about 64, within about 60 m; text is unreadable further away at 1080p).

- The sign board mesh is part of the merged chunk props, so all signs exist everywhere. Only the text is pooled.
- One `CanvasTexture` atlas (for example 2048 x 2048 with 64 slots of 256 x 64). When a plot enters the nearest set, draw its display name (and handle) with Canvas 2D `fillText` into a free slot and update that region. The browser handles font fallback, every script and emoji.
- Draw the text as one `InstancedMesh` of quads (per-instance slot UV offset as an instanced attribute, read in a TSL `colorNode`), placed on the sign boards, with distance fade. One draw call.
- Update the nearest set a few times per second, not every frame.
- HTML (`drei Html` or plain DOM) is for the one focused or hovered plot's info card (avatar, bio, live metadata), not for world labels: DOM labels are not occluded by terrain and cost layout work per label.

## 7. Grass, water and the stylized look

- No maintained library for TSL grass exists. GitHub search found only small demos (for example `matthew-kissinger/threejs-field-grass`, 7 stars). Follow the instanced-per-chunk approach in section 5 and take TSL patterns from Bruno Simon's folio-2025 (`sources/Game/World/Grass.js`, `Water.js`) and three's examples.
- Water: a flat plane per water body or per chunk at water level, `MeshStandardNodeMaterial` with a colour from depth (TSL `viewportDepthTexture` vs fragment depth, as in three's `webgpu_backdrop_water`) and a scrolling noise for ripples and shore foam. three's `WaterMesh` (`examples/jsm/objects/WaterMesh.js`, node-based) and `webgpu_ocean` are realistic, not stylized; use them only as reference.
- Low-poly look (Valheim-like): vertex colors, `flatShading: true`, `MeshLambertNodeMaterial` (cheaper) or `MeshStandardNodeMaterial` with high roughness, one directional light plus hemisphere light, fog, AgX or ACES tone mapping. Procedural detail via TSL noise instead of textures, which matches the brief's "generated textures".
- Sky: `SkyMesh` (`examples/jsm/objects/SkyMesh.js`, node version) or a gradient background. drei 11 points WebGPU skies to `@pmndrs/sky` 0.6.0. A fixed gradient is enough for v1.

## 8. Minimap and fast travel

Options:

- Second 3D camera (render-to-texture top view): costs an extra scene render, shows only loaded chunks, and cannot show the whole world for search. Rejected.
- MapLibre GL 6.21.0: Web Mercator only. A non-geographic world can be faked as tiles near latitude 0, but coordinates are distorted and the library is large (30 MB unpacked). Not a fit.
- deck.gl 9.4.2: `OrthographicView` with `TileLayer` supports non-geographic tiles, but it is a second WebGL context and a large dependency for a simple map.
- OpenLayers 10.11.0: custom `Projection` with `units: "pixels"` and a `TileGrid` supports this well. Solid, but heavier than needed.
- Leaflet: `CRS.Simple` is designed for flat game and image maps. `leaflet` 1.9.4 (stable, last release 2023, still maintained) or 2.0.0-beta.6 (2026-12-03, ESM, typed). `react-leaflet` 5.0.0 supports React 19 and Leaflet 1.9.

Recommendation: Leaflet 1.9.4 + `@types/leaflet` 1.9.23 with `CRS.Simple` (move to 2.0 once it is final).

- The bake renders a top-down raster tile pyramid (`{z}/{x}/{y}.webp`) of terrain colour, water, paths, plot outlines and city or neighbourhood labels, uploaded to R2 under the snapshot version. A tile layer with a `transformation` maps world metres to map coordinates.
- Full-screen map overlay: pan and zoom, click -> map coordinates -> world `x, z` -> plot lookup (fetch the plot table for that tile or chunk) -> "teleport here". Search results from the search index -> `flyTo` + marker -> teleport.
- Corner minimap: a second, non-interactive Leaflet map using the same tiles, re-centred on the player at about 10 Hz with `animate: false`, plus a player arrow marker. No extra 3D rendering.
- Do not put 1M plots as Leaflet markers. Plots are pixels in the tiles; only the player, search hits and a few points of interest are markers.

## 9. Tooling

- Vite 8.4.2 (Rolldown-based), `@vitejs/plugin-react` 6.3.1, React 19.3.1, TypeScript 7.0.2, `@types/react` 19.3.3, Biome 2.6.10 (as in cancun), pnpm 12. A probe app with this stack built in about 0.5 s. Its single bundle was 4.2 MB raw, 1.38 MB gzip, including the Rapier WASM (about 0.84 MB gzip), so lazy-load the game route and keep the landing page separate.
- Profiling on WebGPU: `stats-gl` 4.2.3 (FPS, CPU and GPU timing, WebGPU timestamp queries) and three's `Inspector` (dev only). `r3f-perf` 7.2.3 (last release 2024-11, depends on drei 9, WebGL queries) is not usable. `r3f-webgpu-perf` 0.1.4 is a small single-maintainer package; not needed.
- Debug UI: `renderer.inspector.createParameters()` from three's `Inspector`, which avoids an extra dependency. `leva` 0.10.1 (2025-10, depends on zustand 3 and stitches) still works with React 19 but is optional; `tweakpane` 4.0.5 and `lil-gui` 0.21.0 are alternatives. Do not ship a debug UI in production builds.
- State: `zustand` 5.1.0 for UI and game state (player position for the minimap, selected plot, settings). Per-frame data (chunk meshes, player transform) stays in refs and plain classes, not in React state. No ECS: `koota` 0.6.6 is fine but adds a concept v1 does not need.
- Tests: `vitest` 5.1.2 for `worldgen` and chunk building (golden hashes of height grids and plot placement). Use vitest browser mode (`@vitest/browser` 5.1.2 with the Playwright provider, `@playwright/test` 1.65.2) to run the same determinism tests in Chromium, Firefox and WebKit, since cross-engine float differences are the main determinism risk. `@react-three/test-renderer` adds little for this project.
- Monorepo layout (pnpm workspaces): `packages/worldgen` (pure TS, no three, no DOM; used by bake and game worker), `packages/world-format` (snapshot types and binary decoders), `apps/game` (Vite, R3F, workers), `tools/bake` (TypeScript gathering plus a uv Python project for ML and layout). Other research docs own the details.

## Recommended stack

| Purpose | Package | Version |
| --- | --- | --- |
| Renderer | `three` (use `three/webgpu`, `three/tsl`) | 0.187.0 |
| Types | `@types/three` | 0.187.0 |
| React | `react`, `react-dom` | 19.3.1 |
| R3F | `@react-three/fiber` | 9.8.2 |
| Helpers (renderer-agnostic parts only) | `@react-three/drei` | 10.7.9 |
| Physics | `@react-three/rapier` (bundles `@dimforge/rapier3d-compat` 0.19.2) | 2.2.0 |
| Character controller | `ecctrl` | 2.0.2 |
| Workers | `comlink` | 4.4.2 |
| State | `zustand` | 5.1.0 |
| Map overlay | `leaflet` + `@types/leaflet` | 1.9.4 + 1.9.23 |
| Profiler | `stats-gl` (plus three `Inspector` from `three/addons`) | 4.2.3 |
| Build | `vite`, `@vitejs/plugin-react` | 8.4.2, 6.3.1 |
| Language | `typescript` | 7.0.2 |
| Tests | `vitest`, `@vitest/browser`, `@playwright/test` | 5.1.2, 5.1.2, 1.65.2 |
| Lint/format | `@biomejs/biome` | 2.6.10 |

Explicitly not used in v1: `postprocessing`, `@react-three/postprocessing`, `troika-three-text` / drei `Text`, `r3f-perf`, `@three.ez/instanced-mesh`, `@three.ez/batched-mesh-extensions`, `bvhecctrl`, `@hello-terrain/three`, `three-stdlib`, `leva` (optional for dev).

Verified in a throwaway folder: the table's packages install together with no peer-dependency warnings; a probe app (WebGPURenderer canvas, node material with flat shading and TSL noise, fog, `Physics` + `Ecctrl` + `EcctrlCameraControls`, comlink worker) typechecks with TypeScript 7.0.2 and builds with Vite 8.4.2. Not verified: running it in a browser.

## Risks

1. `WebGPURenderer` per-object overhead, worse on the WebGL2 fallback (three #30560). Mitigation: merged per-chunk geometry, a few hundred render objects. Measure on a fallback browser (Firefox on Linux) early.
2. R3F v10 migration timing. If v10 goes stable and rapier 3 follows, staying on v9 means using a maintenance branch. Mitigation: TSL-only code and `state.renderer`-style access keep the migration small.
3. ecctrl: single maintainer, frame-coupled impulses (`timeStep="vary"`), open issues on slopes. Mitigation: `PlayerController` interface; Rapier `KinematicCharacterController` as the fallback.
4. `@react-three/rapier` 2.2.0 pins an older Rapier (0.19.2) and the 3.0 rewrite is in progress; its API may change.
5. Cross-engine floating-point differences in `worldgen` would break "same world for everyone" and collision. Mitigation: restricted math plus multi-engine golden tests.
6. First-person toggle with `EcctrlCameraControls` is not a documented feature; needs a prototype.
7. Plot text: Canvas-2D atlas labels are a small piece of custom code (about 150 lines). The off-the-shelf options (troika WebGPU PR, drei 11 glyph Text) are not released yet.
8. WebGPU on macOS before 26 and Firefox Linux runs on the fallback; GPU-heavy additions (GPU culling, compute grass) would only help part of the audience.
9. Bundle size: three (both renderers on R3F 9) + Rapier WASM + React is about 1.4 MB gzip before game code. Lazy-load the game.
10. View distance and density targets are estimates; plot density from the layout doc may change the prop triangle budget in section 5.

## Open questions for the project owner

- Is jumping or any physical interaction planned? If not, a no-physics height-sampling controller would drop about 0.84 MB of WASM, at the cost of custom collision code.
- Plot size and spacing in metres (drives chunk size, LOD0 grid spacing and prop budgets).
- Should plot signs show only the display name, or also the handle and avatar? Avatars would need a fetch and an image atlas.
- Is a mobile/touch control scheme in v1 scope (ecctrl `Joystick`), or only desktop?

## Sources

- janis-me/cancun, packages/game (package.json and source files listed in section 1): https://github.com/janis-me/cancun
- npm registry metadata (`npm view`) for every package and version named above, queried 2026-12-09.
- R3F v10.0.0-beta.1 and v10.0.0-alpha.6 release notes: https://github.com/pmndrs/react-three-fiber/releases
- R3F v10 WebGPU overview: https://github.com/pmndrs/react-three-fiber/blob/v10/docs/webgpu/overview.mdx
- R3F v10 migration guide: https://github.com/pmndrs/react-three-fiber/blob/v10/docs/migration/v10.mdx
- R3F v9 migration guide (WebGPU section): https://github.com/pmndrs/react-three-fiber/blob/master/docs/tutorials/v9-migration-guide.mdx
- R3F v9.8.0 release notes: https://github.com/pmndrs/react-three-fiber/releases/tag/v9.8.0
- drei v11.0.0-alpha.8 release and `alpha` branch tree: https://github.com/pmndrs/drei/releases/tag/v11.0.0-alpha.8
- drei Text docs on branch `claude/v11-text-glyph`: https://github.com/pmndrs/drei/blob/claude/v11-text-glyph/docs/abstractions/text.mdx
- three.js r184 and r187 release notes: https://github.com/mrdoob/three.js/releases
- three.js issue #30185 (node materials in WebGLRenderer): https://github.com/mrdoob/three.js/issues/30185
- three.js issue #30560 (WebGPURenderer per-object UBO overhead): https://github.com/mrdoob/three.js/issues/30560
- three.js r187 source: `src/renderers/webgpu/WebGPUBackend.js`, `src/renderers/common/PostProcessing.js`, `src/nodes/core/NodeBuilder.js`, `examples/jsm/inspector/`, `examples/webgpu_tsl_procedural_terrain.html`
- caniuse WebGPU data: https://github.com/Fyrd/caniuse/blob/main/features-json/webgpu.json
- pmndrs/postprocessing issue #700: https://github.com/pmndrs/postprocessing/issues/700
- ecctrl README and API reference: https://github.com/pmndrs/ecctrl
- BVHEcctrl: https://github.com/pmndrs/BVHEcctrl
- react-three-rapier PRs #787, #788: https://github.com/pmndrs/react-three-rapier/pulls
- rapier.js changelog: https://github.com/dimforge/rapier.js/blob/master/CHANGELOG.md
- troika issue #359 and PR #393: https://github.com/protectwise/troika/issues/359, https://github.com/protectwise/troika/pull/393
- InstancedMesh2 README, BREAKING-CHANGES.md (1.0.0-beta.1) and issue #40: https://github.com/agargaro/instanced-mesh
- batched-mesh-extensions README: https://github.com/agargaro/batched-mesh-extensions
- hello-terrain: https://github.com/kenjinp/hello-terrain
- Bruno Simon folio-2025: https://github.com/brunosimon/folio-2025
- Leaflet changelog (2.0.0-beta.6): https://github.com/Leaflet/Leaflet/blob/main/CHANGELOG.md
- stats-gl README: https://github.com/RenaudRohlinger/stats-gl
