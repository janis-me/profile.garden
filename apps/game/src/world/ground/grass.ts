// Grass blades around the player, one mesh and one draw call. The blades are a fixed random pattern over a square
// patch; the vertex shader moves each blade to the copy of the pattern nearest the camera, so blades stay put in the
// world while the patch follows the player. Height, density and colour come from the near-ground textures and the
// grass ground texture, so blades match the ground they grow from and fade out where it is not grass.
import { G } from '@profile-garden/worldgen';
import {
  attribute,
  cameraPosition,
  clamp,
  color,
  cos,
  Fn,
  float,
  floor,
  fract,
  int,
  ivec2,
  length,
  mix,
  mx_noise_float,
  select,
  sin,
  smoothstep,
  texture,
  textureLoad,
  transformNormalToView,
  uniformArray,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { windOffset } from '../../look/wind.ts';
import { GROUND_LOOK } from './look.ts';
import { type GroundTextures, groundShade, tintFactor } from './material.ts';
import { NEAR_SIZE, type NearGround } from './near.ts';

/** Vertices per blade: three pairs up the blade and the tip. */
const BLADE_VERTS = 7;
const BLADE_INDEX = [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6];
/** Wild flower colours: white, yellow, violet, pink (by share 35, 25, 20, 20 %). */
const BLOOMS = ['#f4f1e8', '#f2cf3c', '#9a6ad8', '#e8708c'];
/** Scale of the noise that gathers wild flowers into patches (1 / m). */
const FLOWER_PATCHES = 0.09;

/** Round places without grass, which no chunk knows (the playground). */
export interface Clearing {
  x: number;
  z: number;
  radius: number;
}
const MOST_CLEARINGS = 8;

export interface GrassOptions {
  /** Side of the patch around the player (m); blades fade out towards its edge. */
  patch: number;
  /** Blades per square metre. */
  density: number;
}

/** A blade pattern: per vertex the blade's random place in the patch and seed, and its place on the blade. */
function bladeGeometry({ patch, density }: GrassOptions): THREE.BufferGeometry {
  const grid = Math.round(patch * Math.sqrt(density));
  const count = grid * grid;
  const blade = new Float32Array(count * BLADE_VERTS * 3);
  const shape = new Float32Array(count * BLADE_VERTS * 2);
  const index = new Uint32Array(count * BLADE_INDEX.length);
  // a fixed LCG keeps the pattern the same on every load (visual only)
  let s = 0x9e3779b9;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let b = 0; b < count; b++) {
    const u = ((b % grid) + rand()) / grid;
    const v = (Math.floor(b / grid) + rand()) / grid;
    const seed = rand();
    for (let k = 0; k < BLADE_VERTS; k++) {
      const o = b * BLADE_VERTS + k;
      blade.set([u, v, seed], o * 3);
      const along = k === BLADE_VERTS - 1 ? 1 : Math.floor(k / 2) / 3;
      shape.set([along, k === BLADE_VERTS - 1 ? 0 : (k % 2) * 2 - 1], o * 2);
    }
    BLADE_INDEX.forEach((i, j) => {
      index[b * BLADE_INDEX.length + j] = b * BLADE_VERTS + i;
    });
  }
  const g = new THREE.BufferGeometry();
  // three needs a position attribute; the shader computes the real positions
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * BLADE_VERTS * 3), 3));
  g.setAttribute('blade', new THREE.BufferAttribute(blade, 3));
  g.setAttribute('shape', new THREE.BufferAttribute(shape, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

export function createGrass(
  near: NearGround,
  textures: GroundTextures,
  options: GrassOptions,
  clearings: readonly Clearing[],
): THREE.Mesh {
  const patch = options.patch;
  const blade = attribute('blade', 'vec3');
  const shape = attribute('shape', 'vec2');
  const along = shape.x;

  // the copy of the blade's place in the pattern nearest the camera
  const base = blade.xy.mul(patch);
  const cam = cameraPosition.xz;
  const root = base.add(floor(cam.sub(base).div(patch).add(0.5)).mul(patch));
  const local = root.sub(near.origin);
  const inside = local.x
    .greaterThanEqual(0)
    .and(local.y.greaterThanEqual(0))
    .and(local.x.lessThan(NEAR_SIZE - 1))
    .and(local.y.lessThan(NEAR_SIZE - 1));
  const g = clamp(local, vec2(0), vec2(NEAR_SIZE - 1.001));
  const i0 = ivec2(floor(g));
  const f = g.sub(floor(g));
  const h = (dx: number, dz: number) => textureLoad(near.height, i0.add(ivec2(dx, dz))).x;
  const y = mix(mix(h(0, 0), h(1, 0), f.x), mix(h(0, 1), h(1, 1), f.x), f.y);
  const cover = textureLoad(near.cover, ivec2(g.add(0.5)));

  const distance = length(root.sub(cam));
  const fade = smoothstep(patch * 0.5, patch * 0.32, distance);
  const open = uniformArray(
    Array.from({ length: MOST_CLEARINGS }, (_, i) => {
      const c = clearings[i];
      return c ? new THREE.Vector3(c.x, c.z, c.radius) : new THREE.Vector3(0, 0, -1);
    }),
    'vec3' as const,
  );
  const grows = Fn(() => {
    const free = float(1).toVar();
    for (let i = 0; i < clearings.length; i++) {
      const c = open.element(i);
      free.mulAssign(smoothstep(c.z, c.z.add(0.35), length(root.sub(c.xy))));
    }
    return free;
  })();
  const amount = smoothstep(0.35, 0.8, cover.w).mul(fade).mul(float(inside)).mul(grows);
  // a few blades are wild flowers instead: a thin stem with a head, more of them in patches
  const flowerShare = smoothstep(0.15, 0.6, mx_noise_float(root.mul(FLOWER_PATCHES)))
    .mul(0.12)
    .add(0.012);
  const flower = select(fract(blade.z.mul(53.17)).lessThan(flowerShare), float(1), float(0));
  const height = mix(mix(0.28, 0.62, blade.z), mix(0.36, 0.52, blade.z), flower).mul(amount);
  const flowerWidth = select(along.greaterThan(0.5), float(0.035), float(0.007));
  // the head takes the upper two rows of the blade: small, at the end of the stem
  const up = mix(along, select(along.greaterThan(0.5), along.sub(1).mul(0.5).add(1), along), flower);
  const width = mix(float(0.05).mul(along.oneMinus()), flowerWidth, flower).mul(amount);
  const yaw = blade.z.mul(37.7);
  const across = vec3(cos(yaw), 0, sin(yaw));
  const lean = vec3(sin(yaw), 0, cos(yaw).negate()).mul(up.mul(up).mul(height).mul(0.35));
  const p = vec3(root.x, y, root.y)
    .add(across.mul(shape.y).mul(width))
    .add(vec3(0, up.mul(height), 0))
    .add(lean);

  const material = new THREE.MeshLambertNodeMaterial();
  material.side = THREE.DoubleSide;
  material.positionNode = p.add(windOffset(p, up.mul(up).mul(1.4)));
  // lit like the ground below, so the field blends into the terrain at the fade-out
  material.normalNode = transformNormalToView(vec3(0, 1, 0));
  // root colour: the grass texture at the root, blurred (mip 5), with the terrain's tint and shade
  const tile = 1 / GROUND_LOOK.grass.tile;
  const ground = texture(textures.color, root.mul(tile)).depth(int(G.GRASS)).level(float(5)).rgb;
  const tinted = varying(ground.mul(tintFactor(cover.rgb, GROUND_LOOK.grass.tint)).mul(groundShade(root)));
  const tip = tinted.mul(vec3(1.35, 1.4, 1.1));
  const bladeColour = mix(tinted.mul(0.7), tip, varying(along));
  const pick = fract(blade.z.mul(91.7));
  const bloom = select(
    pick.lessThan(0.35),
    color(BLOOMS[0]),
    select(pick.lessThan(0.6), color(BLOOMS[1]), select(pick.lessThan(0.8), color(BLOOMS[2]), color(BLOOMS[3]))),
  );
  const head = varying(flower).mul(smoothstep(0.6, 0.65, varying(along)));
  material.colorNode = vec4(mix(bladeColour, varying(bloom), head), 1);

  const mesh = new THREE.Mesh(bladeGeometry(options), material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return mesh;
}
