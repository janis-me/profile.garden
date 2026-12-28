# Architecture

profile.garden is a client-side web game. Every relevant atproto account gets a garden plot in one large procedural
world, placed by similarity so communities form cities. The map is baked offline into static files; the game streams
them and fetches live profile data from the public AppView. No backend in v1; one is planned for multiplayer.

## Layers

The bake is a chain of layers. Each reads only the outputs (contracts) of earlier layers, so any layer can be replaced
without touching the others. Only placement knows about density and world size; the game sees only the snapshot.

| Layer       | Contract                                       | Current method                                                  |
| ----------- | ---------------------------------------------- | --------------------------------------------------------------- |
| Source      | A: accounts, follow edges with day             | HF dataset `artaquest/bluesky-follow-graph`                     |
| Eligibility | A': node ids that get a plot                   | activity and edge thresholds, then consent                      |
| Similarity  | B: vectors, cosine = alike                     | two-sided TF-IDF SVD of the follow graph                        |
| Grouping    | C: nested groups region > city > neighbourhood | Leiden on a 15-NN graph, top down, cut along the arrangement    |
| Arrangement | D: 2D points, unitless                         | openTSNE on the kNN graph                                       |
| Placement   | E: one lattice cell per account                | regions moved apart, planned empty space, block LAP             |
| Landforms   | E: land for the world, not for an account      | the start on free land closest to the middle of the world       |
| Naming      | L: name, tags and description per group        | anchor-account cards, named by an LLM agent, kept across builds |
| Bake        | F: snapshot (manifest, chunk files, labels)    | TypeScript, uses worldgen for baked heights                     |

Contracts B to E are arrays aligned with the eligible set. Each file stores the node ids of its rows, and loading
checks them, so a layer that reorders or drops rows fails instead of mixing up accounts. A build made only from the
fake layers (`garden_map/fakes.py`) must pass validation; this is the test that the layers are independent. The
snapshot schema lives in `@profile-garden/core` (`src/snapshot.ts`) and contains no method-specific data.

## Data

- Source: a full crawl of Bluesky follow records (2.73B follows, 47.3M accounts, Nov 2026), CC BY 4.0. Credit it in
  the game. Its follow counts match live data (median ratio 1.00 on a random sample). It has follows only, so
  "active" means "created a follow recently".
- The Jetstream v2 archive is not used for the graph: follows touch almost every archive segment (about 2.2 TB at a
  quota of about 170 GB per day). Jetstream live (keyless) is the planned freshness source.
- Eligibility: a follow created within 120 days of the crawl and at least 50 follows plus followers, or at least 1,000
  followers and a follow within a year; at most 10,000 follows. This gives 2.72M candidates, of which 2.29M have a
  plot after consent. Widen it once activity data from Jetstream exists.
- Plots carry only a DID. The game loads handle, display name, avatar (as an HTML overlay; `cdn.bsky.app` sends no
  CORS headers) and labels for the nearest plots from the public AppView (`getProfiles`, 25 per call, throttled and
  cached). Each player's requests count against their own IP, so no backend is needed in v1. Search resolves a handle
  to a DID (`resolveHandle`) and finds the plot in a static DID index.
- Consent: accounts that are deleted, deactivated, `!no-unauthenticated` or opted out get no plot. The `profiles` step
  reads every candidate once (about 3 hours, resumable), and `consent` drops them before anything is computed, so the
  snapshot does not have them. The game checks the same live, for changes after the build. Opting out is a
  `garden.profile.optOut` record in the account's own repo, written in the account window; blocking a project account
  is prepared (`project_did`), but there is no such account yet. Never publish post text. No other moderation: every
  eligible account is shown.
- Bake-time profile data for naming (anchor handles, sample bios) comes from the same AppView endpoint.

## Map bake at full scale

Build `2026-12`, measured on one machine (32 threads, 30 GB RAM, CPU only): 2.72M candidates, 2.29M plots. The profile
download takes about 3 hours, everything else about one hour. The `report` step measures how good a build is, with the
same numbers for every build: of the 15 most similar accounts 64 % live within 200 m and 79 % within 500 m.

