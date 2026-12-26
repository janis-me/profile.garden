// Layers "streets" and "lots": the ground of the city at a lattice point. Block pads are terraces, flat pads or the
// smooth street surface, by lot kind; gaps between blocks are streets when a city block is beside them.
import {
  AXIS_X,
  AXIS_Z,
  BLOCK_X,
  BLOCK_Z,
  blockCenterX,
  blockCenterZ,
  blockStart,
  CELL,
  gapKind,
  hash32,
  type LatticeAxis,
  type Located,
  locate,
  newLocated,
  type P2,
  PAD_X,
  PAD_Z,
  STREET,
  streetKind,
  toWorld,
  WATER_LEVEL,
} from '@profile-garden/core';
import {
  COMMONS_SURFACE,
  commonsHeight,
  commonsMark,
  commonsOf,
  commonsWater,
  isMember,
  newCommons,
} from './commons.ts';
import { blockKey, blockRow, type Ctx, lotAt } from './ctx.ts';
import { cellKey } from './custom.ts';
import { gardenMark } from './gardens.ts';
import { LOT, LOT_KINDS } from './lots.ts';
import { clamp01, smooth } from './math.ts';
import type { Sample } from './sample.ts';
import { SURF } from './surfaces.ts';
import { natural } from './terrain.ts';

/** Pond basin in a flat block: ellipse radii, water depth below the pad, basin depth. */
export const POND_RX = PAD_X * 0.36;
export const POND_RZ = PAD_Z * 0.34;
export const POND_WATER = 0.35;
const POND_DEPTH = 1.8;
/** A pad blends into the street surface over this distance at its edge (the retaining step). */
const BAND = 1;
/** Terraces and flat pads snap to this height step (m). */
const TERRACE_SNAP = 4;
/** City ground stays this far above the water plane. */
const ABOVE_WATER = 1.5;

const pw: P2 = { x: 0, z: 0 };
const commons = newCommons();

/** Baked pad height of a block, or the natural height at its centre for blocks without a row. */
function blockHeight(ctx: Ctx, bx: number, bz: number): number {
  const k = blockKey(bx, bz);
  const row = ctx.blocks.get(k);
  if (row) {
    return row.h;
  }
  let h = ctx.naturalCache.get(k);
  if (h === undefined) {
    toWorld(ctx.world.seed, blockCenterX(bx), blockCenterZ(bz), pw);
    h = Math.max(WATER_LEVEL + ABOVE_WATER, natural(ctx.world, pw.x, pw.z));
    ctx.naturalCache.set(k, h);
  }
  return h;
}

const sx = newLocated();
const sz = newLocated();

/** Street surface at a lattice point: bilinear between the block heights at the four nearest block centres. */
export function streetSurface(ctx: Ctx, px: number, pz: number): number {
  const i = locateIn(AXIS_X, px - PAD_X / 2, sx);
  const j = locateIn(AXIS_Z, pz - PAD_Z / 2, sz);
  const x0 = blockCenterX(i);
  const z0 = blockCenterZ(j);
  const tx = (px - x0) / (blockCenterX(i + 1) - x0);
  const tz = (pz - z0) / (blockCenterZ(j + 1) - z0);
  const a = blockHeight(ctx, i, j);
  const b = blockHeight(ctx, i + 1, j);
  const c = blockHeight(ctx, i, j + 1);
  const d = blockHeight(ctx, i + 1, j + 1);
  const t = a + (b - a) * tx;
  const u = c + (d - c) * tx;
  return t + (u - t) * tz;
}

const snap = (h: number): number => Math.round(h * TERRACE_SNAP) / TERRACE_SNAP;

/** Terrace height of cell (ix, iz) of a block: the street surface at the cell centre, snapped. */
export function cellHeight(ctx: Ctx, bx: number, bz: number, ix: number, iz: number): number {
  return snap(
    streetSurface(ctx, blockStart(AXIS_X, bx) + (ix + 0.5) * CELL, blockStart(AXIS_Z, bz) + (iz + 0.5) * CELL),
  );
}

