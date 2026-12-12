# Asset and shader research for profile.garden (2026-12-12)

Legend: [V] = license or fact checked on the source page or API today. [U] = not verified (page blocked, or from memory/secondary source).

## 1. Low-poly 3D model packs

| Source | License | Size | Style fit | Formats |
|---|---|---|---|---|
| Quaternius (quaternius.com) | Per pack: CC0 or "QAL" [V, FAQ]. QAL forbids direct resale; full QAL text not found [U] | Many free packs | Very good. Clean low-poly, flat or atlas colours | FBX, OBJ, glTF, Blend [V on pack pages] |
| - Stylized Nature MegaKit | CC0 [V] | 116 models: 40 trees, 35 plants/flowers, 27 rocks | Best nature fit; source tier has grass and leaf shaders | FBX, OBJ, glTF |
| - Medieval Village MegaKit | CC0 [V] | 304 modular pieces | Village and town houses | FBX, OBJ, glTF |
| - Also listed: Ultimate Crops, Farm Buildings, Medieval Village Pack, Simple/Ultimate Buildings, Ultimate Nature | per pack, check .txt [U] | | Farm and garden | |
| Kenney (kenney.nl) | CC0 for all asset-page assets [V, support page] | Nature Kit 330 assets [V], Fantasy Town Kit 160 assets [V], Survival Kit, City Kit (Roads) | Good, very simple, flat colours; slightly toy-like | Usually GLB, FBX, OBJ [U, pages blocked curl] |
| KayKit (Kay Lousberg, kaylousberg.itch.io) | Forest Nature Pack: CC0 [V]. Other packs not checked [U] | Forest: 100+ models free; paid tiers to ~1,500 incl. recolours | Good; uses one 1024 px gradient atlas, can go to 128 px [V]. Ideal for merged chunks | FBX, glTF, OBJ |
| - Other KayKit packs | [U] | Medieval Hexagon, City Builder Bits, Resource Bits, Furniture Bits | | |
| Poly Pizza (poly.pizza) | Per model Creative Commons, mixed CC0 and CC-BY [V that ToS points to per-model CC; mix from memory U] | 10,800+ models [V] | Mixed quality, much from Google Poly and Quaternius | glTF/GLB, FBX, OBJ [U] |
| Sketchfab | Per model. CC licenses incl. CC0, CC-BY, NC. Sketchfab "Standard" license forbids distributing as stand-alone files (sec. 2.2b) [V] | Huge | Mixed | glTF, original |
| itch.io CC0 tag | Per pack | Large | Mixed | Mixed |
| OpenGameArt | CC0, CC-BY, CC-BY-SA, OGA-BY, GPL [U, site blocked; secondary sources] | Large | Mixed, older | Mixed |
| Poly Haven models | CC0 [V] | 522 models, 110 in "nature" [V, API] | Poor fit: photoreal, high-poly | glTF, Blend, FBX [U] |
| Synty | Commercial EULA. "You must not share the source files of any Assets outside your team"; may not share assets except as permitted [V]. Officially supports only Unity and Unreal [V] | Large | Good style | FBX |

Synty verdict: shipping inside a built game is allowed, but a public open-source repo containing the meshes would share the files outside your team. Not usable for an open repo. A browser build also exposes raw GLB files to anyone; the EULA does not address this [U, ask Synty].

Sketchfab: use the license filter in the search UI (announced in the "license filters" blog post). I did not find a documented URL parameter [U].

## 2. Textures

