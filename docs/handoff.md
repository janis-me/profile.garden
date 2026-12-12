# Handoff

State of the `feat/initial-setup` branch as of 2026-12-12, and what comes next. Architecture and decisions live in
`docs/architecture.md`; this file only tracks progress.

## Done

- **Monorepo and toolchain.** pnpm workspace with `apps/game`, `packages/core`, `packages/worldgen`,
  `packages/assets` and `packages/map` (pnpm package plus uv project). TypeScript 7, Biome, knip, ruff, Vitest, pytest.
  `pnpm typecheck`, `pnpm lint` and `pnpm test` (67 TypeScript tests, 9 Python tests) pass.
- **Map bake (`packages/map`).** All layers ported from the research prototypes: source (HF follow graph),
  eligibility, consent, similarity, grouping, arrangement, placement, naming cards, export, and the TypeScript bake.
  Every layer has a fake in `fakes.py`; the fake-only build passes validation, bakes and loads in the game
  (`pnpm --filter @profile-garden/map fixture`). The full bake (2.43M accounts) runs in about one hour; the snapshot
  step takes about 9 s.
- **World generation (`packages/worldgen`).** Deterministic terrain, biomes, streets and lots, fields, ground and
  features. The golden hash matches in Node, Chromium and Firefox (`test:browser`).
- **Game (`apps/game`).** Chunk streaming in a worker pool with one merged mesh per chunk, fly and walk modes (ecctrl
  and Rapier), live name signs from the public AppView, spawn by `?at=<handle>`, search and teleport (`/`), URL
  settings, a player-state object ready for remote players.
- **Assets.** Each of the 16 feature kinds is an R3F component in `apps/game/src/assets`. `TemplateBaker` renders them
  once at startup and turns them into templates that the workers stamp into chunk meshes.
- **Docs.** `AGENTS.md` and `docs/architecture.md` describe the current state. The backend (Node, hono, oRPC) is
  decided but not built.

## Left to do on this branch

The branch stays open until the base setup is one we are happy with.

1. **Commit.** Nothing is committed yet; the whole tree is untracked on top of an empty initial commit. Split it into a
   few reviewable commits (toolchain, core, worldgen, assets, map, game, docs). No pull request exists on GitHub yet.
2. **Code review.** A full review of the branch has not happened. Focus areas: `ChunkManager` (streaming, worker
   pool, collider lifecycle), `TemplateBaker`, the bake (`packages/map/src/bake`), and the layer contracts in
   `build.py`.
3. **Architecture decisions to settle before the art work:**
   - How textures reach merged chunk meshes. Today templates keep only triangles and vertex colours (see below), so
     textured assets need UVs plus a texture atlas or texture array index in the stamped vertex data.
   - The second render path for animated or interactive objects near the player (plot customizations, wind on
     plants, doors), as described in `docs/architecture.md`.
4. **Gaps from the port:**
   - WebKit/Safari golden hash: WebKit does not start on the dev machine (NixOS library paths).
   - The prototype's benchmark harness is not ported, so there is no repeatable performance number yet.

## Current look

- Lighting: one hemisphere light and one directional light, no shadows, linear fog in the sky colour, no
  post-processing (`apps/game/src/app/App.tsx`).
- Terrain: `MeshLambertNodeMaterial` with a TSL splat of four ground layers (grass, dirt, stone, path) by per-vertex
  weights, triplanar stone, a per-vertex biome tint and large-scale noise against tiling
  (`apps/game/src/world/materials.ts`). The layers are 256 px and generated in a worker at load time, so the game
  ships no texture files (`groundTextures.worker.ts`).
- Props: flat-shaded vertex colours, one material for all stamped assets.
- Water: one flat transparent plane.

## Next: look, shaders and assets

Target: low-poly but realistic in light and atmosphere, in the direction of Valheim or Minecraft with shader packs.
The constraint that shapes everything: chunks are merged meshes with about one draw call each, and `WebGPURenderer`
has a high cost per object. So assets should share one material and one texture atlas or texture array, and anything
per-object (wind, animation) must be done in the vertex shader from vertex attributes, not with separate objects.