- Grouping: from the top down with a minimum and a maximum size per level, then cut along the arrangement, so a group is
  one area of the map. 46 regions, 247 cities and 846 neighbourhoods (median 2.5k accounts, at least 820).
  Neighbourhood borders are partly arbitrary; accepted, because plot positions do not depend on them.
- Placement: 16 m plots, occupancy 0.9: most of the empty land is whole empty blocks spread evenly, the rest single
  empty cells. Regions are cut into 67 territories that are moved apart, and the bake turns the gaps into country,
  rivers and sounds of the sea. The world is about 51 x 50 km. 57 % of each account's 10 nearest neighbours in the
  arrangement stay among its 10 nearest plots.
- Naming: groups are described by anchor accounts (accounts the members follow, scored with c-TF-IDF, with reach),
  not by their most famous members. An LLM agent writes a name, one to four tags and one sentence per group from the
  cards. The answers are checked and kept in `packages/map/names.json` with the anchors of the group, so in the next
  build a group that shares half of them keeps its name; the owner reviews them there.
  Tags name interests, languages, places and professions. They never state anything sensitive about the people in a
  group (political side, sexuality, religion, health). Adult groups have the tag "after dark", or "18+ art" where the
  members mainly follow artists, and carry `adult: true` in contract L and in the snapshot; the photo mode does not
  travel to them. A group that is the only one in its parent shares the parent's name. The anchors are stored as short
  hashes, because the repository is public.
- Each step writes `<step>.json` with a key (its parameters, its code and its inputs) and its metrics. A run skips steps
  whose key still fits, so a stopped or failed build continues where it was. Manual changes to data are not allowed in a
  release build.
- Bake (TypeScript): about 9 s for 2.29M plots, 5.5k chunk files (2 x 2 data chunks each) and 4,096 DID index
  shards, 250 MB of JSON before compression. Cities with at least 300 plots get their own ground level. The only road
  outside the towns is the one from the start to the nearest town (`src/bake/road.ts`).

## World

- Geometry (`@profile-garden/core`, `src/world.ts`, world spec 2): 16 m cells in blocks of 4 x 2 cells, so every plot
  fronts a street. The gap after each block has a street kind from a periodic table (footpath, lane, street, main
  street), and a smooth warp of at most 9 m bends the lattice. A cell averages 17.75 m along x and 19.875 m along z;
  placement scales the arrangement by that pitch, so it keeps its proportions in meters. Data chunks (288 m, one file
  each), render chunks (72 m) and the macro raster (72 m) are world-space squares. Everything a height sample reads
  lies within `LOCALITY_RADIUS`, and each chunk file carries that ring, so chunks need no stitching.
- Worldgen (`@profile-garden/worldgen`) = f(seed, macro raster, chunk file), in ordered layers: terrain, streets and
  lots, fields, ground, features. Each layer has a data registry of kinds (street, lot, field, surface, feature). A new
  feature kind is one registry row, one generator line and one asset in `@profile-garden/assets`; the asset registry
  is typed by kind, so a missing asset does not compile. The bake keeps only what needs global context or is
  expensive: block heights (relaxed to a 5 % street slope), plot masks, the macro raster, labels.
- Landforms: land for the world rather than for an account (`landforms.json` in contract E, `manifest.landforms` in
  world meters). Each kind is planned by the map step `spawn` (`landforms.py`), shaped at large scale by the bake (macro
  raster) and finished by worldgen (`landforms.ts` and a feature generator). The only kind so far is the green at the
  start (`spawnStart`). It lies on free land beside the towns, as near to the middle of the world as its room allows:
  a paved road of about 90 m leads to the nearest town, whose name the bake stores with the road. The green has a local
  frame that is turned with the road, so the road always leaves behind the fountain in the player's view, and the
  screen and the skate park are always in the same place (`fromSpawn`, `toSpawn`).