/** Height of a whole flat block (squares, ponds). */
export function flatHeight(ctx: Ctx, bx: number, bz: number): number {
  return snap(streetSurface(ctx, blockCenterX(bx), blockCenterZ(bz)));
}

/** Homestead garden cells that are vegetable plots; shared with the feature layer. */
export const homesteadPlowed = (seed: number, cx: number, cz: number): boolean => (gardenHash(seed, cx, cz) & 3) === 0;

function gardenHash(seed: number, x: number, z: number): number {
  let h = Math.imul(seed ^ 0x5bd1e995, 0x9e3779b1);
  h = Math.imul(h ^ x, 0x85ebca6b);
  h = Math.imul(h ^ z, 0xc2b2ae35);
  return (h ^ (h >>> 15)) >>> 0;
}

// ---- city weight ----

/** City weight is 1 within CITY_CORE of a city block pad (half the widest street) and fades to 0 at CITY_FADE. */
export const CITY_FADE = 48;
const CITY_CORE = 7.5;

const wx0 = newLocated();
const wx1 = newLocated();
const wz0 = newLocated();
const wz1 = newLocated();

/** City weight at a lattice point, from the distance to the nearest pad of a city block. */
export function cityWeight(ctx: Ctx, px: number, pz: number): number {
  const i0 = locateIn(AXIS_X, px - CITY_FADE, wx0);
  const i1 = locateIn(AXIS_X, px + CITY_FADE, wx1);
  const j0 = locateIn(AXIS_Z, pz - CITY_FADE, wz0);
  const j1 = locateIn(AXIS_Z, pz + CITY_FADE, wz1);
  let best = CITY_FADE * CITY_FADE;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      if (lotAt(ctx, i, j) === LOT.NONE) {
        continue;
      }
      const x0 = blockStart(AXIS_X, i);
      const z0 = blockStart(AXIS_Z, j);
      const dx = Math.max(x0 - px, 0, px - (x0 + PAD_X));
      const dz = Math.max(z0 - pz, 0, pz - (z0 + PAD_Z));
      const d2 = dx * dx + dz * dz;
      if (d2 < best) {
        best = d2;
      }
    }
  }
  return 1 - smooth(clamp01((Math.sqrt(best) - CITY_CORE) / (CITY_FADE - CITY_CORE)));
}

// ---- city ground ----

const gx = newLocated();
const gz = newLocated();

/**
 * City ground at a lattice point, and the lot, street and surface fields of `s`. Open blocks and gaps without a
 * street return the street surface; the city weight then fades it into natural terrain, so both sides of a pad edge
 * use one formula.
 */
export function cityGround(ctx: Ctx, px: number, pz: number, s: Sample): number {
  locateIn(AXIS_X, px, gx);
  locateIn(AXIS_Z, pz, gz);
  if (gx.inPad && gz.inPad) {
    return padGround(ctx, px, pz, gx.block, gz.block, gx.off, gz.off, s);
  }
  return gapGround(ctx, px, pz, gx.block, gz.block, gx.inPad, gz.inPad, gx.off, gz.off, s);
}

function padGround(
  ctx: Ctx,
  px: number,
  pz: number,
  bx: number,
  bz: number,
  ox: number,
  oz: number,
  s: Sample,
): number {
  const row = blockRow(ctx, bx, bz);
  const lot = row?.lot ?? LOT.NONE;
  const kind = LOT_KINDS[lot];
  s.lot = lot;
  const surface = streetSurface(ctx, px, pz);
  if (kind.ground === 'natural') {
    return surface;
  }
  s.surf = kind.surface;
  s.cover = 1;
  if (kind.ground === 'follow') {
    if (lot === LOT.PARK || lot === LOT.GREEN) {
      desirePaths(ctx.world.seed, bx, bz, ox, oz, s);
    }
    return surface;
  }
  if (kind.ground === 'flat') {
    return flatGround(ctx, bx, bz, ox, oz, lot, surface, s);
  }
  return terraceGround(ctx, bx, bz, ox, oz, row?.mask ?? 0, lot, surface, s);
}

/** Half width of a desire path (m) and how far it meanders (m). */
const DESIRE_HALF = 0.55;
const DESIRE_MEANDER = 0.9;
const DESIRE_SALT = 701;

