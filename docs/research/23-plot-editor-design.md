# 23 - Plot editor: rendering, edit mode and state

Status: implemented (v1), 2026-12-19. Builds on `22-lexicon-design.md`. The design below is what an agent proposed;
the implementation took a simpler route in two places, listed first. Code: `packages/worldgen/src/custom.ts`,
`apps/game/src/plot/`.

## What was built differently

- **One render path.** Ground, fence and decorations all go through worldgen: `CustomPlot` carries the surface, the
  border kind and paint, and the props in plot-frame units with direction vectors (the game converts rotations, so
  worldgen still needs no trigonometry). A prop of an edge kind (flower and vegetable rows) is a row from its position
  along its vector; the editor's beds (flowers, cabbages, lettuce, beans; 3 x 3 cells) are three such rows across the
  way the bed faces (`rows` in `plot/catalog.ts`). `plotFeatures` emits them instead of the generated garden;
  `buildChunk` stamps them like every other feature, so LOD, shadows, wind and colliders come for free. Every draft
  change rebuilds the up to 4 chunks that touch the plot (`ChunkManager.setCustomPlots`, debounced 100 ms in
  `PlotLayer`). The old chunk stays until the new one arrives; there is no main-thread `buildProps` and no
  `PlotColliders`. Paint: a negative feature variant carries the sRGB colour (`paintedVariant`), and `stampInstance`
  multiplies a white template by it.
- **No `suspended` prop.** Edit mode unmounts the walker or fly camera and mounts `EditMode` (drei `CameraControls`);
  on leaving, the editor teleports the player to the street in front of the plot and the controller mounts again.
- **No zustand.** A 30-line `Store` with `useSyncExternalStore` (`plot/store.ts`).
- **Grid instead of free placement.** Items snap to a 20 x 20 grid of 50-unit cells (0.8 m), see `plot/grid.ts`. A
  catalogue entry has `footprint: 0` (one cell) or `1` (a 3 x 3 block); the outer ring and the cells under the name
  sign are blocked. The editor and the renderer share one rule, `layout()`: items in record order, first fit wins, at
  most `MAX_ITEMS` (50). So the editor cannot place two items on one cell, and a hand-written record renders bounded
  and identically for everyone. The place tool keeps a rotation (Q/E turn 45 degrees before and after placing).
- **Overlays.** Grid lines, a cell highlight (green free, red blocked, drawn without depth test because grass is up
  to 0.6 m tall), a translucent ghost of the item being placed, and outlines on the hovered (white) and selected
  (yellow) item. The outline is an inverted hull: the item's own surface with coincident corners merged and smooth
  normals, pushed out in a TSL `positionNode` and drawn back faces only. A convex hull was tried first and filled
  concave gaps (a table between its benches). drei `Outlines` was not used because its shader is GLSL and does not
  run on WebGPU; three's `OutlineNode` would work but renders the whole scene's depth again every frame. Item meshes
  and outline shells are built once per template variant (`plot/itemMesh.ts`).
- **UI system.** Plain CSS in cascade layers `reset, tokens, components, app` (`src/ui/tokens.css`,
  `src/ui/components.css`, `src/styles.css`). Tokens are custom properties; components are `ui-*` classes whose
  state comes from ARIA attributes (`aria-pressed`, `disabled`) and modifiers from `data-variant` and `data-size`;
  hover and focus use `:where()` so specificity stays flat. React wrappers: `Button`, `Panel`, `Section`, `Row`,
  `Hint`, `Message`, `Kbd`, `Swatch`, `Tile`, `Tiles`.
- **Item previews.** One small second R3F canvas (`plot/ItemPreview.tsx`) renders every decoration once into a
  thumbnail (`toDataURL`) for the palette tiles, then spins the hovered or chosen item. One canvas, not one per tile,
  because each canvas is its own WebGPU device and context.
