// Draws one map tile as pixels, from the same world generation as the 3D world: the ground of every pixel, light from
// the north-west, water, and on the finest level the features (trees, fences, roofs). Few colours with an ordered
// dither between them, like the rest of the pixel art. Runs in tile.worker.ts.
import {
  AXIS_X,
  AXIS_Z,
  CELL,
  type Chunk,
  gapKind,
  gapWidth,
  hash01,
  hash32,
  locate,
  newLocated,
  type P2,
  RENDER_CHUNK,
  STREET,
  toLattice,
  WATER_LEVEL,
} from '@profile-garden/core';
import {
  type Ctx,
  type CustomPlots,
  chunkFeatures,
  createCtx,
  G,
  K,
  materials,
  newMacroSample,
  newSample,
  STRIDE,
  sample,
  sampleMacro,
  tintOf,
  type World,
} from '@profile-garden/worldgen';
import { LEVELS, type TileId, tileSize } from './levels.ts';
import type { Bounds } from './view.ts';

type Rgb = readonly [number, number, number];

const hex = (code: string): Rgb => {
  const n = Number.parseInt(code.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};

/** Colour of each ground material (indexed like GROUND in worldgen); grass takes the tint of its biome instead. */
const GROUND_COLOURS: readonly Rgb[] = [
  hex('#8dbb58'),
  hex('#b98f5c'),
  hex('#9c958a'),
  hex('#e0cb9c'),
  hex('#8a5e3b'),
  hex('#ecd9a0'),
  hex('#d3c4a0'),
];
const WATER: readonly Rgb[] = [hex('#86cfd6'), hex('#5fb2cf'), hex('#4796c0')];
const FOAM = hex('#d9f1e6');

/** The gardens of a town where single plots are too small to draw: lawns, trees, beds, flowers and roofs. */
const GARDENS: readonly Rgb[] = [
  hex('#86a94f'),
  hex('#6f9a45'),
  hex('#98b75c'),
  hex('#5f8a3e'),
  hex('#a9a860'),
  hex('#b58a55'),
];
const BORDER = hex('#8a5a34');
const STREET_COLOUR = hex('#d8c08c');
/** Every town has its own colour from far away, so neighbours can be told apart. */
const TOWNS: readonly Rgb[] = [
  hex('#e2a15f'),
  hex('#d98573'),
  hex('#e8c766'),
  hex('#b9c46a'),
  hex('#d3a6b8'),
  hex('#a9b7cf'),
  hex('#ecdcae'),
];
/** Town borders wander by this much (m). */
const BORDER_NOISE = 420;
/** What lies beyond the edge of the world: paper nobody has drawn on. */
const PAPER = hex('#efdcae');
const PAPER_EDGE = 500;

/** Where the town begins (m from the nearest dense block), varied by up to EDGE_NOISE. */
const TOWN_EDGE = 40;
const EDGE_NOISE = 26;

/** How much the light exaggerates slopes, per level: far away, slopes are flat over a pixel. */
const RELIEF = [1.1, 1.5, 1.5, 2.2];

/** Height of a full mountain on the coarsest level (m). */
const MOUNTAIN = 60;

/** 4 x 4 ordered dither, 0 to 1. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
/** Distance between the steps of a colour channel. */
const STEP = 13;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The pixels of a tile being drawn. */
class Picture {
  public readonly data: Uint8ClampedArray<ArrayBuffer>;
  public readonly px: number;

  public constructor(px: number) {
    this.px = px;
    this.data = new Uint8ClampedArray(px * px * 4);
  }

  public set(i: number, j: number, c: Rgb, light = 1): void {
    if (i < 0 || j < 0 || i >= this.px || j >= this.px) {
      return;
    }
    const o = (j * this.px + i) * 4;
    const d = BAYER[(j & 3) * 4 + (i & 3)];
    for (let k = 0; k < 3; k++) {
      this.data[o + k] = Math.floor((c[k] * light) / STEP + d) * STEP;
    }
    this.data[o + 3] = 255;
  }

  /** Without dither, for features. */
  public dot(i: number, j: number, c: Rgb): void {
    if (i < 0 || j < 0 || i >= this.px || j >= this.px) {
      return;
    }
    const o = (j * this.px + i) * 4;
    this.data[o] = c[0];
    this.data[o + 1] = c[1];
    this.data[o + 2] = c[2];
    this.data[o + 3] = 255;
  }

  public shade(i: number, j: number, k: number): void {
    if (i < 0 || j < 0 || i >= this.px || j >= this.px) {
      return;
    }
    const o = (j * this.px + i) * 4;
    for (let c = 0; c < 3; c++) {
      this.data[o + c] *= k;
    }
  }
}

const s = newSample();
const ms = newMacroSample();
const texel = new Uint8Array(4);
const tint = [0, 0, 0];
const lattice: P2 = { x: 0, z: 0 };
const lx = newLocated();
const lz = newLocated();
const colour: [number, number, number] = [0, 0, 0];

const mixInto = (a: Rgb, b: Rgb, t: number) => {
  for (let k = 0; k < 3; k++) {
    colour[k] = a[k] + (b[k] - a[k]) * t;
  }
};

/** Colour of the ground at the sample `s`. */
function groundColour(ctx: Ctx, x: number, z: number, normalY: number): Rgb {
  materials(ctx, s, x, z, normalY, texel, 0);
  tintOf(s, tint);
  const grass: Rgb = [tint[0] * 205 + 34, tint[1] * 205 + 36, tint[2] * 190 + 24];
  const of = (id: number): Rgb => (id === G.GRASS ? grass : GROUND_COLOURS[id]);
  mixInto(of(texel[0]), of(texel[1]), texel[2] / 255);
  return colour;
}

export interface Town {
  x: number;
  z: number;
}

/** What tiles are drawn from: the world, its towns and its edges. */
export interface Atlas {
  world: World;
  towns: readonly Town[];
  bounds: Bounds;
}

/** The town a point belongs to: the nearest one, with a wavy border. */
function townAt(atlas: Atlas, x: number, z: number): number {
  const { edges } = atlas.world.noise;
  const px = x + edges(x * 0.003, z * 0.003) * BORDER_NOISE;
  const pz = z + edges(z * 0.003 + 900, x * 0.003) * BORDER_NOISE;
  let best = 0;
  let bestD = Number.POSITIVE_INFINITY;
  for (let i = 0; i < atlas.towns.length; i++) {
    const t = atlas.towns[i];
    const d = (t.x - px) * (t.x - px) + (t.z - pz) * (t.z - pz);
    if (d < bestD) {
      best = i;
      bestD = d;
    }
  }
  return best;
}

const townBase = (atlas: Atlas, town: number): Rgb => TOWNS[hash32(atlas.world.seed, town, 0, 78) % TOWNS.length];

/** Colour of a town at a point, where single gardens are not drawn; null outside it. */
function townColour(atlas: Atlas, level: number, x: number, z: number): Rgb | null {
  const { world } = atlas;
  sampleMacro(world.macro, x, z, ms);
  const { m } = LEVELS[level];
  if (ms.dist > TOWN_EDGE + EDGE_NOISE * world.noise.edges(x * 0.12, z * 0.12)) {
    return null;
  }
  const pick = (list: readonly Rgb[], a: number, b: number) => list[hash32(world.seed, a, b, 77) % list.length];
  if (m > 8) {
    const town = townAt(atlas, x, z);
    const border = town !== townAt(atlas, x + m, z) || town !== townAt(atlas, x, z + m);
    const green = hash01(hash32(world.seed, Math.floor(x / m), Math.floor(z / m), 79)) * 0.22;
    mixInto(townBase(atlas, town), border ? BORDER : GARDENS[1], border ? 0.75 : green);
    return colour;
  }
  toLattice(world.seed, x, z, lattice);
  locate(AXIS_X, lattice.x, lx);
  locate(AXIS_Z, lattice.z, lz);
  const wide = (axis: typeof AXIS_X, at: typeof lx) => !at.inPad && gapKind(axis, at.block) === STREET.MAIN;
  if (wide(AXIS_X, lx) || wide(AXIS_Z, lz) || !(lz.inPad || gapWidth(AXIS_Z, lz.block) < 8)) {
    return STREET_COLOUR;
  }
  const garden = pick(GARDENS, lx.block * 8 + Math.floor(lx.off / CELL), lz.block * 8 + Math.floor(lz.off / CELL));
  mixInto(garden, townBase(atlas, townAt(atlas, x, z)), 0.3);
  return colour;
}

const TREES: Partial<Record<number, { dark: Rgb; lit: Rgb; r: number }>> = {
  [K.CONIFER]: { dark: hex('#2f6b43'), lit: hex('#4b8a53'), r: 1.6 },
  [K.BROADLEAF]: { dark: hex('#4a8a3a'), lit: hex('#76b04a'), r: 2.1 },
  [K.FRUIT_TREE]: { dark: hex('#5a9440'), lit: hex('#8dbf55'), r: 1.6 },
  [K.BUSH]: { dark: hex('#588f42'), lit: hex('#7cb052'), r: 0.9 },
};
const EDGES: Partial<Record<number, Rgb>> = {
  [K.FENCE]: hex('#9a6a3e'),
  [K.HEDGE]: hex('#3f7a3a'),
  [K.WALL]: hex('#8f887c'),
  [K.VEG_ROW]: hex('#6f9a3e'),
};
const FLOWER_DOTS: readonly Rgb[] = [hex('#e8604c'), hex('#ffc93f'), hex('#e79ac0'), hex('#fff3d2')];
const DOTS: Partial<Record<number, Rgb>> = {
  [K.ROCK]: hex('#a8a196'),
  [K.BOULDER]: hex('#97907f'),
  [K.LAMP]: hex('#ffe28a'),
  [K.TABLE]: hex('#dd5f48'),
  [K.BENCH]: hex('#8a5a34'),
  [K.BIRDBATH]: hex('#c9d6d8'),
  [K.REEDS]: hex('#8a9a4a'),
  [K.SCREEN]: hex('#33415c'),
};
/** Half sizes in metres and the two halves of the roof. */
const ROOFS: Partial<Record<number, { w: number; d: number; lit: Rgb; dark: Rgb }>> = {
  [K.BARN]: { w: 5, d: 7, lit: hex('#d4674a'), dark: hex('#a8452f') },
  [K.SHED]: { w: 2.4, d: 2, lit: hex('#c98a55'), dark: hex('#99623a') },
};

function tree(p: Picture, i: number, j: number, r: number, t: { dark: Rgb; lit: Rgb }): void {
  const n = Math.ceil(r);
  for (let b = -n; b <= n; b++) {
    for (let a = -n; a <= n; a++) {
      if (a * a + b * b <= r * r) {
        p.shade(i + a + 1, j + b + 1, 0.8);
      }
    }
  }
  for (let b = -n; b <= n; b++) {
    for (let a = -n; a <= n; a++) {
      if (a * a + b * b <= r * r) {
        p.dot(i + a, j + b, a + b < 0 || r < 1 ? t.lit : t.dark);
      }
    }
  }
}

function line(p: Picture, x0: number, z0: number, x1: number, z1: number, c: Rgb): void {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0))));
  for (let k = 0; k <= n; k++) {
    p.dot(Math.floor(x0 + ((x1 - x0) * k) / n), Math.floor(z0 + ((z1 - z0) * k) / n), c);
  }
}

