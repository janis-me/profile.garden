# Handoff

State of the `feat/initial-setup` branch and what comes next. Architecture and decisions live in
`docs/architecture.md`; this file only tracks progress.

## Done

- **Monorepo and toolchain.** pnpm workspace with `apps/game`, `packages/core`, `packages/worldgen`,
  `packages/assets` and `packages/map` (pnpm package plus uv project). TypeScript 7, Biome, knip, ruff,
  Vitest, pytest. `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.
- **Map bake (`packages/map`).** One command runs all steps, skips finished ones and continues after a stop
  (`garden-map <build> run`). The current map is build `2026-12`: 2.29M plots, all 1,139 groups named. Its measures are
  in `docs/research/71-methods-log.md`. Every method has a fake in `fakes.py`; the fake-only build bakes and loads in
  the game (`pnpm --filter @profile-garden/map fixture`).
- **World generation (`packages/worldgen`, `WORLDGEN_VERSION` 1.6.0).** Deterministic terrain, biomes, streets and
  lots, fields, ground and features. The golden hash matches in Node, Chromium and Firefox (`test:browser`).
- **Game (`apps/game`).** Chunk streaming in a worker pool with one merged mesh per chunk, walking (ecctrl and
  Rapier, mouse look by pointer lock; a free camera in debug mode), live names from the public AppView, a start that fades the world in, spawn and share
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

- **Around the start.** Ramps, trampolines, balls, a skateboard, visitors, birds and butterflies, sounds, and a greeting.
- **Screens.** A placeable screen shows its owner's posts, repositories or live stream; visitors browse them in a window.
  The public screen at the start shows who is live on Streamplace.
- **Accounts.** Sign-in, the plot editor, opt-out, an in-game map with search, likes and markers, and credits.
- **Camera.** Photo mode (P), and a window to save, copy, share or post the picture on Bluesky.
- **Feedback and sound switch.** A feedback form in the help that opens the mail program, and one switch for all sounds.

## Not verified yet

- A real phone. A Radeon 610M is the stand-in for the measurements in `docs/architecture.md`.
- Sign-in, saving a plot, a like and a marker, and chat with the narrow scope, on a real account and a public address.
- Posting a picture and the permission for it, on a real account: only tested against a faked server. The share sheet of
  a real phone, and pictures in Safari and Firefox.
- The golden hash in WebKit: it does not start on the dev machine (NixOS library paths), CI runs it.
- The mix of the sounds, and the names of the groups: the owner has to hear and read them.

## Left for a public release

1. Hosting for the game and the 250 MB snapshot (21k chunk files), with compression, and the production
   `oauth-client-metadata.json`, which must list the permissions in `CLIENT_SCOPE` (`plot/auth.ts`).
2. Publish the lexicons before the first release (`docs/lexicons.md`): a project account, two DNS records, `goat`.
3. What an account without a plot gets: most visitors who sign in own nothing on the map.
4. Decisions of the owner: whether visitors at the start are real accounts, and whether adult places are shown.
5. After that: the backend with multiplayer, and activity data from Jetstream.

## Next steps (stopped on 2026-12-26)

1. **Branch `work/physics`.** Its work is committed there and not merged: solid kerbs, bodies for other characters, the
   trampoline fix, gardeners at the size of rpg.actor characters, only ready-made characters at the start, and hollow
   fountains to stand in (possibly unfinished). Review it, merge it into `feat/initial-setup` and run all checks. Its
   conflicts will be with the public screen (`playground/Bodies.tsx`, `playground/layout.ts`).
2. **Bug: the signs of the start and of the player's own plot on the map cannot be chosen,** so nobody can travel there
   by them. In `map/MapCanvas.tsx` they are made without a `selection`, and `pointer.ts` skips signs without one. The plot
   can use the `plot` selection; the start needs one of its own, with a card and a destination (`journey.ts`).
3. Small things that were seen: the fountain's falling water has black patches; on phones the editor's tiles have no
   pictures, and notices cover the map's search field.
4. Check on real accounts and a phone: likes, markers, a screen on a plot, and posting a picture. Nothing of it was
   written to a real account yet.