- **Plot card.** There are no name signs. Worldgen places an invisible plot anchor (`plot_anchor`, WORLDGEN_VERSION
  1.4.0) on the gate post on the lattice +x side, with the post's height. Near one (within 7 m, released at 9 m so it
  does not flicker), a floating card hangs over the post (`plot/focus.ts`, `plot/PlotFocus.tsx`, `plot/PlotCard.tsx`)
  with the name and handle and a menu (`plot/CardMenu.tsx`, data in `plot/menu.ts`) laid out like an interaction prompt:
  a vertical list of rows, the key first, then the label and a second line. The first row is the main action (E, its key
  cap in the accent colour), the second has M. At another plot E opens the owner's profiles and M messages them; at your
  own plot E edits it and M opens your profiles. A row that opens a page shows a chevron; a page lists any number of
  rows (1 to 9 for the first nine) and ends with Back (B, or Esc). A row that cannot run now (Message when signed out)
  stays dimmed with the reason as its second line and shakes when its key is pressed; a pressed key shows on its row.
  The menu takes only the keys of its rows, so the player keeps walking. A card appears for the nearest plot and moves
  to another one once that is 1 m nearer. Plots whose owner has no profile to show get no card. Every action is also a
  button, so touch works without hotkeys. The editor opens only from here; "Go to my plot" in the menu takes the player
  there. With the sign gone, no grid cells are blocked any more.
