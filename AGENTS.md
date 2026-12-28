# profile.garden

A web game: a large procedural world in which every relevant atproto (Bluesky) account has a garden plot, placed by
similarity, so communities form cities. Client-side React Three Fiber; the map is baked offline and served as static
files. Architecture and decisions: `docs/architecture.md`; what is open: `docs/handoff.md`; how it is
published: `docs/deployment.md`.

## Workspace

pnpm monorepo, packages in `pnpm-workspace.yaml`. Top level holds only `apps/` (what we deploy) and `packages/`.

- `apps/game` - the game (Vite, React Three Fiber, WebGPU with WebGL2 fallback). In `src`:
  - `app` - loading, canvas, HUD, the windows and the stack they open in, travel, default settings for the device
    (`device.ts`), the timeline of the start (`intro.ts`), the tour of a new player (`tour.ts`, `firstSteps.ts`), and
    `credits.ts`: add every new dependency, dataset and asset source
  - `about` - the About window, an article about atproto and how the map is made: all its text is in `AboutWindow.tsx`,
    its numbers and map in `data/`
  - `snapshot` - loading and checking a snapshot, DID index lookup, spawn
  - `world` - chunk streaming with a worker pool, prop material; `ground/` has the ground material on a control-map
    atlas, the near-ground height and cover textures, and the instanced grass
  - `look` - sky, sun with cascaded shadows, fog, the reveal at the start, wind, water, the pixel grain (`pixels.ts`),
    the post-processing `RenderPipeline`, and `capture.ts` for pictures
  - `player` - player state, the keys (`keys.ts`), movement from keys and touch (`moveInput.ts`), the one camera all
    modes share, fly camera, walking character, and what it bumps into: `Colliders.tsx` for the world,
    `CharacterBodies.tsx` for everybody else
  - `avatar` - characters: rpg.actor sprite sheets turned into voxel figures in a worker, ready-made sheets, our own
    gardeners, the player's arrival at the start, `Characters` (everybody but the player and where they stand)
  - `playground` - trampolines, balls, the signpost and the place of the public screen at the start, in the local frame
    of the green (`layout.ts`); the ramps are part of the map
  - `map` - the in-game map: pixel tiles painted in a worker from worldgen, search and explore, the journey between
    places, the player's likes and markers (`marks.ts`)
  - `plot` - plot customization: OAuth sign-in (`auth.ts`, its permissions in `scopes.ts`), the editor state and edit
    mode, `PlotLayer`, which turns records into worldgen's custom-plot input; design in
    `docs/research/23-plot-editor-design.md`
  - `profiles` - live names: `ProfileStore` behind a `ProfileSource`, `ProfileFeed`
  - `screens` - screens on plots and at the start: which app they show, what may be shown (`Media.ts`), the picture on
    the glass, the window to browse or watch
  - `photo` - photo mode, the share window, where a picture can go (`targets.ts`)
  - `assets` - one R3F component per feature kind, `registry.ts`, and `TemplateBaker.tsx`, which turns the components
    into templates at startup
  - `life` (butterflies and birds), `sound` (Web Audio), `ui` (CSS tokens and UI components)
  - `settings.ts` - the startup options from the URL, and the player settings (a zustand store saved in localStorage,
    changed in the menu, applied live)

  The dev server listens on 127.0.0.1, because the OAuth loopback client redirects there. It serves `public/snapshot`
  (link it to a real bake) and `public/snapshot-fixture`; both are gitignored
- `packages/core` - everything about data, shared by the bake and the game: zod schemas and types of the snapshot the
  game loads (`src/snapshot.ts`, contract F), the macro raster format (`src/macro.ts`), the world geometry
  (`src/world.ts`: cells, blocks of 4 x 2 cells, street kinds, the lattice warp, chunk sizes), integer hashes
  (`src/hash.ts`), read-only atproto access for live data (`src/atproto.ts`, `@atcute/*`), posts with a picture
  (`src/posts.ts`), plot records (`src/plots.ts`; the plot frame is in `world.ts`), likes and markers (`likes.ts`,
  `markers.ts`; `anchors.ts` finds a marked point again on a new map). `repos.ts` reads records, `writes.ts` writes
  them, with `swapRecord` against changes from elsewhere. `src/apps` has the other atproto apps the game knows: one file
  per app plus a line in `all.ts`; what an app can do is in `app.ts` (`feed` and `live`); a `sensitive` app is never
  named by the game itself; the survey is `docs/research/24-atproto-apps.md`, and `docs/integrations.md` lists what
  could come next. No rendering, no pipeline logic