/**
 * Desire paths: the grass of a park or green worn down along the shortcut between opposite corners, where people
 * cross the block from one street corner to the other. One diagonal, sometimes both.
 */
function desirePaths(seed: number, bx: number, bz: number, ox: number, oz: number, s: Sample): void {
  const h = hash32(seed, bx, bz, DESIRE_SALT);
  const len = Math.sqrt(PAD_X * PAD_X + PAD_Z * PAD_Z);
  const first = (h & 1) === 0;
  const both = (h >>> 1) % 3 === 0;
  for (const rising of [true, false]) {
    if (!both && rising !== first) {
      continue;
    }
    // distance to the diagonal from (0, 0) to (PAD_X, PAD_Z), or from (0, PAD_Z) to (PAD_X, 0)
    const z = rising ? oz : PAD_Z - oz;
    const d = Math.abs((ox * PAD_Z - z * PAD_X) / len + s.jitter * DESIRE_MEANDER);
    const c = clamp01((DESIRE_HALF - d) * 1.6 + 0.5) * 0.9;
    if (c > s.markCover) {
      s.mark = SURF.WORN;
      s.markCover = c;
    }
  }
}

function flatGround(ctx: Ctx, bx: number, bz: number, ox: number, oz: number, lot: number, surface: number, s: Sample) {
  const edge = Math.min(ox, PAD_X - ox, oz, PAD_Z - oz);
  const hb = flatHeight(ctx, bx, bz);
  let h = hb + (surface - hb) * smooth(clamp01(1 - edge / BAND));
  if (lot === LOT.POND) {
    const dx = (ox - PAD_X / 2) / POND_RX;
    const dz = (oz - PAD_Z / 2) / POND_RZ;
    const q = dx * dx + dz * dz;
    if (q < 1) {
      h -= POND_DEPTH * smooth(1 - q);
      s.pond = hb - POND_WATER;
      s.surf = SURF.DIRT;
      s.cover = smooth(clamp01((1 - q) * 4));
    }
  }
  return h;
}

/** Plot cells are flat terraces (lawn pads); the other cells are commons (commons.ts) or homestead gardens. */
function terraceGround(
  ctx: Ctx,
  bx: number,
  bz: number,
  ox: number,
  oz: number,
  mask: number,
  lot: number,
  surface: number,
  s: Sample,
): number {
  const ix = Math.floor(ox / CELL);
  const iz = Math.floor(oz / CELL);
  const ex = ox - ix * CELL;
  const ez = oz - iz * CELL;
  const d = Math.min(ex, CELL - ex, ez, CELL - ez);
  const hc = cellHeight(ctx, bx, bz, ix, iz);
  if (((mask >> (ix + BLOCK_X * iz)) & 1) === 1) {
    s.pad = d > 0.6 ? 1 : 0;
    const cx = bx * BLOCK_X + ix;
    const cz = bz * BLOCK_Z + iz;
    const custom = ctx.custom.size > 0 ? ctx.custom.get(cellKey(cx, cz)) : undefined;
    if (custom) {
      s.surf = custom.ground;
    } else {
      gardenMark(ctx.world.seed, cx, cz, iz === 0, ex, ez, s.jitter, s);
    }
    return hc + (surface - hc) * smooth(clamp01(1 - d / BAND));
  }
  // Cells without a plot belong to no one: no terrace and so no retaining walls around them, the ground follows the
  // smooth street surface.
  if (lot === LOT.HOUSES) {
    const c = commonsOf(ctx.world.seed, bx, bz, mask, ix, iz, commons);
    // a commons reads as one place: its surface runs on across the sides its cells share
    const edge = Math.min(
      isMember(c, ix - 1, iz) ? CELL : ex,
      isMember(c, ix + 1, iz) ? CELL : CELL - ex,
      isMember(c, ix, iz - 1) ? CELL : ez,
      isMember(c, ix, iz + 1) ? CELL : CELL - ez,
    );
    s.surf = COMMONS_SURFACE[c.kind];
    s.cover = clamp01((edge - 1.5 + s.jitter * 0.4) * 1.7 + 0.5);
    commonsMark(c, ix, iz, ex, ez, s.jitter, s);
    s.pond = commonsWater(c, ix, iz, ex, ez, s.jitter, hc);
    return commonsHeight(c, ix, iz, ex, ez, s.jitter, hc, surface);
  }
  // gardens: natural grass in towns, vegetable plots in some homestead cells, their edge wobbling
  const plowed = lot === LOT.HOMESTEAD && homesteadPlowed(ctx.world.seed, bx * BLOCK_X + ix, bz * BLOCK_Z + iz);
  s.surf = plowed ? SURF.PLOWED : SURF.NONE;
  s.cover = clamp01((d - 1.5 + s.jitter * 0.4) * 1.7 + 0.5);
  return surface;
}