- Poly Haven textures: CC0 [V], 875 textures [V, API]. Photoreal PBR, 1k-16k. Usable as a base if you downscale to 64-128 px and quantize colours.
- ambientCG: CC0 [V], 2,062 materials [V, API]. Same use as Poly Haven; good grass, dirt, gravel, rock, snow, paving, road.
- Screaming Brain Studios "Tiny Texture Pack": CC0 [V], 125 textures (brick, wood, tile, roof, grass) at 128, 256 and 512 px. Other Tiny Texture Packs exist [U names]. Very good fit for buildings.
- sketchybot "Pixel Art Seamless Textures" (PAST): CC0 [V], 9 textures (dirt, grass, stone, water, wood, bricks, ...), tiny. Size not stated [U].
- Kenney Voxel Pack: CC0 [V], 190 assets, 128 x 128 [V]. Minecraft-like block tiles; contents not confirmed [U].
- itch.io CC0 textures list: https://itch.io/game-assets/newest/assets-cc0/tag-textures (check each pack).
- Tilecraft packs (32 x 32, seamless) exist on itch.io; license not shown [U].

For a Valheim look, texture bake-down of ambientCG/Poly Haven to 64-128 px (nearest filter, small palette) gives more control and consistent style than mixing many pixel packs.

## 3. Shader references (three.js WebGPU / TSL)

Official examples (all present in threejs.org/examples/files.json today [V]):
- Shadows for large worlds: `webgpu_shadowmap_csm` with `CSMShadowNode` (addon `three/addons/csm/CSMShadowNode.js`; the old `CSM` is WebGL-only) [V docs]. Also `webgpu_shadowmap_vsm`, `webgpu_shadowmap_array`, `webgpu_shadow_contact`.
- Fog: `webgpu_fog_height`, `webgpu_custom_fog`, `webgpu_custom_fog_scattering`, `webgpu_postprocessing_fog`.
- Sky: `webgpu_sky`. Water: `webgpu_water`, `webgpu_backdrop_water`, `webgpu_ocean`, `webgpu_compute_water`.
- Toon lighting: `webgpu_materials_toon`.
- Terrain: `webgpu_tsl_procedural_terrain`; texture arrays: `webgpu_textures_2d-array` (and `_compressed`), KTX2: `webgpu_loader_texture_ktx2`.
- AO: `webgpu_postprocessing_ao` (GTAO). Occlusion dither: `webgpu_tsl_occlusion_dither`.
- Triplanar: TSL has `triplanarTexture` / `triplanarTextures` in `src/nodes/utils/TriplanarTextures.js` [V].
- Instancing for grass: `webgpu_instance_mesh`, `webgpu_instance_uniform`.

Open repos:
- Bruno Simon, folio-2025 (MIT [V]): WebGPU + TSL. `sources/Game/World/Grass.js` (instanced grass, TSL), `Wind.js`, `Foliage.js`, `Fog.js`, `Water.js`, `Terrain.js`. The closest modern reference for wind grass in TSL.
- takram three-geospatial (MIT [V]): physically based atmosphere and clouds for three.js, with a `webgpu` path. Possibly overkill for stylized sky.
- THREE-CustomShaderMaterial (MIT [V]): extends built-in materials, but it targets the GLSL/WebGLRenderer path. With TSL you extend `MeshStandardNodeMaterial` via `positionNode`, `colorNode` instead, so CSM is mostly not needed.
- "Sundial" paged virtual sun shadows for WebGPURenderer (MIT, per forum post title [U]): https://discourse.threejs.org/t/sundial-paged-virtual-sun-shadows-for-three-js-webgpurenderer-mit-on-npm/94912
- Baked vertex AO: no single canonical repo found. Common approach: bake AO per template in Blender (Bake to vertex colours) or compute it at template bake time with ray casts; store in the `color` attribute; multiply in the material.

## 4. Tools for own assets

- Blockbench (GPL-3.0 [V]): blocky low-poly models with pixel textures, paint in app, exports glTF. Very good fit for a Minecraft-shader look; free.
- Blender: free. Low-poly flow: model, UV to a shared palette/gradient atlas (KayKit style), bake AO to vertex colours, export glTF. Supports batch export via Python.
- Material Maker (MIT [V]): node-based procedural textures (Godot-based); export a material, then downscale for the pixel look.
- Asset Forge (by Kenney): paid block-assembly modeler using Kenney-style parts; exports OBJ/FBX/glTF [U on price and formats].

