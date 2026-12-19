# 63: Ground material, look and asset organisation

Status: research and proposal, 2026-12-12; the control map, ground materials, grass, wind and post-processing are
built (see `docs/architecture.md`, Game). Built differently: textures ship as 512 px JPG pairs (not KTX2) and the
control map is per vertex of the terrain grid. Builds on 60 (terrain prototype), 61 (variety and scatter) and 90
(art sources). Section 1 describes the code before this work. The proposed `packages/art` became part of
`packages/assets`.

## 1. Where the ground is today

- worldgen writes 4 weights per terrain vertex (grass, dirt, stone, path) plus a biome tint. The weights live on the
  mesh, so their resolution is the mesh resolution: 1 m near, 2 m and 4 m in the far rings.
- The game samples one 256 px procedural texture array (generated in a worker) in world space, triplanar for stone,
  plus `mx_noise_float` against tiling.
- Weak points seen in 60: dirt patches are soft blobs (vertex interpolation over 1 m), grass tiles visibly at low
  angles, and there is no lighting detail at all (no normal maps, no height, no shadows).
- It does not grow: a fifth material means a new vertex attribute, a new shader branch and a worldgen change. Ground
  detail also gets coarser with every LOD ring, because it is tied to vertices.

## 2. Options for a ground that grows

| Approach                                                     | Materials | Detail independent of mesh LOD | Cost                                 | Paintable later |
| ------------------------------------------------------------ | --------- | ------------------------------- | ------------------------------------ | --------------- |
| More weight channels per vertex (2 x vec4)                   | about 8   | no                              | 8 samples per pixel                  | no              |
| Material ids per triangle (Catlike Coding hex map style)     | any       | no                              | 3 samples, needs unshared vertices   | no              |
| Per-chunk control map: base id, overlay id, blend per texel  | 32-256    | yes                             | up to 8 samples near, 1-2 far        | yes             |
| Virtual texture (bake the blend into a cached texture)       | any       | yes                             | cheap per pixel, complex cache code  | yes             |

Recommendation: the control map. It is what Godot's Terrain3D ships (a 32-bit texel with a 5-bit base id, a 5-bit
overlay id, an 8-bit blend and extra bits for UV rotation and scale), and it fixes three problems at once: materials
are a number, not an attribute; ground detail stays at control-map resolution on every LOD ring; and a plot owner can
later paint paths and flower beds into it (user customization) without touching the mesh. A virtual texture is the
step after this if per-pixel cost becomes a problem; not for v1.

### 2.1 Proposed design

- worldgen gets a `ground` layer that writes a control map per render chunk: 0.5 m per texel, so 144 x 144 texels per
  72 m chunk plus a 1 texel border for filtering across chunk edges. RGBA8 per texel: base material id, overlay id,
  blend (0-255), and a flags byte (UV rotation index, wet, later "painted by owner"). About 85 KB per chunk, built in
  the existing worker. It stays a pure function of the same inputs, so it stays deterministic.
- The material registry becomes data: `GROUND_MATERIALS` in worldgen (id, name, tile size in metres, triplanar or not,
  scatter rule) and the matching texture layers in the game. A new material is one registry entry plus one texture.
- The game uploads each chunk's control map into a slot of one shared `DataArrayTexture` (a pool sized to the loaded
  chunk count), and the chunk mesh carries its slot index as a vertex attribute or per-object uniform. So all terrain
  keeps one material and one pipeline.
- Shader (TSL, `MeshStandardNodeMaterial`): read the 4 nearest control texels, do the bilinear blend by hand (ids
  must not be filtered), and for each texel blend base and overlay by height. Far rings sample only the dominant
  material of the nearest texel.
- Per-vertex tint stays (biome colour is low frequency and fine on vertices). The vertex weights go away.

### 2.2 Textures and "height maps"

Each ground material gets two layers in two texture arrays:

- albedo (RGB) plus height (A)
- normal (RG), roughness (B), AO (A)

What the height channel buys us, in order of value:

1. Height blending: at a transition the texel with the higher height wins, so stones poke through dirt and grass
   grows between cobbles instead of a soft cross-fade. This is the biggest single step from "splat" to "looks good",
   and it costs one extra compare per pair.
2. Normal maps: lighting detail from the sun, which matters as soon as shadows and low sun angles exist.
3. Parallax occlusion mapping for cobbles and paving, near only. Several extra samples per pixel; optional, later.
4. Real displacement: WebGPU has no tessellation, and our heights come from the CPU, so true displaced ground would
   mean a finer CPU mesh. Not worth it. Geometric detail comes from scattered rocks, pebbles and grass instead (2.4).

Sources: ambientCG and Poly Haven (both CC0) ship colour, displacement, normal, roughness and AO for every material,
so packing is a script, not hand work. Size: 512 px per layer with mipmaps and linear filtering for ground. Choose
this over 64-128 px nearest filtering for ground only: at grazing angles nearest-filtered ground shimmers and reads as
Minecraft, not Valheim. Props and buildings can still use low-res nearest textures. This is a style choice to confirm.
Ship as KTX2 (Basis) so the GPU keeps them compressed; drei `useKTX2` and three's `KTX2Loader` both work on WebGPU.

### 2.3 Tiling

