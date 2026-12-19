// Layer "scatter": wild trees, bushes and rocks. One candidate per cell of a jittered grid per layer, kept when a
// per-cell hash is below a density from the rules (biome, forest noise, slope, height, water, roads, streets, lots,
// farmland). A candidate belongs to the chunk that contains its point, so neighbours never disagree.
import {
  AXIS_X,
  AXIS_Z,
  BLOCK_X,
  CELL,
  hash01,
  hash32,
  locate,
  newLocated,
  type P2,
  toLattice,
  WATER_LEVEL,
} from '@profile-garden/core';
import { blockRow, type Ctx } from '../ctx.ts';
import { FIELD, fieldKind, newParcel, parcelAt } from '../fields.ts';
import { K } from '../kinds.ts';
import { greenWeight, spawnDistance } from '../landforms.ts';
import { isPlotLot, LOT } from '../lots.ts';
import { clamp01, smooth } from '../math.ts';
import type { RuleGrid, Rules } from '../rulegrid.ts';

interface Layer {
  /** Feature kind; the tree layer turns some candidates into conifers. */
  kind: number;
  /** Grid cell (m). */
  cell: number;
  salt: number;
  /** Candidates of this layer keep this distance from the tree layer's candidate points (0: none). */
  clearOfTrees: number;
}

const TREES: Layer = { kind: K.BROADLEAF, cell: 7, salt: 101, clearOfTrees: 0 };
const LAYERS: readonly Layer[] = [
  TREES,
  { kind: K.BUSH, cell: 4, salt: 102, clearOfTrees: 1.4 },
  { kind: K.ROCK, cell: 9, salt: 103, clearOfTrees: 1.4 },
  { kind: K.BOULDER, cell: 23, salt: 104, clearOfTrees: 2 },
];

/** What the lattice says about a point in the city. */
const USE = { OPEN: 0, PLOT: 1, GARDEN: 2, PARK: 3, CLEAR: -1 } as const;

const lp: P2 = { x: 0, z: 0 };
const la = newLocated();
const lb = newLocated();
const parcel = newParcel();

/** Lattice use at a world point: plot pads, pad edges, fence lines, squares, ponds and commons stay clear. */
function latticeUse(ctx: Ctx, x: number, z: number): number {
  toLattice(ctx.world.seed, x, z, lp);
  locate(AXIS_X, lp.x, la);
  locate(AXIS_Z, lp.z, lb);
  if (!(la.inPad && lb.inPad)) {
    return USE.OPEN;
  }
  const row = blockRow(ctx, la.block, lb.block);
  if (!row || row.lot === LOT.NONE) {
    return USE.OPEN;
  }
  if (row.lot === LOT.PARK || row.lot === LOT.GREEN) {
    return USE.PARK;
  }
  if (!isPlotLot(row.lot)) {
    return USE.CLEAR;
  }
  const ix = Math.floor(la.off / CELL);
  const iz = Math.floor(lb.off / CELL);
  if (((row.mask >> (ix + BLOCK_X * iz)) & 1) === 1) {
    return USE.PLOT;
  }
  // empty cells of house blocks are commons, which place their own trees (commons.ts)
  if (row.lot === LOT.HOUSES) {
    return USE.CLEAR;
  }
  // keep 2 m off the neighbouring fences and walls
  const ex = la.off - ix * CELL;
  const ez = lb.off - iz * CELL;
  return ex < 2 || ex > CELL - 2 || ez < 2 || ez > CELL - 2 ? USE.CLEAR : USE.GARDEN;
}

/** Jittered candidate point of grid cell (gx, gz): inside the inner 80 % of the cell, so at least 0.2 cells apart. */
function candidate(seed: number, layer: Layer, gx: number, gz: number, out: P2): number {
  const h0 = hash32(seed, gx, gz, layer.salt);
  out.x = (gx + 0.1 + 0.8 * hash01(h0)) * layer.cell;
  out.z = (gz + 0.1 + 0.8 * hash01(hash32(h0, gx, gz, 1))) * layer.cell;
  return h0;
}

const near: P2 = { x: 0, z: 0 };

/** Whether (x, z) lies within r of a candidate point of the tree layer, accepted or not (a pure hash). */
function nearTreeCandidate(seed: number, x: number, z: number, r: number): boolean {
  const gx0 = Math.floor(x / TREES.cell);
  const gz0 = Math.floor(z / TREES.cell);
  for (let gz = gz0 - 1; gz <= gz0 + 1; gz++) {
    for (let gx = gx0 - 1; gx <= gx0 + 1; gx++) {
      candidate(seed, TREES, gx, gz, near);
      const dx = near.x - x;
      const dz = near.z - z;
      if (dx * dx + dz * dz < r * r) {
        return true;
      }
    }
  }
  return false;
}

/** Share of open (non-copse) farmland at a point, 0 outside farmland. */
function openFarmland(ctx: Ctx, x: number, z: number, farm: number): number {
  const { seed } = ctx.world;
  toLattice(seed, x, z, lp);
  parcelAt(seed, lp.x, lp.z, parcel);
  return fieldKind(seed, parcel.i, parcel.j) === FIELD.COPSE ? 0 : farm;
}

interface Site {
  r: Readonly<Rules>;
  x: number;
  z: number;
  garden: boolean;
  park: boolean;
  /** Open farmland carries no wild trees; copses are full forest. */
  farmOpen: number;
  steep: number;
}

const site: Site = {
  r: { h: 0, city: 0, road: 0, roadW: 0, street: 0, farm: 0, cover: 0, veg: [0, 0, 0, 0], ny: 1 },
  x: 0,
  z: 0,
  garden: false,
  park: false,
  farmOpen: 0,
  steep: 0,
};