- `packages/lexicons` - our atproto lexicons (`lexicons/garden/profile/**`, design in
  `docs/research/22-lexicon-design.md`) and their TypeScript from `@atcute/lex-cli` (`src/generated`, do not edit;
  `pnpm --filter @profile-garden/lexicons lex:generate`). Pulled foreign lexicons in `lexicons-vendor/`, pinned by
  `lex.lock.json`. Published lexicons are frozen: only new optional fields. `docs/lexicons.md` says how they are
  published; `tests/evolution.test.ts` compares them with `published/`, a copy of what the network has
- `packages/worldgen` - deterministic world generation: a pure function of (seed, macro raster, data chunk file,
  customized plots; `custom.ts`, empty for the generated world). Layers in order: terrain (`terrain.ts`, `biomes.ts`),
  streets and lots (`city.ts`, `lots.ts`), fields (`fields.ts`), ground (`sample.ts`, `materials.ts`, `grid.ts`),
  features (`features/`, registry in `kinds.ts`). Landforms planned by the map step `spawn` (the green at the start, its
  road and its skate park) in `landforms.ts`. A skate park has one layout, `features/skate.ts`, for the start and for
  empty blocks in towns. Vendored FastNoise Lite in `src/vendor` (enums turned into const objects, nothing else changed)
- `packages/assets` - what the world is drawn with, apart from the R3F components. Worker-side chunk building: placement
  of asset templates per feature kind (`placement.ts`, typed by kind), template stamping (`template.ts`), terrain mesh
  layout and `buildChunk` (everything a render chunk shows, as typed arrays). No three.js, no React. Third-party art,
  committed: packed ground textures (`ground/<name>.color.jpg` and `.data.jpg` with normal XY and height) and recorded
  sounds (`sounds/<name>-<n>.mp3`), both as URLs in `src/art.ts`, `src/manifest.ts` (source, author and license of every
  asset; only CC0 and CC-BY 4.0), and the generated `CREDITS.md`. `scripts/pack-ground.ts` and `pack-sounds.ts` download
  the sources into `.cache/` (gitignored) and pack them with ffmpeg
- `packages/map` - the map bake, one pnpm package that is also a uv project (Python 3.12, `pyproject.toml`). Python
  package `garden_map` in `python/`: sources (`sources/hf_follow_graph.py`), then the steps `eligibility`, `profiles`
  (public profiles of all candidates, resumable), `consent` (who must not get a plot, opt-outs too), `similarity`,
  `arrangement`, `grouping`, `placement` (with `territories.py`: regions moved apart, so there is country between
  them), `cards` (what describes a group), `naming`, `report` (measures to compare builds) and `export` (hand-off to
  the bake). `pipeline.py` has the order of the steps and what each reads: a run skips what is done, continues after a
  stop, and reruns what a change of code or parameters affects. `build.py` defines the build directory and the
  contracts between layers. `fakes.py` has a trivial stand-in for every method. The bake (layer F) is TypeScript in
  `src/bake` (CLI `src/cli/bake.ts`): export folder in, snapshot folder out. `names.json` (tracked) is the store of
  all group names; groups find theirs again in a new build by their anchor accounts. Build data and snapshots go to
  `packages/map/data/` (gitignored)
- `research/` - throwaway prototypes and their data, local only (gitignored; `research/data/` is about 100 GB).
  Reference only; nothing imports from it. The research write-ups are tracked in `docs/research/`

## Layer contracts

Each map layer reads only the contracts of earlier layers and can be swapped without touching the others
(`docs/architecture.md`). In `packages/map`, layer outputs are arrays aligned with the eligible set;
every file stores its row node ids and `Build.load` rejects rows that do not match the current eligible set. Only
placement decides density and world size; nothing after placement sees the 2D arrangement. The game reads only the
snapshot (contract F) from `@profile-garden/core`.

The independence test: a build made only from `fakes` must pass `validate_aligned`, bake, and load in the game
(`pnpm --filter @profile-garden/map fixture`, then `pnpm dev` with `?snapshot=snapshot-fixture/`).