- Skate parks: one layout (`features/skate.ts`) for the start and for a lot kind of empty blocks. Their ramps are
  profiles (`ramps.ts` in assets) that give both the drawn shape and the physics, a row of convex wedges.
- Edge of the world: a sea. The bake floods the macro raster from its border up to about 420 m from the nearest plot, so
  the coast follows the towns and gaps closed off by land stay land. Hills run out into a beach, and the sea floor
  drops. In the game nobody walks under water: colliders end 1.1 m below the surface, so a character swims (lakes too).
  Walls out at sea stop walkers, and a camera limit stops the free camera (`player/shore.ts`).
- Determinism: all gameplay-relevant world generation runs on the CPU in TypeScript and may use only `+ - * /`,
  `sqrt`, the floor family, `Math.fround` and `Math.imul`. `Math.sin`, `cos`, `pow`, `hypot` and `**` differ between
  JS engines. Noise is a vendored FastNoise Lite. The golden hash is identical in Node, Chromium and Firefox
  (`test:browser` in worldgen); WebKit/Safari is not yet tested. GPU shaders handle visual detail only.
- The client pins a worldgen version; the `latest` pointer only moves to snapshots baked with that version.

## Game

- three.js with `WebGPURenderer` and its automatic WebGL2 fallback, all shaders in TSL. React Three Fiber 9 (v10 is
  in beta and not yet supported by the Rapier bindings). Post-processing uses three's own `RenderPipeline` (GTAO,
  bloom, a colour grade, SMAA), which runs on both backends; `@react-three/postprocessing` is WebGL-only and not used.
  The low quality turns off shadows, AO, bloom, grass and SMAA (FXAA instead).
- Default settings: `app/device.ts` reads a few signals (touch, the name of the GPU, processors, memory) before the
  canvas is made. Phones, graphics inside Intel processors and small computers start with low quality and 500 m, a
  software renderer with 250 m, everything else with high quality and 760 m. It also picks WebGL2 when WebGPU offers
  only a software adapter, which would show nothing but the sky. Only what the player chose is saved, so a default can
  follow the device. detect-gpu is not used: it loads benchmark tables from a CDN, knows GPUs only by their WebGL name,
  and its last release (February 2025) is older than current GPUs.
- The start is one timeline (`app/intro.ts`): the name over the sky, the ground, what stands on it, the player, the HUD.
  `Intro.tsx` runs its clock and holds it until the land within 150 m is built, the playground at the start is mounted
  and 0.15 s have passed without a slow frame, so that shaders are compiled while only the sky is seen. The game itself
  runs from the first moment: any key, click or tap lets the rest pass in a quarter of a second. With reduced motion the
  finished picture fades in. Two numbers in `look/reveal.ts` do the revealing: the distance at which the fog closes (the
  fog in full is the sky below the horizon, so land appears without an edge), and how far a wave that lifts props out of
  the ground has come. After the start the fog distance is the view distance; a longer one opens as chunks arrive.
- In both qualities `app/governor.ts` lowers the resolution while the frame rate is low, and takes a step back when it
  did not help (a phone that saves power stays at 30 fps whatever is drawn).
- Ground: worldgen writes a control map per chunk (two strongest of seven ground materials, their share, flags), packed
  into one atlas texture. The terrain material blends the two materials by height, with normal maps, world-space UVs
  and side projection on steep faces. Textures come from `@profile-garden/assets`. Grass blades are one instanced mesh
  wrapped around the camera; they read height and grass share from a near-ground texture built from the LOD 0
  chunks. Wind is done in the vertex shader: templates carry a sway weight in the vertex colour alpha (`<Sway>` in
  the asset components).
- Surfaces: props have no textures. The lower half of the vertex colour alpha says what a part is made of (`<Surface>`
  in the asset components, `SURFACE` in `@profile-garden/assets`), and the prop shader draws a grain of cubes from the
  position in the world, in a few shades like the map (`look/pixels.ts`). It fades to a plain colour with distance.
  Leaves are lit as round bodies, and near crowns have a second shell with gaps (`TUFT`) for a ragged outline.
