// The terrain material. Per fragment: read the 4 nearest control texels of the chunk (ground/control.ts), sum their
// base and overlay shares into one weight per ground material, keep the two strongest, and blend those two by their
// texture heights, so stones show through dirt instead of cross-fading. Textures are sampled in world space (no seams
// between chunks); steep faces add a side projection. Normals come from the textures' normal maps.
import { POND_DEPTH } from '@profile-garden/assets';
import { RENDER_CHUNK, WATER_LEVEL } from '@profile-garden/core';
import { GROUND } from '@profile-garden/worldgen';
import * as Comlink from 'comlink';
import {
  abs,
  attribute,
  cameraPosition,
  clamp,
  dot,
  Fn,
  float,
  floor,
  If,
  int,
  ivec2,
  length,
  max,
  mix,
  mx_noise_float,
  normalize,
  normalLocal,
  positionLocal,
  positionWorld,
  select,
  smoothstep,
  texture,
  textureLoad,
  transformNormalToView,
  uniform,
  uniformArray,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { DEEP, FOAM, underWater } from '../../look/water.ts';
import type { ControlSlot } from './control.ts';
import { GROUND_LOOK, type GroundLook, groundFiles } from './look.ts';
import type { GroundTextureApi } from './textures.worker.ts';

const TEXTURE_SIZE = 512;
/** How far texture heights push one material through the other at a transition (in weight units). */
const HEIGHT_BLEND = 0.22;
const NORMAL_STRENGTH = 0.9;

export interface GroundTextures {
  color: THREE.DataArrayTexture;
  data: THREE.DataArrayTexture;
}

function arrayTexture(pixels: Uint8Array, size: number, layers: number, srgb: boolean): THREE.DataArrayTexture {
  const tex = new THREE.DataArrayTexture(pixels, size, size, layers);
  tex.format = THREE.RGBAFormat;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export async function loadGroundTextures(): Promise<GroundTextures> {
  const worker = new Worker(new URL('./textures.worker.ts', import.meta.url), { type: 'module' });
  try {
    const layers = await Comlink.wrap<GroundTextureApi>(worker).load(groundFiles(), TEXTURE_SIZE);
    return {
      color: arrayTexture(layers.color, layers.size, GROUND.length, true),
      data: arrayTexture(layers.data, layers.size, GROUND.length, false),
    };
  } finally {
    worker.terminate();
  }
}

/** The chunk mesh's control slot; ChunkManager sets it on every terrain mesh. */
export interface TerrainUserData {
  groundSlot: ControlSlot;
}

type V2 = THREE.Node<'vec2'>;
type V3 = THREE.Node<'vec3'>;
type V4 = THREE.Node<'vec4'>;
type F = THREE.Node<'float'>;

/** Recolours by the biome tint: its hue only, so the texture keeps its brightness. Shared with ground cover. */
export const tintFactor = (tint: V3, strength: F | number) =>
  mix(vec3(1), tint.div(max(dot(tint, vec3(1 / 3)), 0.05)), strength);

/** Large-scale brightness variation of the ground against visible tiling. Shared with ground cover. */
export const groundShade = (xz: V2) =>
  mix(0.86, 1.08, mx_noise_float(xz.mul(0.018)).mul(0.5).add(0.5)).add(mx_noise_float(xz.mul(0.11)).mul(0.05));

export function createTerrainMaterial(textures: GroundTextures, control: THREE.DataTexture): THREE.Material {
  /** One value per ground material, indexed by material id in the shader. */
  const perMaterial = (value: (look: GroundLook) => number) =>
    uniformArray(
      GROUND.map(n => value(GROUND_LOOK[n])),
      'float' as const,
    );
  const tileScale = perMaterial(l => 1 / l.tile);
  const tintStrength = perMaterial(l => l.tint);
  const roughness = perMaterial(l => l.roughness);
  const slot = uniform(new THREE.Vector3()).onObjectUpdate(
    ({ object }) => (object?.userData as TerrainUserData | undefined)?.groundSlot,
  );

  const geometryNormal = normalize(normalLocal);
  const sideWeight = smoothstep(0.22, 0.45, float(1).sub(abs(geometryNormal.y)));
  const sideUv = select(abs(geometryNormal.x).greaterThan(abs(geometryNormal.z)), positionWorld.zy, positionWorld.xy);

  /** One material's colour and data (normal x, y, height), top projection blended with the side projection. */
  const sampleLayer = (id: F): [V4, V4] => {
    const layer = int(id);
    const k = tileScale.element(layer);
    const top = positionWorld.xz.mul(k);
    const side = sideUv.mul(k);
    const color = mix(
      texture(textures.color, top).depth(layer),
      texture(textures.color, side).depth(layer),
      sideWeight,
    );
    const data = mix(texture(textures.data, top).depth(layer), texture(textures.data, side).depth(layer), sideWeight);
    return [color, data];
  };

  /** The two strongest ground materials at the fragment and their weights: (id1, id2, w1, w2). */
  const strongest = Fn(() => {
    // the four control texels around the fragment, with bilinear weights
    const cells = float(RENDER_CHUNK).div(slot.z);
    const g = clamp(positionLocal.xz.div(slot.z), vec2(0), vec2(cells.sub(1e-3)));
    const i0 = floor(g);
    const f = g.sub(i0);
    const origin = ivec2(slot.xy.add(i0));
    const accA = vec4(0).toVar();
    const accB = vec4(0).toVar();
    const add = (t: V4, w: F) => {
      const base = t.x.mul(255);
      const overlay = t.y.mul(255);
      const share = t.z;
      const ids = vec4(0, 1, 2, 3);
      const onehot = (id: F, offset: number) => max(float(1).sub(abs(ids.add(offset).sub(id))), 0);
      accA.addAssign(
        onehot(base, 0)
          .mul(w.mul(share.oneMinus()))
          .add(onehot(overlay, 0).mul(w.mul(share))),
      );
      accB.addAssign(
        onehot(base, 4)
          .mul(w.mul(share.oneMinus()))
          .add(onehot(overlay, 4).mul(w.mul(share))),
      );
    };
    const fx = f.x;
    const fz = f.y;
    add(textureLoad(control, origin), fx.oneMinus().mul(fz.oneMinus()));
    add(textureLoad(control, origin.add(ivec2(1, 0))), fx.mul(fz.oneMinus()));
    add(textureLoad(control, origin.add(ivec2(0, 1))), fx.oneMinus().mul(fz));
    add(textureLoad(control, origin.add(ivec2(1, 1))), fx.mul(fz));

    // the two strongest materials
    const w1 = float(-1).toVar();
    const id1 = float(0).toVar();
    const w2 = float(-1).toVar();
    const id2 = float(0).toVar();
    const components = [accA.x, accA.y, accA.z, accA.w, accB.x, accB.y, accB.z, accB.w];
    components.slice(0, GROUND.length).forEach((wk, k) => {
      If(wk.greaterThan(w1), () => {
        w2.assign(w1);
        id2.assign(id1);
        w1.assign(wk);
        id1.assign(k);
      }).ElseIf(wk.greaterThan(w2), () => {
        w2.assign(wk);
        id2.assign(k);
      });
    });
    return vec4(id1, id2, w1, max(w2, 0));
  });

  const pick = strongest().toVar('groundPick');
  const id1 = pick.x;
  const id2 = pick.y;
  const [c1, d1] = sampleLayer(id1);
  const [c2, d2] = sampleLayer(id2);
  // height blend: the share of the second material after both are lifted by their texture heights
  const total = max(pick.z.add(pick.w), 1e-4);
  const a = pick.z.div(total).add(d1.z);
  const b = pick.w.div(total).add(d2.z);
  const top = max(a, b).sub(HEIGHT_BLEND);
  const ba = max(a.sub(top), 0);
  const bb = max(b.sub(top), 0);
  const share = bb.div(max(ba.add(bb), 1e-4)).toVar('groundShare');

  const strength = mix(tintStrength.element(int(id1)), tintStrength.element(int(id2)), share);
  const albedo = mix(c1.rgb, c2.rgb, share)
    .mul(tintFactor(attribute('tint', 'vec4').rgb, strength))
    .mul(groundShade(positionWorld.xz));

  // normal: the blended tangent-space normal on the top projection (x along world x, y along world z), faded out on
  // steep faces where the side projection has no matching frame
  const ts = mix(d1.xy, d2.xy, share).mul(2).sub(1).mul(NORMAL_STRENGTH).mul(sideWeight.oneMinus());
  const normal = normalize(vec3(geometryNormal.x.add(ts.x), geometryNormal.y, geometryNormal.z.sub(ts.y)));

  const material = new THREE.MeshStandardNodeMaterial();
  material.metalness = 0;
  // under the sea, rivers and lakes, or under a pond (the fourth tint byte)
  const pond = attribute('tint', 'vec4')
    .a.mul(POND_DEPTH.max - POND_DEPTH.min)
    .add(POND_DEPTH.min);
  const sea = float(WATER_LEVEL).sub(positionWorld.y);
  const depth = max(sea, pond);
  const foamWidth = select(pond.greaterThan(sea), float(FOAM.pond), float(FOAM.sea));
  const slope = length(geometryNormal.xz).div(max(geometryNormal.y, 0.1));
  material.colorNode = Fn(() => {
    const colour = albedo.toVar();
    // most ground is far from any water and skips all of this
    If(depth.greaterThan(POND_DEPTH.min), () => {
      colour.assign(
        underWater(colour, positionWorld.xz, depth, slope, cameraPosition.sub(positionWorld).length(), foamWidth),
      );
    });
    return vec4(colour, 1);
  })();
  // deep ground ends up like the seabed (look/water.ts), so chunks of the two materials meet without a line
  const deep = smoothstep(1, DEEP * 0.8, depth);
  material.normalNode = transformNormalToView(normalize(mix(normal, vec3(0, 1, 0), deep)));
  material.roughnessNode = mix(mix(roughness.element(int(id1)), roughness.element(int(id2)), share), 1, deep);
  return material;
}
