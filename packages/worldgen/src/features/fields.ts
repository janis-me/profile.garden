// Features of farmland: hedgerows and dry stone walls on parcel borders, orchards, and lone farms. A parcel border
// belongs to the parcel on its east or north side (each parcel owns its west and south borders).
import { hash01, hash32, WATER_LEVEL } from '@profile-garden/core';
import { colX, EDGE, edgeKind, FIELD, fieldKind, newParcel, parcelAt, rowZ } from '../fields.ts';
import { K } from '../kinds.ts';
import type { RuleGrid, Rules } from '../rulegrid.ts';
import type { Emitter } from './emitter.ts';

/** Border segment length (m); about one segment in ten is left open as a gateway. */
const SEGMENT = 6;
const GATEWAY = 0.1;
const ORCHARD_SPACING = 7;
const FARM_TREES = [
  [-12, 8],
  [10, -11],
] as const;

const parcel = newParcel();

/** Accepts a lattice point only where farmland is established and nothing else claims the ground. */
type Check = (px: number, pz: number, minFarm: number) => Readonly<Rules> | null;

export function fieldFeatures(e: Emitter, rules: RuleGrid, lx0: number, lz0: number, lx1: number, lz1: number) {
  const seed = e.seed;
  const ok: Check = (px, pz, minFarm) => {
    const w = e.world(px, pz);
    if (!e.owns(w.x, w.z)) {
      return null;
    }
    const r = rules.at(w.x, w.z);
    const claimed = r.city > 0.05 || r.roadW > 0.2 || r.street > 0 || r.h < WATER_LEVEL + 0.4;
    return r.farm < minFarm || claimed ? null : r;
  };
  const i0 = parcelAt(seed, lx0, lz0, parcel).i;
  const i1 = parcelAt(seed, lx1, lz0, parcel).i;
  for (let i = i0; i <= i1; i++) {
    const mid = colX(seed, i) + 0.5;
    const j0 = parcelAt(seed, mid, lz0, parcel).j;
    const j1 = parcelAt(seed, mid, lz1, parcel).j;
    for (let j = j0; j <= j1; j++) {
      borders(e, ok, i, j);
      const fk = fieldKind(seed, i, j);
      if (fk === FIELD.ORCHARD) {
        orchard(e, ok, i, j);
      } else if (fk === FIELD.FARM) {
        farm(e, ok, i, j);
      }
    }
  }
}

function borders(e: Emitter, ok: Check, i: number, j: number) {
  const seed = e.seed;
  const x0 = colX(seed, i);
  const x1 = colX(seed, i + 1);
  const z0 = rowZ(seed, i, j);
  const z1 = rowZ(seed, i, j + 1);
  for (const side of [0, 1] as const) {
    const ek = edgeKind(seed, i, j, side);
    if (ek !== EDGE.HEDGE && ek !== EDGE.WALL) {
      continue;
    }
    const [bx, bz] = side === 0 ? [x0, z1] : [x1, z0];
    const n = Math.ceil((side === 0 ? z1 - z0 : x1 - x0) / SEGMENT);
    for (let k = 0; k < n; k++) {
      const h = hash32(seed, i * 2 + side, j * 64 + k, 405);
      const sx = x0 + ((bx - x0) * k) / n;
      const sz = z0 + ((bz - z0) * k) / n;
      const r = ok(sx, sz, 0.45);
      if (!r || r.ny < 0.8 || hash01(h) < GATEWAY) {
        continue;
      }
      const ex = x0 + ((bx - x0) * (k + 1)) / n;
      const ez = z0 + ((bz - z0) * (k + 1)) / n;
      const y = r.h;
      if (ek === EDGE.WALL) {
        e.edge(K.WALL, sx, sz, ex, ez, y - 0.1, 0.8 + 0.3 * hash01(hash32(h, 0, 0, 1)), 2, true);
        continue;
      }
      e.edge(K.HEDGE, sx, sz, ex, ez, y - 0.1, 1.2 + 0.7 * hash01(hash32(h, 0, 0, 1)), 255, true);
      if (hash01(hash32(h, 0, 0, 2)) < 0.22) {
        e.point(K.BROADLEAF, sx, sz, y, 1, 0, 0.9 + 0.4 * hash01(hash32(h, 0, 0, 3)), h & 255, true);
      }
    }
  }
}

function orchard(e: Emitter, ok: Check, i: number, j: number) {
  const seed = e.seed;
  const x0 = colX(seed, i);
  const x1 = colX(seed, i + 1);
  const z0 = rowZ(seed, i, j);
  const z1 = rowZ(seed, i, j + 1);
  for (let pz = z0 + 5; pz < z1 - 4; pz += ORCHARD_SPACING) {
    for (let px = x0 + 5; px < x1 - 4; px += ORCHARD_SPACING) {
      const r = ok(px, pz, 0.5);
      if (r && r.ny > 0.85) {
        const scale = 0.85 + 0.25 * hash01(hash32(seed, Math.floor(px), Math.floor(pz), 406));
        e.point(K.FRUIT_TREE, px, pz, r.h, 1, 0, scale, 0, true);
      }
    }
  }
}

/** A lone farm: barn, shed and two trees near the parcel centre. */
function farm(e: Emitter, ok: Check, i: number, j: number) {
  const seed = e.seed;
  const h = hash32(seed, i, j, 407);
  const fx = (colX(seed, i) + colX(seed, i + 1)) / 2 + (hash01(h) - 0.5) * 20;
  const fz = (rowZ(seed, i, j) + rowZ(seed, i, j + 1)) / 2 + (hash01(hash32(h, 0, 0, 1)) - 0.5) * 20;
  const turn = h & 1;
  const r = ok(fx, fz, 0.5);
  if (!r || r.ny <= 0.9) {
    return;
  }
  e.point(K.BARN, fx, fz, r.h, turn ? 0 : 1, turn ? 1 : 0, 1 + 0.3 * hash01(hash32(h, 0, 0, 2)), h & 255, true);
  const sx = fx + (turn ? 12 : 0);
  const sz = fz + (turn ? 0 : 12);
  const rs = ok(sx, sz, 0.3);
  if (rs) {
    e.point(K.SHED, sx, sz, rs.h, 1, 0, 0.9, 0, true);
  }
  for (const [ox, oz] of FARM_TREES) {
    const rt = ok(fx + ox, fz + oz, 0.3);
    if (rt) {
      e.point(K.BROADLEAF, fx + ox, fz + oz, rt.h, 1, 0, 1.2, h & 255, true);
    }
  }
}