- Water: all of it is the same see-through film with a net of light, sky and glitter, read from one small repeating
  picture that is computed at the start (`look/waterTexture.ts`). The sea, rivers and lakes are one flat plane; ponds
  and the basins of fountains and birdbaths are small surfaces (`<Water>` in the asset components), one more mesh in a
  chunk that has some, and none far away. The blues by depth, the foam at the edge and the caustics are drawn on what
  lies below, which knows its depth, so no depth texture is read: the ground from its height, or in a pond from the
  fourth tint byte (worldgen digs the basin and says how high the water stands, `TerrainGrid.pond`), and the stone of a
  basin (`<Basin>`, `SURFACE.BASIN`) from its vertices. Chunks that lie deep under water everywhere get a plain seabed
  material. All of it is in `look/water.ts`.
- No noise functions in shaders that fill the screen (ground, water, sky, props): they were most of the frame time on
  a weak GPU. The noise is computed once into small repeating textures (`look/tileable.ts`).
- Sound: Web Audio, started by the first click or key. Loops (wind, water, wheels) and most effects are made in code;
  steps, landings and the sounds of the screen are CC0 recordings from `@profile-garden/assets`. `sound/effects.ts`
  says what each effect is made of, `sound/footing.ts` what the player stands on (from the control map of the chunk),
  and `sound/useScreenSounds.ts` derives the sounds of buttons, windows and the editor from their state.
  One switch (N, or the settings) turns everything off: then no sound file is loaded and the audio context is
  not created, or suspended (`allowed` in `sound/engine.ts`).
- Character: ecctrl with Rapier, a capsule as high as the figure, jumping, a first-person toggle. ecctrl 2.0.2 does not
  read drei `KeyboardControls`, so the movement is forwarded to `setMovement` every frame, with our own forward
  direction (the camera's may be the map's). A teleport moves the body; the `<Ecctrl>` component must not be mounted
  again for it, because that broke the Rapier world.
- Camera: one `CameraControls` for walking, flying, the plot editor and the map (`player/camera.ts`), so every change
  of mode is a glide. The map and the photo mode take it over with `cameraTaken`.
- Keys: E is the main action, F the second, B or Esc go back, M is the map, P the camera, N the sound
  (`player/keys.ts`). They mean the same everywhere, including the editor.
- Skateboard (R): other values for ecctrl (`ON_BOARD` in `player/Walker.tsx`: up to 13 m/s, slow to speed up and to
  stop) and another pose. What a character does is a small `Pose` (speed, climb, grounded, riding, turn, a count of
  greetings) in the player state. The figure, the board, the bubble and the sounds are all derived from it, so a
  remote player needs only a position and a pose.
- The green at the start: 8 ready-made characters of rpg.actor stroll about, picked by the day alone, so everybody sees
  the same ones. The list (`avatar/guests.ts`) has no real people: each entry was checked against the record with which
  the project's own account made the character. Who opts out of public profiles is still left out. A skater, one of our
  gardeners whose place depends on the clock, is there without a network too. The playground is not part of the map
  (`playground/layout.ts`), apart from the skate park. Balls and strolling characters are simulated by each client on
  its own; multiplayer needs an owner for each ball.
- Touch: a stick, a jump button, the skateboard and a hello (`TouchControls.tsx`) whenever the main pointer is coarse.
  The card at the gate post is the same as on a desktop, but smaller, and its rows are buttons without key hints. The
  view turns to where the stick points while the player walks, so one thumb is enough; a second finger, or standing
  still, leaves it to the player. The plot editor is a sheet at the bottom of an upright phone.
- Photo mode (`src/photo`): a full-screen window like the map, with its own limits for the camera (`limits.ts`). A
  picture is one extra frame at a fixed size through the same post-processing, whatever the resolution of the game is
  at that moment. `look/capture.ts` draws it and reads the canvas in the same task, so it is never shown. The reader
  has to encode the canvas (`toBlob`, `toDataURL`): `drawImage` from a WebGPU canvas gave an empty picture in headless
  Chromium.