## 5. Recommendation and Valheim look

Start with:
1. Quaternius (Stylized Nature MegaKit, Medieval Village MegaKit, crops and farm packs): CC0, glTF, consistent, covers trees, plants, rocks, houses.
2. KayKit Forest Nature Pack: CC0, one gradient atlas, ideal for one-draw-call chunks. Kenney Nature and Fantasy Town Kits as fillers (fences, props).
3. Textures: ambientCG (CC0) downscaled to 64-128 px for terrain; Screaming Brain Tiny Texture Pack (CC0) for roofs, walls, wood.

Avoid Synty for an open repo. With CC-BY content, keep a credits file; avoid CC-BY-SA and NC.

How Valheim gets its look:
- Origin: the style was a practical choice so one person (Richard Svensson) could make all art; CEO quote via PCGamesN, art director Robin Eyre said it had to be "as simple as possible but as inviting as possible" [secondary sources]. Team members like PS1-era graphics.
- Textures: low-res textures with visible texels; fans call the look PS1-like and make HD packs, which shows the low-res look is a choice. A Steam forum thread discusses whether filtering is off; no official statement on point filtering [U].
- Lighting and atmosphere carry the image: strong directional light, heavy fog, depth of field, weather, dust particles. A Patreon recreation lists terrain, vegetation, fog, dust, water, sky and weather as the key elements. No official frame breakdown found [U].
- Practical translation: nearest-filtered 32-128 px textures in a texture array, per-vertex colour variation and baked AO, CSMShadowNode sun shadows, height fog plus distance fog matched to the sky colour, wind sway in `positionNode`, bloom and a colour grade in post.

## Sources

- https://kenney.nl/support, https://kenney.nl/assets/nature-kit, https://kenney.nl/assets/fantasy-town-kit, https://kenney.nl/assets/voxel-pack
- https://quaternius.com/faq.html, https://quaternius.com/packs/stylizednaturemegakit.html, https://quaternius.com/packs/medievalvillagemegakit.html
- https://kaylousberg.com/game-assets, https://kaylousberg.itch.io/kaykit-forest
- https://poly.pizza/, https://poly.pizza/docs/tos
- https://sketchfab.com/licenses, https://sketchfab.com/blogs/community/refine-downloadable-model-searches-with-new-license-filters
- https://syntystore.com/pages/end-user-licence-agreement, https://syntystore.com/community/faq
- https://polyhaven.com/license, https://api.polyhaven.com/assets?type=models
- https://docs.ambientcg.com/license/, https://ambientcg.com/api/v2/full_json
- https://screamingbrainstudios.itch.io/tiny-texture-pack, https://sketchybot.itch.io/past
- https://opengameart.org/content/faq (blocked), https://www.wikipedia.org/wiki/Open_Game_Art
- https://threejs.org/examples/files.json, https://threejs.org/docs/pages/CSMShadowNode.html, https://github.com/mrdoob/three.js/blob/dev/src/nodes/utils/TriplanarTextures.js
- https://github.com/brunosimon/folio-2025, https://github.com/takram-design-engineering/three-geospatial, https://github.com/FarazzShaikh/THREE-CustomShaderMaterial
- https://github.com/JannisX11/blockbench, https://www.materialmaker.org/, https://github.com/RodZill4/material-maker
- https://www.pcgamesn.com/valheim/indie-game-works-chapter, https://www.pockettactics.com/valheim/interview, https://screenrant.com/valheim-good-graphics-lighting-low-resolution-textures/, https://steamcommunity.com/app/892970/discussions/0/3033725780704817455, https://www.patreon.com/posts/97098430, https://www.dsogaming.com/mods/valheim-gets-a-new-1-1gb-hd-texture-pack-overhauling-most-of-its-textures