## Toolchain

- Node 26 (`.nvmrc`), pnpm 12 (`packageManager` in root `package.json`), uv for Python (`packages/map/.python-version`).
  No dev shell: these three are the only tools outside pnpm and uv (except `ffmpeg` and `unzip` for the asset packing
  scripts). Python uses the OS trust store (`truststore`)
- TypeScript 7, Biome for lint, format and import order (root `biome.json`: `recommended` plus strict extras; no
  warnings; a `biome-ignore` always says why). knip for unused files, exports and deps
- Python: ruff (lint and format, `pyproject.toml`), pytest
- Vitest: one project per package with a `tests/` folder (root `vitest.config.ts`)

## Commands

- `pnpm test` - vitest for TS packages, then pytest for `packages/map`
- `pnpm lint` - Biome (`biome ci --error-on-warnings`), knip, ruff
- `pnpm typecheck` - tsc in every package
- `pnpm check:write` - Biome fixes
- `pnpm --filter @profile-garden/map map <build> run [--until <step>]` - the map build, about 5 hours with the profile
  download; safe to stop and start again, but never run two at once. `map <build> status` shows what is done. Parameters
  that differ from the `...Params` classes are in `build.toml`. Each step writes `<step>.json` with its params and
  metrics. The run stops at `naming` when groups have no name: write one JSON object per group of `to-name.json`, then
  `map <build> name <answers.jsonl>` and run again
- `pnpm --filter @profile-garden/map about` - the numbers and the map of the About window, from the build named in
  `packages/map/package.json`; run it after every new build
- `pnpm --filter @profile-garden/map bake <build>/export <snapshot-dir>` - the snapshot from an exported build
- `pnpm --filter @profile-garden/map fixture` - the fake-layer world, baked into `apps/game/public/snapshot-fixture`
  (open with `?snapshot=snapshot-fixture/`; its DIDs are fake, so its plots show no cards)
- `pnpm dev` - the game on the Vite dev server (`?plot=<handle>`, `?debug`, more in `apps/game/src/settings.ts`)
- `pnpm --filter @profile-garden/assets pack:ground` - re-download and re-pack the ground textures, `pack:sounds` the
  sounds (both need `ffmpeg` and `unzip` on `PATH`); `pnpm --filter @profile-garden/assets credits` regenerates
  `CREDITS.md` from the manifest. A new asset always gets a manifest entry first
- `pnpm --filter @profile-garden/worldgen test:browser` - the golden hash in Chromium, Firefox and WebKit (needs
  Playwright browsers via `PLAYWRIGHT_BROWSERS_PATH`; on NixOS also their library paths in `LD_LIBRARY_PATH`)

## Conventions

- Catalogs: dependencies use `catalog:<name>` from `pnpm-workspace.yaml`, never a literal version. Workspace deps use
  `workspace:*`
- ESM only. Packages export raw TS (`"exports": { ".": "./src/index.ts" }`); imports use `.ts` extensions
- Packages never read env; apps own their env
- Tests live in the package's `tests/` folder (Python: `python/tests/`). Unit tests need no network: fake the fetch
  (`createPublicClient({ fetch })`) or the AppView
- worldgen code (and `world.ts`, `hash.ts` in core) must be deterministic across engines: only `+ - * /`, `sqrt`,
  floor-family, `fround`, `imul`; no `Math.sin/cos/pow/exp/hypot` or `**`. Tests enforce it. A change of the golden hash
  (`packages/worldgen/tests/golden.test.ts`) means a new `WORLDGEN_VERSION`
- TypeScript is strict with checked indexing, except in worldgen, assets, the bake and the game (they typecheck the
  numeric packages' sources): hot typed-array code whose bounds hold by construction
- Erasable TypeScript only (no enums, no parameter properties), so the bake runs in plain Node 26
- R3F scene files turn off Biome's `noUnknownAttribute` (three.js props are not DOM attributes)
- Record every method choice of the bake with its parameters (`<step>.json`); manual changes go in the methods log

## Do not touch

- `node_modules/`, `.venv/`, `dist/`, `pnpm-lock.yaml`, `uv.lock` (let the tools manage them)
- `research/data/` and `packages/map/data/` (large, regenerated)