- **Profiles.** The profiles action opens a page of the card's menu with the owner's pages in atproto apps
  (`plot/PlotCard.tsx`, `plot/profileApps.ts`, core `apps.ts`): Bluesky always, other apps when the owner's repo has
  records under their lexicon prefixes (`com.atproto.repo.describeRepo` on the owner's PDS, no auth, CORS `*`). The
  card's size change is a Web Animations API animation from the measured old size to the new one; the card fades and
  springs in near a plot and fades out when left.
- **Messages.** bsky.app has no URL that opens a chat with a given account, so Message asks the chat service for the
  conversation (`chat.bsky.convo.getConvoForMembers` through the `did:web:api.bsky.chat#bsky_chat` proxy,
  `core/src/chat.ts`) and opens `bsky.app/messages/<id>`. The OAuth scope is granular: `repo:garden.profile.plot`
  for the plot record and `rpc:chat.bsky.convo.getConvoForMembers?aud=did:web:api.bsky.chat%23bsky_chat` for this one
  chat call, nothing else. Sessions from before a scope change must sign in again. The access token is refreshed before the call: the OAuth
  agent renews it only on a 401 with `invalid_token` from the PDS, and a proxied call fails differently.
- **Mouse look and the menu.** A click on the world or a movement key locks the pointer (camera-controls'
  `lockPointer`): the mouse turns the camera without dragging, and the plot card works by its keys. There are no
  other controls on screen: going to a handle (`/` opens the menu with the field focused), signing in, going to
  your plot and signing out are on the menu's first page. Esc ends mouse look and opens the menu, or goes back out
  of the card's list when that is open (the browser takes that Esc, so `ui.dialog` holds the way back). After the
  menu, a text field or a new tab took the cursor, mouse look comes back by itself: at once when the browser allows
  it (the menu was closed by a click), else with the next movement key, because browsers lock the pointer only after
  a click or a key press other than Esc (`player/MouseLook.tsx`). Touch screens keep dragging and get a Menu button.
- **Physics.** The character is ecctrl on Rapier. ecctrl runs its controller once per rendered frame and scales its
  forces by `world.timestep`, so the world steps once per frame by that frame's time (`timeStep="vary"`); a fixed
  step applied its float spring several times per step on fast displays, which pulled the character back down in a
  jump. Until the colliders under the player exist (at the start and after a teleport), physics is paused and ecctrl
  is disabled, so the character is not simulated before there is ground under it.

Not done: the production OAuth client metadata file (dev uses the loopback client) and granular OAuth scopes.
Verified in headless Chromium with the verify snapshot: editing, placing by click, dragging, rotating, undo, leaving,
and a published record; the sign-in reaches the bsky.social login page. The grid, the blocked and free highlight, the
ghost, both outlines, the 50-item counter and the thumbnails were checked the same way; the spinning preview was not,
because page screenshots do not capture WebGPU canvases. A full sign-in and a save to a real PDS were not run, and
neither was a real Message (the chat call is only tested against a fake fetch).

## Rendering a customized plot

A valid `garden.profile.plot` record means "customized": the generated stand-in garden (`worldgen/src/gardens.ts`)
is not drawn on that cell at all.

- **Ground: an explicit worldgen input.** `Ctx` (`worldgen/src/ctx.ts`) gets `custom?: ReadonlyMap<cellKey,
  surfaceId>`. In `terraceGround` (`city.ts`), customized cells skip `gardenMark` and paint the chosen surface over
  the pad. In `plotFeatures` (`features/plots.ts`), customized cells emit no border edges and no garden features;
  the sign and retaining walls stay. An empty map leaves the output unchanged, so the golden hash and
  `WORLDGEN_VERSION` stay. Worldgen remains a pure function of (seed, macro raster, chunk file, custom map).
  Append `SURF.GRAVEL` and `SURF.SAND`. Mapping: lawn -> LAWN, meadow -> MEADOW, paved -> PAVED, gravel -> GRAVEL,
  sand -> SAND, unknown -> LAWN.
- **Plumbing.** `chunk.worker.ts` gets `setCustom(entries)` and passes the map to `buildChunk`. `ChunkManager` gets
  `setCustomPlots(map)`: it sends the map to all workers and marks the up to 4 render chunks that overlap the cell
  (margin `WARP_AMP * 1.5`) as stale, so `retarget` rebuilds them at their current LOD. A new heightfield makes
  `ChunkColliders` rebuild, and grass follows from `nearVersion`. Cost: about 7 ms per chunk in a worker, only when
  the ground changes (debounce 150 ms).
- **Fence and decorations: a second render path.** One merged mesh per customized plot, built on the main thread from
  the same templates the workers use (`stampInstance`/`stampFeatures` in `assets/src/placement.ts`) with
  `createPropMaterial()`, so wind and shading match the chunks. Rendering the asset components live would not match
  (they use `meshBasicMaterial`).
  - Export `plotBorderEdges(cx, cz)` from worldgen so the gate geometry exists once.
  - Fence styles: none, picket (`K.FENCE`), hedge (`K.HEDGE`), wall (`K.WALL`). The colour multiplies a white picket
    template variant; hedge and wall ignore it. `MeshWriter.stamp` gets an optional rgb multiplier.
  - Extract the instance-to-props-and-solids loop of `buildChunk` into `buildProps(templates, inst, ox, oz, lod,
    ground, rgb?)`, shared by chunks and plots.
  - `PlotColliders` inside `<Physics>`, like `ChunkColliders`: one fixed body per plot, rebuilt on change.
  - Restamping 64 items plus 4 edges is estimated below 1 ms, so the preview restamps on every draft change
    (unverified).

## Edit mode (v1)

- **Enter**: a HUD button or key B. Logged out: "Sign in to edit your plot". No plot for the DID: disabled with a
  notice. Away from the plot: teleport there with `resolveSpawn(did)` first. Search is hidden while editing.
- **Camera**: Walker and FlyCamera get a `suspended` prop (physics paused, `setMovement({})`, camera controls off, V
  ignored; on resume `placed.current = false` puts the camera back behind the player). An `EditCamera` (drei
  `CameraControls`, `makeDefault`) orbits the plot centre: start on the street side, 45 degrees up, 22 m away;
  distance 8 to 40 m; polar angle 0.15 to 1.2 rad; target clamped to the plot. `player.x/z` stays on the plot, so
  streaming and signs stay centred.
- **Panel**: a right-side DOM panel (plain CSS like the HUD): fence style buttons and 8 colour swatches, 5 ground
  buttons, the decoration palette, rotate and delete for the selection, undo and redo, Save and Cancel. Buttons use
  `onMouseDown={e => e.preventDefault()}` so they never keep focus.
- **Pointer**: intersect the camera ray with the plane `y = terrace height` (plots are flat), then `worldToPlot`. A
  click with the place tool adds the item, snapped to 25 units (0.4 m; Alt for free) and clamped inside the fence
  inset. A click otherwise selects the nearest item whose footprint contains the hit. Dragging the selection moves
  it; dragging elsewhere orbits.
- **Keys** (one listener, `typing()`-gated): Q/E rotate 15 degrees, Delete/Backspace delete, Ctrl+Z / Ctrl+Shift+Z,
  Esc deselects and then leaves.
- **Guards and errors**: `beforeunload` and `confirm()` when there are unsaved changes. Saving blocks the panel. A
  `PlotConflictError` offers "Load latest" or "Overwrite" (re-read the CID, then save). Network and validation
  errors keep the draft and show a notice.

## State

`apps/game/src/plot/editor.ts`: a zustand vanilla store (zustand 5 is already in the tree through ecctrl; add it as
a direct dependency), created in `loadWorld` and kept on `Game`.

```ts
{ phase: 'off' | 'loading' | 'editing' | 'saving' | 'conflict' | 'error';
  did; cell; terraceY;
  base: { cid: string | null; value: unknown | null };   // the stored record, raw
  draft: RawPlot; past: RawPlot[]; future: RawPlot[];   // history capped at 100
  selection: number | null;                             // index into draft.items
  tool: { type: 'select' } | { type: 'place'; kind: string };
  error: string | null }
```

- `plot/draft.ts`: pure edits (`setFence`, `setGround`, `addDecoration`, `moveItem`, `rotateItem`, `removeItem`) that
  copy only the path they touch, so unknown fields and items survive and undo snapshots share structure. Unsaved
  changes: `draft !== base.value`. Validate with `parsePlot` before `savePlot` (both in core).
- `PlotLayer` (a class like `ChunkManager`) maps cells to records. While editing, the player's cell renders `draft`;
  otherwise `base.value`. Ground changes go to `manager.setCustomPlots`.

## Seams for a later build mode (not built now)

- A `Tool` union with `onHover/onDown/onDrag/onUp`; later tools: ground brush, path, wall, box select.
- `plot/catalog.ts`: kind -> `{ featureKind, category, footprint, scale, variant }`. It drives the palette now and
  gets categories and footprints later.
- One `snap()` (grid size later) and one `validatePlacement(draft, i)` (footprint overlap later).
- `selection` becomes `number[]` for multi-select. Ghost preview through `PlotLayer` with a translucent material.
  Camera presets in `EditCamera`. Walls and paths as edge item kinds; painted ground as a new optional field, with the
  worldgen `custom` value growing from one surface to a per-(u, v) lookup.

## Order of work

All done in v1, with the changes listed at the top (steps 2, 3 and 6 became the worldgen path and the remount):

1. Core plot frame math with tests.
2. `buildProps` and the rgb stamp (assets tests and golden hash unchanged).
3. `PlotLayer`, catalogue and rendering of a hard-coded record behind `?plotdemo`: look, shadows, colliders.
4. Worldgen `custom` input plus worker and `ChunkManager` rebuild (tests: empty map keeps the golden hash; an
   override paints its surface).
5. `draft.ts` and the editor store (tests: unknown fields and items survive, undo and redo).
6. `suspended` on the controllers, `EditCamera`, entering and leaving.
7. `EditPanel` and pointer: place, select, move, rotate, delete.
8. OAuth login, then load and save through core (`fetchPlot`, `savePlot`), conflict UI, `beforeunload`.
9. Other players' records into `PlotLayer` (`listPlotOwners`, then `fetchPlot` for every owner, at most 2000).

Unverified: the main-thread restamp time, and whether camera-controls with `enabled = false` fully releases its
pointer listeners while `EditCamera` is active.