- Sharing a picture: `photo/targets.ts` lists where it can go; a new place is one entry there. Posting on Bluesky needs
  `POST_SCOPE` (`plot/scopes.ts`), which is not part of the normal sign-in: the player is asked for it at the first
  post, and the picture and its text wait in IndexedDB until the browser comes back (`photo/pending.ts`). A session with
  more permissions than the game needs is kept. The build writes the client metadata from the same list
  (`plot/scopes.ts`).
- Feedback goes out by the player's own mail program (`app/feedback.ts`), because there is no server for it.
- Plain HTTP (the dev server opened from a phone on the local network): browsers have no Web Locks and no WebGPU
  there. The game runs on WebGL2 and without sign-in (`canSignIn` in `plot/auth.ts`).
- Sizes: characters are 1.5 m high (`avatar/size.ts`). They are drawn like children, 0.6 times as wide as high, so
  furniture and fences are sized for them and not for real people: a bench for two is 2.2 m long, plot borders are at
  most 0.97 m high (`BORDER_HEIGHT` in worldgen).
- Characters: rpg.actor has 2D sprite sheets only. A worker turns the front, side and back views of a sheet into a solid
  voxel figure, which walks and casts a shadow. Accounts without a sheet get one of our gardeners, drawn in the same
  sheet layout and at the usual size of a character there, 48 px high (`avatar/gardeners.ts`). At the start the game
  waits up to 8 s for the signed-in player's own sheet, so nobody sees themselves as a gardener first.
- Carried things: drawn into the sheet, a cup or a backpack is a flat patch on the body. Characters made with the
  generator of rpg.actor also have an `actor.rpg.generator` record with every layer as its own sheet. The game reads the
  layers for the hands and the back, takes them off the body and builds them as solids of their own (`avatar/props.ts`).
  A failed read of them only means the flat look. The record is parsed by hand, because more than a third of the
  records break the published lexicon. Buns, horns and long ears have no layer handling; `solid.ts` recognises them by
  their shape.
- Arms: slicing the drawing row by row makes body and arms one flat disc, and leaves hands floating. `avatar/arms.ts`
  finds the arms by the step in the outline under the hand, and each is built as one round limb. `rows.ts` reads the
  drawing, `solid.ts` fills the cubes, `paint.ts` prepares the colours, `voxel.ts` makes the mesh.
- Entities: an owner with an rpg.actor sheet stands in their garden (`avatar/Residents.tsx`) and is registered in
  `game.characters` with a live position. `plot/focus.ts` picks one focus, a plot, a character or a screen, and the card
  shows its actions: Message belongs to the character, and to the plot only when its owner is not around. Remote players
  can register the same way later.
- Apps and screens: `packages/core/src/apps` has one file per atproto app, with who it is and what the game can show of
  it: a `feed` to browse or `live` streams. The game reads these capabilities without knowing the app, so a new app is a
  new file and one line in `all.ts`. A plot can have a screen (`garden.profile.item.screen`), which shows one of them;
  placing it is the owner's consent. Its asset is stamped like all others, and the picture on the glass is the second
  path for things that change: a small canvas on a plane of its own, for the four screens nearest to the player
  (`screens/PlotScreens.tsx`), painted only when its content changes. `screens/Media.ts` keeps every answer for a while
  and holds the rules of what may be shown. The nearest focus wins; a screen has a shorter reach than a gate, so from
  the street the card is always the one of the plot. The player of another site loads in a frame after a press on play.
- Tour (`app/tour.ts`, steps in `app/firstSteps.ts`): offered to a new player, who can start or skip it; the help can
  start it again. Four cards, walk, follow the road, look at a garden, open the map, stand where the line of keys is
  otherwise. A step is over when the thing was done, in whatever order. The signpost beside the road names the town and
  offers the map and a journey to any garden.