/** A roof with its ridge along the building; (ax, az) is the direction its front looks. */
function roof(
  p: Picture,
  i: number,
  j: number,
  ax: number,
  az: number,
  m: number,
  r: { w: number; d: number; lit: Rgb; dark: Rgb },
): void {
  const reach = Math.ceil(Math.hypot(r.w, r.d) / m);
  for (let b = -reach; b <= reach; b++) {
    for (let a = -reach; a <= reach; a++) {
      const along = (a * ax + b * az) * m;
      const across = (a * -az + b * ax) * m;
      if (Math.abs(along) <= r.d && Math.abs(across) <= r.w) {
        p.dot(i + a, j + b, across < 0 ? r.lit : r.dark);
      }
    }
  }
}

/** Water of ponds and fountains, `r` in pixels. */
function pool(p: Picture, i: number, j: number, rx: number, ry: number): void {
  for (let b = -Math.ceil(ry); b <= ry; b++) {
    for (let a = -Math.ceil(rx); a <= rx; a++) {
      if ((a / rx) ** 2 + (b / ry) ** 2 <= 1) {
        p.dot(i + a, j + b, WATER[1]);
      }
    }
  }
}

function feature(p: Picture, m: number, x0: number, z0: number, f: Float32Array): void {
  const [kind, x, , z, ax, az, scale, variant] = f;
  const u = (x - x0) / m;
  const v = (z - z0) / m;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const t = TREES[kind];
  const e = EDGES[kind];
  const dot = DOTS[kind];
  const r = ROOFS[kind];
  if (t) {
    tree(p, i, j, (t.r * scale) / (m / 2) / 1.2, t);
  } else if (e) {
    line(p, u, v, u + ax / m, v + az / m, e);
  } else if (r) {
    const len = Math.hypot(ax, az) || 1;
    roof(p, i, j, ax / len, az / len, m, r);
  } else if (dot) {
    p.dot(i, j, dot);
  } else if (kind === K.FLOWERS) {
    p.dot(i, j, FLOWER_DOTS[Math.abs(Math.trunc(variant)) % FLOWER_DOTS.length]);
  } else if (kind === K.FLOWER_ROW) {
    line(p, u, v, u + ax / m, v + az / m, FLOWER_DOTS[Math.abs(Math.trunc(variant)) % FLOWER_DOTS.length]);
  } else if (kind === K.FOUNTAIN) {
    pool(p, i, j, 1.5, 1.5);
  } else if (kind === K.POND) {
    pool(p, i, j, ax / m, az / m);
  }
}