- Per control texel: a random UV rotation (from the flags byte) and the macro noise we already have. Cheap and
  breaks most repetition.
- Hex tiling (Heitz and Neyret, simplified by Mikkelsen) hides repetition best but costs 3 samples per layer. No TSL
  port exists (the npm `three-hex-tiling` patches WebGL shaders). Write it only for the grass layer and only near,
  if rotation is not enough.
- Triplanar only where the slope needs it (steep faces), as a branch, not for every pixel.

### 2.4 Ground cover (the part that sells it)

Textures alone never make ground look rich. What does:

- Grass: GPU-instanced blades in a ring around the player (about 30-60 m), density and colour read from the control
  map (only where grass is the base material), wind in the vertex shader, fade-out into the grass texture at the ring
  edge. Bruno Simon's folio-2025 `Grass.js` (MIT) is the reference.
- Clutter: pebbles, twigs, flowers and small plants scattered by material (scatter rule in the registry), instanced,
  near only.
- Rocks and boulders stay chunk features, but get a slightly sunk base and a material that blends their bottom into
  the ground colour.

This is the "second render path" from `docs/architecture.md`: instanced and animated, near the player, outside the
merged chunk meshes.

## 3. Light and post-processing

`@react-three/postprocessing` and `postprocessing` are built on WebGL `EffectComposer` and do not work with
`WebGPURenderer` (30 already ruled them out). The WebGPU equivalent is three's own node post-processing:
`RenderPipeline` (renamed from `PostProcessing` in r183; both exist in r187) with TSL passes from
`three/examples/jsm/tsl/display/`. Present in our r187: `GTAONode` (ambient occlusion), `BloomNode`,
`DepthOfFieldNode`, `GodraysNode`, `Lut3DNode` (colour grade), `SMAANode`, `FXAANode`, `TRAANode`, `SSRNode`. In R3F
this is a small component that builds the pipeline once and renders it in `useFrame` with priority 1.

Order of work, each step visible on its own:

1. Sun and sky: `SkyMesh` (node version) driving the sun direction, `CSMShadowNode` cascaded shadows on the sun,
   hemisphere or environment light matched to the sky, AgX tone mapping.
2. Fog: height fog plus distance fog, coloured from the sky near the horizon (three example `webgpu_fog_height`).
3. Post: GTAO, bloom (low strength), a LUT colour grade, SMAA. Depth of field only if it stays cheap.
4. Then the ground material (section 2), then ground cover and wind.

Lighting comes first because every later art decision (texture brightness, palette) is judged under it.

## 4. Assets: organisation and procedural parts

Proposed layout (top level stays `apps/` and `packages/`):

- `packages/art`: source assets as downloaded (glTF, textures), a `manifest` listing every asset (id, source pack,
  author, URL, licence, files, where it is used), `CREDITS.md` generated from it, and a `pnpm` script that packs the
  game files: KTX2 texture arrays, glTF with meshopt. Only CC0 and CC-BY; no CC-BY-SA, no NC, no Synty.
- `apps/game/src/assets`: one R3F component per asset as today, loading the packed files with `useGLTF` / `useKTX2`.
  `TemplateBaker` learns UVs and a texture layer index (the vertex format change from the previous plan).

Procedural assets, useful now and for customization later:

- Fences, hedges and walls: already parametric (span plus post); add a few styles as parameters.
- Trees: three r187 ships `TreeGenerator` (`examples/jsm/generators/TreeGenerator.js`): deterministic per seed,
  branches only, as one geometry with position and normal. We add foliage (cards or blobs with a leaf texture) and a
  wind weight per vertex. A handful of seeds per species, baked once at startup like the other templates. Hand-made
  Quaternius or KayKit trees remain the fallback if generated ones do not look good enough.
- `ForestGenerator` in the same folder is a single-mesh instanced forest of icospheres; useful only as a far-ring
  reference.

## Sources

- Terrain3D control map format: https://terrain3d.readthedocs.io/en/latest/docs/controlmap_format.html and shader
  design: https://terrain3d.readthedocs.io/en/stable/docs/shader_design.html
- Catlike Coding, hex map part 14 (texture arrays and terrain indices): https://catlikecoding.com/unity/tutorials/hex-map/part-14/
- Advanced terrain texture splatting (height blending): https://www.gamedev.net/tutorials/programming/graphics/advanced-terrain-texture-splatting-r3287/
- Jason Booth, Stochastic Texturing: https://medium.com/@jasonbooth_86226/stochastic-texturing-3c2e58d76a14
- Mikkelsen, hex tiling (JCGT 2022): https://jcgt.org/published/0011/03/05/paper-lowres.pdf
- Unity Shader Graph terrain samples (hex tiling sample counts): https://docs.unity3d.com/Packages/com.unity.shadergraph@17.3/manual/Shader-Graph-Sample-Terrain-Components.html
- three-hex-tiling: https://www.npmjs.com/package/three-hex-tiling
- three.js manual, post-processing with WebGPURenderer: https://threejs.org/manual/en/webgpu-postprocessing
- three r187 sources in `node_modules/three`: `examples/jsm/tsl/display/`, `examples/jsm/generators/TreeGenerator.js`,
  `examples/jsm/csm/CSMShadowNode.js`, `src/renderers/common/RenderPipeline.js`