- Things of our own that stand still (the case of the screen, the signpost, trampolines) share one shader
  (`createThingMaterial`), and take colour and surface from their vertices (`tint`). Constants instead made one shader
  per colour, which Firefox refused on WebGPU. So test new shaders in Firefox with WebGPU too.
- The public screen at the start (`screens/PublicScreen.tsx`, `PUBLIC_SCREEN` in `playground/layout.ts`) shows who is
  live on Streamplace. Everybody walks past it, so it is strict: accounts must be public, without an adult label and not
  opted out, and their warnings must be readable. A stream with a mild warning is listed in the window only; a strong or
  unknown one not at all. The game asks at most every two minutes, and only near the start. It relies on the warnings
  and labels being honest; there is no moderation of our own.
- Bodies: the player is a dynamic capsule. Everybody in `game.characters` within 20 m has a kinematic one
  (`player/CharacterBodies.tsx`), which follows the position that its owner writes, so remote players get one for free.
  The body stops beside the player instead of pushing them, strollers and the skater go around, and nobody can stand on
  a head.
- Contact: ecctrl says "on ground" up to 0.28 m above it, and a jump stands still at its top. `player/contact.ts`
  decides what counts as standing for the pose, the sounds and the trampolines. A trampoline throws only feet that touch
  it.
- Kerbs: retaining walls cross the gates of the plots, so their shape (`SOLID.KERB`) has a flat top and a sloping foot
  that the player walks up without a jump.
- Water to stand in: a fountain is a `basin`, a floor inside a wall of eight boxes, which the player jumps over.
  `world/waterLevel.ts` tells how high the water of ponds, basins and the sea stands at a point, from the triangles of
  the water itself. The sounds of steps and the skateboard, which does not swim, both ask it.
- Assets are R3F components (`apps/game/src/assets`, one per feature kind, with detail levels and variants). At
  startup the game renders each once, hidden, and keeps its triangles and colours as a template. Workers stamp the
  templates into one merged mesh per chunk (about one draw call per chunk). So a component may use shapes and plain
  colours only: hooks, animation, textures and per-plot state do not survive. Animated or interactive things (screens;
  later houses with state) take a second path: R3F objects of their own for the few plots near the player.
- Chunk streaming outside React: a worker pool (comlink) builds chunk meshes (`buildChunk` in `@profile-garden/assets`),
  stamping the asset templates into one merged mesh per chunk, and transfers typed arrays; the main thread integrates at
  most two chunks per frame, or as many as fit in 8 ms while a journey from the map ends. The detail rings are `RINGS`
  in `world/lod.ts` (full detail 2 chunks around the player in high quality, 1 in low). From 900 m on, 4 x 4 chunks (one
  data chunk) are a single far tile with an 8 m grid and only trees and buildings, which is what makes the longest view
  distance (3000 m, chosen in the settings; the default is 760 m) possible: 1,060 meshes instead of 5,600, filled in 5
  s. A chunk or tile that is no longer wanted stays until what replaces it has arrived. Merging matters because
  `WebGPURenderer` has a high cost per object. Heightfield colliders only for the 3 x 3 chunks around the player.
- Plot cards instead of name signs: worldgen places an invisible plot anchor on the gate post on the lattice +x side
  of each gate, and the game shows a card with the owner's name and actions over the nearest one (it moves to another
  plot once that one is 1 m nearer). Distances are measured from 3 m ahead of the player, so of two gates across a
  narrow lane the faced one wins. Names come from a `ProfileSource` (now the public AppView through core's
  `fetchProfiles`; later possibly the backend), requested for the plots around the player. Hidden, deleted and
  unknown accounts get no card, so the game does not single them out.
- Spawn and teleport: `?plot=<handle or DID>` and the search field in the menu (`/`) resolve the handle
  (`resolveHandle`), read one shard of the DID index, and the player starts or jumps in front of that plot, facing it.