/** Trees over fences over what lies on the ground. */
const heightOf = (kind: number): number => {
  if (TREES[kind]) {
    return 2;
  }
  return ROOFS[kind] ? 1 : 0;
};

function features(p: Picture, ctx: Ctx, m: number, x0: number, z0: number, side: number): void {
  const all: Float32Array[] = [];
  for (let z = z0; z < z0 + side; z += RENDER_CHUNK) {
    for (let x = x0; x < x0 + side; x += RENDER_CHUNK) {
      const list = chunkFeatures(ctx, x, z, RENDER_CHUNK, () => -1);
      for (let k = 0; k < list.length; k += STRIDE) {
        all.push(list.subarray(k, k + STRIDE));
      }
    }
  }
  all.sort((a, b) => heightOf(a[0]) - heightOf(b[0]) || a[3] - b[3]);
  for (const f of all) {
    feature(p, m, x0, z0, f);
  }
}

/** A pixel wider than this takes its height from the macro raster: hills are smaller than it and would only be noise. */
const COARSE = 64;

/** Samples the ground at a point into `s`; returns the height to draw. */
function heightAt(ctx: Ctx, m: number, x: number, z: number): number {
  const { h } = sample(ctx, x, z, s);
  if (m < COARSE) {
    return h;
  }
  sampleMacro(ctx.world.macro, x, z, ms);
  s.h = ms.base + ms.mtn * MOUNTAIN;
  return s.h;
}

