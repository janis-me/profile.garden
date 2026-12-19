# Handoff

State of the `feat/initial-setup` branch and what comes next. Architecture and decisions live in
`docs/architecture.md`; this file only tracks progress.

## Done

- **Monorepo and toolchain.** pnpm workspace with `apps/game`, `packages/core`, `packages/worldgen`,
  `packages/assets` and `packages/map` (pnpm package plus uv project). TypeScript 7, Biome, knip, ruff,
  Vitest, pytest. `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.
- **Map bake (`packages/map`).** All layers ported from the research prototypes: source (HF follow graph),
  eligibility, consent, similarity, grouping, arrangement, placement, naming cards, export, and the TypeScript bake.
  Every layer has a fake in `fakes.py`; the fake-only build passes validation, bakes and loads in the game
  (`pnpm --filter @profile-garden/map fixture`). The full bake (2.43M accounts) runs in about one hour; the snapshot
  step takes about 9 s.
- **World generation (`packages/worldgen`, `WORLDGEN_VERSION` 1.4.0).** Deterministic terrain, biomes, streets and
  lots, fields, ground and features. The golden hash matches in Node, Chromium and Firefox (`test:browser`).
- **Game (`apps/game`).** Chunk streaming in a worker pool with one merged mesh per chunk, walking (ecctrl and
  Rapier, mouse look by pointer lock; a free camera in debug mode), live names from the public AppView, a loading screen, spawn and share
  links by `?plot=<handle>`, search and teleport (`/`), a plot card over each gate post (edit, message, the owner's profiles in other atproto apps), a menu
  (Esc) with pages and saved settings (view distance, graphics, debug views), a player-state object ready for remote
  players.
- **Assets.** Each feature kind (`FEATURE_KINDS` in worldgen) is an R3F component in `apps/game/src/assets`.
  `TemplateBaker` renders them once at startup and turns them into templates that the workers stamp into chunk
  meshes. Every solid prop has a physics shape (`solid` in `PLACEMENTS`); plants, ponds and retaining walls stay
  walk-through.
- **Look** (reasoning in `docs/research/63-ground-and-look.md`):
  - Atmosphere (`apps/game/src/look/`): shader sky with sun disc and clouds, a sun with cascaded shadows, height and
    distance fog that fades into the sky at the view distance.
  - Post-processing: three's `RenderPipeline` with GTAO, bloom, a colour grade and SMAA, on WebGPU and on the WebGL2
    fallback (`?webgl`). Graphics "Low" in the menu turns off the expensive parts.
  - Ground: seven CC0 ambientCG materials at 512 px in `packages/assets`, chosen per texel by a control map from
    worldgen. Height blend, normal maps, side projection on steep faces. Instanced grass with wind around the player;
    trees and bushes sway.
  - Ground edges: a metre-scale noise wobbles the edges of streets, tracks, field borders, garden paths and beds;
    street crossings have rounded paved corners, and parks and greens worn desire paths.
- **Plot gardens** (`worldgen/src/gardens.ts`, `features/gardens.ts`): every plot gets one of six layouts from its
  cell hash, as a stand-in for player customization. No baked data.
- **Empty land.** Placement leaves 10 % of the land empty (`occupancy 0.9`). 70 % of that is whole empty blocks,
  spread evenly by an R2 dither with some jitter; worldgen turns them into squares, parks and ponds. The rest is
  single empty cells in house blocks, which form commons (`worldgen/src/commons.ts`): pond, grove, meadow, pocket
  park, community garden or small plaza. Cells without a plot have no terrace and no retaining walls.
- **Landforms.** Land that placement plans for the world rather than for an account: `landforms.json` (contract E),
  `manifest.landforms` in world meters (snapshot format 3), and `World.landforms` in worldgen. The only kind so far is
  the spawn: a green with a plaza and fountain near the middle of the world, on a border between cities and free of
  plots. The bake calms the terrain under it and runs country roads from the four nearest major cities to it.

## Left to do on this branch

1. **Commit** the current state as one commit, then continue in pull requests.
2. **Gaps from the port:**
   - WebKit/Safari golden hash: WebKit does not start on the dev machine (NixOS library paths).
   - The prototype's benchmark harness is not ported, so there is no repeatable performance number yet.

Not verified yet: performance on a weak GPU (measured only on an RTX 5070 Ti and in headless Chromium), whether the
normal maps are lit from the right side, and the shadows of swaying crowns (they do not move with the crowns). Grass
grows a little into kerbs and fences, because the cover texture has a resolution of 1 m.

## Next

- More landform kinds: hills inside large cities, then rivers along city borders.
- Models: import Quaternius and KayKit models into `packages/assets` with manifest entries (sources and licenses in
  `docs/research/90-art-sources.md`). For that `TemplateBaker` must keep UVs and a texture layer index; imported glTF
  models can stay R3F components. Props are flat-shaded vertex colours with one material until then.
- Water (still one flat transparent plane), then procedural trees and fences.
- The second render path for animated or interactive objects near the player (plot customizations, doors), as
  described in `docs/architecture.md`.

## v1 roadmap (after the base setup)

1. Run the `consent` exclusion and re-bake before anything goes public.
2. Group names and city labels, in the world and in the HUD.
3. Minimap with Leaflet over baked image tiles, with click-to-travel.
4. Performance and reach: gzip for snapshot files, cold start on a slow connection, touch controls, a test on a weak
   GPU.
5. Release basics: snapshot hosting and the `latest.json` pointer, credit for the follow-graph dataset (CC BY 4.0), an
   opt-out page.
6. After v1: the backend for per-chunk plot content and multiplayer.
