// Materials of the world. Terrain: a splat of four world-space texture layers by per-vertex weights, stone projected
// triplanar, tinted by the per-vertex biome colour. Props: flat-shaded vertex colours.
import * as Comlink from 'comlink';
import { abs, attribute, Fn, int, mix, mx_noise_float, normalWorld, positionWorld, texture, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { LAYER_SIZE, LAYERS, TILE_METERS } from './groundTextures.ts';
import type { GroundTextureApi } from './groundTextures.worker.ts';

export async function createGroundTexture(): Promise<THREE.DataArrayTexture> {
  const worker = new Worker(new URL('./groundTextures.worker.ts', import.meta.url), { type: 'module' });
  try {
    const data = await Comlink.wrap<GroundTextureApi>(worker).generate();
    const tex = new THREE.DataArrayTexture(data, LAYER_SIZE, LAYER_SIZE, LAYERS.length);
    tex.format = THREE.RGBAFormat;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  } finally {
    worker.terminate();
  }
}

export function createTerrainMaterial(tex: THREE.DataArrayTexture): THREE.Material {
  const material = new THREE.MeshLambertNodeMaterial();
  material.colorNode = Fn(() => {
    const w = attribute('weights', 'vec4');
    const tint = attribute('tint', 'vec4').rgb;
    const p = positionWorld;
    const uv = p.xz.div(TILE_METERS);
    const layer = (i: number, at = uv) => texture(tex, at).depth(int(i)).rgb;
    const n = abs(normalWorld);
    const bw = n.mul(n).mul(n).mul(n);
    const stone = layer(2, p.zy.div(TILE_METERS))
      .mul(bw.x)
      .add(layer(2).mul(bw.y))
      .add(layer(2, p.xy.div(TILE_METERS)).mul(bw.z))
      .div(bw.x.add(bw.y).add(bw.z));
    const tintSoft = mix(vec3(1), tint, 0.35).mul(1.25);
    const c = layer(0)
      .mul(mix(vec3(1), tint, 0.7))
      .mul(1.15)
      .mul(w.x)
      .add(layer(1).mul(tintSoft).mul(w.y))
      .add(stone.mul(tintSoft).mul(w.z))
      .add(layer(3).mul(w.w));
    // large-scale variation against visible tiling
    return c.mul(mx_noise_float(p.xz.mul(0.03)).mul(0.12).add(1));
  })();
  return material;
}

export function createPropMaterial(): THREE.Material {
  const material = new THREE.MeshLambertNodeMaterial({ vertexColors: true });
  material.flatShading = true;
  return material;
}