/** Upward part of the normal of a slope. */
const normalUp = (dx: number, dz: number): number => 1 / Math.sqrt(1 + dx * dx + dz * dz);

/** Brightness of ground that rises by `rise` towards the south-east, away from the light. */
const sunlight = (rise: number, relief: number): number => 1 + Math.max(-0.3, Math.min(0.22, rise * relief));

/** Whether a point lies past the torn edge of the map. */
function beyondEdge({ world, bounds }: Atlas, x: number, z: number): boolean {
  const out = Math.max(bounds.minX - x, x - bounds.maxX, bounds.minZ - z, z - bounds.maxZ);
  return out + PAPER_EDGE * world.noise.edges(x * 0.01, z * 0.01) > 0;
}

function waterColour(seed: number, h: number, x: number, z: number): Rgb {
  const ripple = hash01(hash32(seed, Math.floor(x), Math.floor(z), 5)) * 0.5;
  return WATER[Math.min(2, Math.floor(clamp01((WATER_LEVEL - h) / 9) * 2 + ripple))];
}

/** Heights of the row of pixels just north of a tile. */
function rowAbove(ctx: Ctx, m: number, x0: number, z0: number, px: number): Float32Array {
  return Float32Array.from({ length: px }, (_, i) => heightAt(ctx, m, x0 + (i + 0.5) * m, z0 - 0.5 * m));
}

/** The pixels of a tile (rgba). `data` is the data chunk of a detailed tile. */
export function paintTile(
  atlas: Atlas,
  tile: TileId,
  data: Chunk | null,
  custom: CustomPlots,
): Uint8ClampedArray<ArrayBuffer> {
  const { world } = atlas;
  const level = LEVELS[tile.level];
  const { m, px } = level;
  const side = tileSize(level);
  const x0 = tile.tx * side;
  const z0 = tile.tz * side;
  const ctx = createCtx(world, data, custom);
  const p = new Picture(px);
  const relief = RELIEF[tile.level] / m;
  // heights of the row above and of the pixel to the left, for the light and the shore
  const above = rowAbove(ctx, m, x0, z0, px);
  for (let j = 0; j < px; j++) {
    const z = z0 + (j + 0.5) * m;
    let left = heightAt(ctx, m, x0 - 0.5 * m, z);
    for (let i = 0; i < px; i++) {
      const x = x0 + (i + 0.5) * m;
      const h = heightAt(ctx, m, x, z);
      const up = above[i];
      const town = level.detail ? null : townColour(atlas, tile.level, x, z);
      if (beyondEdge(atlas, x, z)) {
        p.set(i, j, PAPER);
      } else if (h < WATER_LEVEL && !town) {
        p.set(i, j, left >= WATER_LEVEL || up >= WATER_LEVEL ? FOAM : waterColour(world.seed, h, x, z));
      } else {
        const dx = h - left;
        const dz = h - up;
        p.set(
          i,
          j,
          town ?? groundColour(ctx, x, z, normalUp(dx / m, dz / m)),
          sunlight(dx + dz, town ? relief / 3 : relief),
        );
      }
      left = h;
      above[i] = h;
    }
  }
  if (level.detail) {
    features(p, ctx, m, x0, z0, side);
  }
  return p.data;
}