/** In a gap: a street if any block beside it belongs to the city, a track if those are all homesteads. */
function gapGround(
  ctx: Ctx,
  px: number,
  pz: number,
  bx: number,
  bz: number,
  inX: boolean,
  inZ: boolean,
  ox: number,
  oz: number,
  s: Sample,
): number {
  const surface = streetSurface(ctx, px, pz);
  let present = false;
  let downgrade = true;
  for (let i = bx; i <= (inX ? bx : bx + 1); i++) {
    for (let j = bz; j <= (inZ ? bz : bz + 1); j++) {
      const lot = lotAt(ctx, i, j);
      if (lot !== LOT.NONE) {
        present = true;
        if (lot !== LOT.HOMESTEAD) {
          downgrade = false;
        }
      }
    }
  }
  if (!present) {
    return surface;
  }
  s.lot = LOT.NONE;
  strip.best = 0;
  strip.kind = -1;
  strip.raw = -1e9;
  strip.rawKind = -1;
  const rx = inX ? -1e9 : streetStrip(ox, PAD_X, gapKind(AXIS_X, bx), downgrade);
  const rz = inZ ? -1e9 : streetStrip(oz, PAD_Z, gapKind(AXIS_Z, bz), downgrade);
  s.street = strip.best;
  s.streetKind = strip.best > 0 ? strip.kind : -1;
  // the painted strip: rounded inner corners where two streets cross, and an edge that wobbles a little
  const raw = inX || inZ ? strip.raw : roundedMax(rx, rz, CORNER_ROUND);
  const painted = clamp01(raw + s.jitter * STREET_WOBBLE);
  if (painted > 0) {
    if (streetKind(strip.rawKind).surface === 'path') {
      s.paved = painted;
    } else {
      s.surf = SURF.DIRT;
      s.cover = painted;
    }
  }
  return surface;
}

/** Radius of the rounded inner corners of crossing street strips (m), and how far their edges wobble (m). */
const CORNER_ROUND = 3;
const STREET_WOBBLE = 0.35;

/** max(a, b) with the corner where a and b meet rounded over r (a polynomial smooth maximum). */
function roundedMax(a: number, b: number, r: number): number {
  const k = Math.max(r - Math.abs(a - b), 0) / r;
  return Math.max(a, b) + (k * k * r) / 4;
}

/**
 * The street strip with the strongest coverage at a point; ties go to the higher-ranked kind. raw: the largest coverage
 * before clamping (metres inside the strip edge plus 0.4) and its kind.
 */
const strip = { best: 0, kind: -1, raw: -1e9, rawKind: -1 };

function streetStrip(off: number, pad: number, gap: number, downgrade: boolean): number {
  const kind = downgrade && gap >= STREET.LANE ? STREET.TRACK : gap;
  const k = streetKind(kind);
  const centre = Math.abs(off - pad - streetKind(gap).width / 2);
  const raw = k.paved / 2 + 0.4 - centre;
  if (raw > strip.raw) {
    strip.raw = raw;
    strip.rawKind = kind;
  }
  const m = clamp01(raw);
  const better = m > strip.best || (m === strip.best && m > 0 && k.rank > streetKind(strip.kind).rank);
  if (better) {
    strip.best = m;
    strip.kind = kind;
  }
  return raw;
}

function locateIn(axis: LatticeAxis, p: number, out: Located): number {
  return locate(axis, p, out).block;
}