/** Valheim-style forest threshold: the biome's tree value sets how much land is forest; inside, trees are dense. */
function forestAt(ctx: Ctx, s: Site): number {
  return smooth(clamp01((ctx.world.noise.forest(s.x, s.z) - 0.25 + 0.45 * s.r.veg[0]) / 0.2));
}

function wild(s: Site): number {
  return (1 - 0.6 * s.r.city) * (1 - s.farmOpen);
}

function treeDensity(ctx: Ctx, s: Site): number {
  if (s.garden) {
    return 0.3;
  }
  if (s.park) {
    return 0.22;
  }
  const { r } = s;
  const slopeOk = smooth(clamp01((r.ny - 0.8) / 0.1));
  const treeline = 1 - smooth(clamp01((r.h - 170) / 60));
  return (0.05 * r.veg[0] + 0.8 * forestAt(ctx, s)) * slopeOk * treeline * (1 - r.roadW) * wild(s);
}

function bushDensity(ctx: Ctx, s: Site): number {
  if (s.garden) {
    return 0.2;
  }
  if (s.park) {
    return 0.08;
  }
  const { r } = s;
  const slopeOk = smooth(clamp01((r.ny - 0.72) / 0.1));
  return r.veg[2] * (0.15 + 0.85 * forestAt(ctx, s)) * 0.7 * slopeOk * (1 - r.roadW) * wild(s);
}

function stoneDensity(s: Site, kind: number): number {
  if (s.garden || s.park) {
    return 0;
  }
  const { r } = s;
  const open = 1 - 0.7 * s.farmOpen;
  if (kind === K.ROCK) {
    return (r.veg[3] + 0.35 * s.steep) * (1 - r.city) * open;
  }
  return (0.02 + 0.5 * s.steep) * (1 - r.city) * (1 - r.roadW) * open;
}

function sizeOf(kind: number, sr: number, steep: number): number {
  switch (kind) {
    case K.BOULDER:
      return 1.5 + 2 * sr + 1.5 * steep;
    case K.ROCK:
      return 0.4 + 0.6 * sr;
    case K.BUSH:
      return 0.6 + 0.6 * sr;
    default:
      return 0.75 + 0.55 * sr;
  }
}

const point: P2 = { x: 0, z: 0 };

export function scatter(ctx: Ctx, rules: RuleGrid, x0: number, z0: number, size: number, out: number[]): void {
  for (const layer of LAYERS) {
    const c = layer.cell;
    const gx1 = Math.floor((x0 + size) / c);
    const gz1 = Math.floor((z0 + size) / c);
    for (let gz = Math.floor(z0 / c); gz <= gz1; gz++) {
      for (let gx = Math.floor(x0 / c); gx <= gx1; gx++) {
        const h0 = candidate(ctx.world.seed, layer, gx, gz, point);
        const { x, z } = point;
        if (x >= x0 && x < x0 + size && z >= z0 && z < z0 + size) {
          place(ctx, rules, layer, h0, gx, gz, out);
        }
      }
    }
  }
}

/** Decides one candidate inside the chunk at `point` and emits it if it is kept. */
function place(ctx: Ctx, rules: RuleGrid, layer: Layer, h0: number, gx: number, gz: number, out: number[]): void {
  const { x, z } = point;
  const keep = hash01(hash32(h0, gx, gz, 2));
  if (!describe(ctx, rules, x, z)) {
    return;
  }
  if (layer.clearOfTrees > 0 && nearTreeCandidate(ctx.world.seed, x, z, layer.clearOfTrees)) {
    return;
  }
  let kind = layer.kind;
  let p: number;
  if (layer.kind === K.BROADLEAF) {
    p = treeDensity(ctx, site);
    const coniferP = site.r.veg[1] + 0.6 * smooth(clamp01((site.r.h - 90) / 80));
    if (hash01(hash32(h0, gx, gz, 3)) < coniferP) {
      kind = K.CONIFER;
    }
  } else if (layer.kind === K.BUSH) {
    p = bushDensity(ctx, site);
  } else {
    p = stoneDensity(site, layer.kind);
  }
  const sp = ctx.world.spawn;
  if (sp) {
    // the spawn green stays open; its own trees come from features/spawn.ts
    p *= 1 - greenWeight(sp, spawnDistance(sp, x, z));
  }
  if (keep >= p) {
    return;
  }
  const sr = hash01(hash32(h0, gx, gz, 4));
  const dir = hash32(h0, gx, gz, 5);
  const fx = hash01(dir) * 2 - 1;
  const fz = hash01(hash32(dir, 0, 0, 6)) * 2 - 1;
  out.push(kind, x, site.r.h, z, fx, fz, sizeOf(kind, sr, site.steep), dir & 255);
}

/** Fills `site` for a candidate point; false when nothing may grow there (water, roads, streets, plots). */
function describe(ctx: Ctx, rules: RuleGrid, x: number, z: number): boolean {
  const r = rules.at(x, z);
  if (r.h < WATER_LEVEL + 0.5 || r.road > 0 || r.street > 0.02) {
    return false;
  }
  let use: number = USE.OPEN;
  if (r.city > 0.3) {
    use = latticeUse(ctx, x, z);
    if (use === USE.PLOT || use === USE.CLEAR) {
      return false;
    }
  }
  site.r = r;
  site.x = x;
  site.z = z;
  site.garden = use === USE.GARDEN;
  site.park = use === USE.PARK;
  site.farmOpen = r.farm > 0.05 && !site.garden && !site.park ? openFarmland(ctx, x, z, r.farm) : 0;
  site.steep = smooth(clamp01((0.9 - r.ny) / 0.2));
  return true;
}