### Research summary (2026-12-12)

The full report with tables and sources is in `docs/research/90-art-sources.md`. Licenses were checked on the source
pages unless the report marks them as unverified.

Models, all CC0 unless noted:

- Quaternius: Stylized Nature MegaKit (116 models: trees, plants, flowers, rocks) and Medieval Village MegaKit (304
  modular pieces), glTF. Other Quaternius packs are CC0 or "QAL" (no resale); check the license file in each download.
- KayKit Forest Nature Pack: one shared gradient atlas that still works at 128 px, so it fits one-draw-call chunks well.
- Kenney Nature Kit (330 assets) and Fantasy Town Kit (160): simple, slightly toy-like; good for fences and props.
- Poly Pizza and Sketchfab: license per model, check each one. Poly Haven models are photoreal and do not fit.
- Synty: not usable in a public repo; its EULA forbids sharing the source files outside the team.

Textures:

- ambientCG (2,062 materials) and Poly Haven (875 textures), both CC0 and photoreal: downscale to 64-128 px and reduce
  the palette for terrain (grass, dirt, gravel, rock, snow, paving).
- Screaming Brain "Tiny Texture Pack" (CC0, 125 textures at 128-512 px): brick, wood, tile, roof, grass for buildings.
- Kenney Voxel Pack (CC0, 128 px) for a Minecraft-like tile look.

Shader references (three.js WebGPU and TSL):

- Official examples: `webgpu_shadowmap_csm` (`CSMShadowNode`, cascaded sun shadows), `webgpu_fog_height`,
  `webgpu_custom_fog_scattering`, `webgpu_sky`, `webgpu_water`, `webgpu_materials_toon`, `webgpu_textures_2d-array`,
  `webgpu_postprocessing_ao`. TSL has `triplanarTexture` built in.
- Bruno Simon's folio-2025 (MIT, WebGPU and TSL): `Grass.js`, `Wind.js`, `Foliage.js`, `Fog.js`, `Water.js`. The best
  reference for wind-animated grass in TSL.
- takram three-geospatial (MIT): physically based sky, probably more than we need.

Tools for own assets: Blockbench (pixel-textured blocky models, glTF export), Blender (shared atlas, AO baked to vertex
colours), Material Maker (procedural textures).

How Valheim gets its look: the style was a practical choice so one artist could make everything. Low-res textures are
deliberate. Most of the mood comes from strong sun light, heavy fog, depth of field, weather and particles. No official
breakdown exists. For us that suggests, in order of effect:

1. Cascaded sun shadows (`CSMShadowNode`) and height fog matched to the sky colour.
2. Nearest-filtered 32-128 px textures in one texture array, per-vertex colour variation and baked AO.
3. Wind sway in `positionNode`, driven by a per-vertex weight in the template.
4. Post-processing: bloom and a colour grade, then depth of field if it stays cheap.

Recommended start: Quaternius MegaKits plus KayKit Forest for models, ambientCG downscaled plus the Tiny Texture Pack
for textures. Keep a `CREDITS.md` for any CC-BY asset, and avoid CC-BY-SA and NC licenses.

Open question for the import path: our assets are R3F components today. Imported glTF models can stay components
(drei `useGLTF` inside the component), as long as `TemplateBaker` learns to keep UVs and a texture layer index.

## v1 roadmap (after the base setup)

1. Run the `consent` exclusion and re-bake before anything goes public.
2. Group names and city labels, in the world and in the HUD.
3. Minimap with Leaflet over baked image tiles, with click-to-travel.
4. Performance and reach: a low quality preset, gzip for snapshot files, cold start on a slow connection, touch
   controls, a test on a weak GPU.
5. Release basics: snapshot hosting and the `latest.json` pointer, credit for the follow-graph dataset (CC BY 4.0), an
   opt-out page.
6. After v1: the backend for per-chunk plot content and multiplayer.