- Map (`apps/game/src/map`): a canvas with pixel tiles at 2, 8, 32 and 128 m per pixel, painted in a worker from the
  same worldgen as the world. So it needs no baked images, and customized plots show up on it. It opens with the
  camera rising out of the garden, and far journeys fly over it (van Wijk paths). Search takes accounts and places.
  Places show their tags and description from the snapshot; `names.ts` makes up a name only for a group that has
  none (the fixture world).
- Journeys from the map: the player is moved when the map starts to fly, so the world there loads behind it. The map
  waits only for the ground the camera sees from the top (`arrive` in `app/travel.ts`), not for the whole view. A
  journey to a bare point ends at the nearest spot that is dry, outside of the blocks of a town and clear of solid props
  (`map/landing.ts`).
- Likes and markers (`map/marks.ts`): `garden.profile.like` and `garden.profile.marker` records in the player's own
  account, public like all records. A change shows at once and goes back to what the account holds when it cannot be
  saved. A like is about an account, so a new map does not touch it. A marker in a garden belongs to the garden too. A
  marker elsewhere keeps the version of the map, its coordinates and the way to it from the 8 gardens nearest to it. On
  another map it is where at least half of those gardens agree it is; if they do not, it is listed as lost and never
  drawn, and the player puts it somewhere new. The record is only rewritten when the player changes the marker. A
  `snapshotVersion` must therefore never be used for two different maps.
- Credits: `app/credits.ts` lists the art, services, data and code by others for the credits window, together with the
  asset manifest. A test fails when a dependency is missing there, and the build writes `licenses.md`.
- The About window (`src/about`) explains atproto and how the map is made. It loads when it is opened.
  `garden_map/about.py` writes its data from a build: counts, group names, a coarse raster of neighbourhoods and a
  sample of 14,000 gardens before and after placement, about 190 kB, without any account ids. The village in it only
  shows the idea and is not a copy of the sums.
- Measured on an RTX 5070 Ti: about 7 ms to build a chunk in a worker, 1.3 ms of main-thread work per frame. An
  integrated GPU (Firefox, WebGL2) keeps 60 fps standing but stutters when moving fast. A Radeon 610M, as a stand-in
  for a phone (Chromium, WebGPU, 1688 x 780): low quality 8 ms at the start and 12 ms at sea, high quality 23 and
  32 ms. Not measured on a real phone yet.

## Backend (decided, not built yet)

There will be a backend: Node.js with hono and oRPC, in `apps/server`. The split: whatever the client can do itself it
does, through `@profile-garden/core` (live profiles, handle resolution, the DID index). Heavy work that profits from a
shared cache goes to the backend: per-chunk batches of plot content (bios, customizations, integration activity),
indexers fed by Jetstream, and multiplayer. atproto stays the store for persistent player data such as plot
customizations. The game reads profiles through a `ProfileSource`, so a backend source can replace the AppView
without other changes. Plan, open in its details:

- An oRPC API for request/response calls (opt-out, customization writes, chunk content) and real-time rooms over
  WebSockets. Each room covers an area of the world (a group of data chunks); a client joins the rooms around it and
  receives nearby positions at about 10 Hz as small binary messages, interpolated on the client (interest management
  on the chunk grid).
- Message types and the API contract live in `@profile-garden/core`, like the snapshot schema.
- Until then the game keeps player state behind a small interface, so remote players can be added without rework.
- Browsers cannot use native gRPC. WebTransport (datagrams) would suit positions better than WebSockets; check its
  browser support before choosing it.

## Open

- Hidden accounts (`!no-unauthenticated`, about 15 %): the snapshot still lists their DID and plot. Recommended: run
  the `consent` exclusion before any public release.
- WebKit/Safari golden hash (WebKit does not start on the dev machine yet), and a full bake with names.
- Safari determinism, weak-GPU and mobile performance.
- Terrain variety and vegetation placement (in progress).
- The next map build: review of the current one and the plan in `docs/research/72-map-build-review.md`.
- Starter packs (A Blue Start dataset, 365.8k packs) as an external check of grouping quality; honour
  `app.bsky.graph.referencelistoptout`.
