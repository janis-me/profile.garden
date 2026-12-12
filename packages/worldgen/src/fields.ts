// Layer "fields": farmland around cities. Land in lattice space (so field borders follow the same warp as nearby
// streets) is cut into parcels: columns of jittered width, each column cut into rows at its own jittered positions,
// which gives the patchwork of real field systems instead of a checkerboard. Parcel kind and border kind come from
// hashes; all of it is a pure function of the seed and the lattice point.
import { hash01, hash32 } from '@profile-garden/core';
import { pickWeighted } from './math.ts';
import { SURF } from './surfaces.ts';

export interface FieldKind {
  readonly name: string;
  readonly surface: number;
  readonly weight: number;
}

export const FIELD = { PASTURE: 0, CROP: 1, PLOWED: 2, MEADOW: 3, ORCHARD: 4, FARM: 5, COPSE: 6 } as const;

export const FIELD_KINDS: readonly FieldKind[] = [
  { name: 'pasture', surface: SURF.PASTURE, weight: 4 },
  { name: 'crop', surface: SURF.CROP, weight: 3 },
  { name: 'plowed', surface: SURF.PLOWED, weight: 1.2 },
  { name: 'meadow', surface: SURF.MEADOW, weight: 2 },
  { name: 'orchard', surface: SURF.PASTURE, weight: 1.4 },
  { name: 'farm', surface: SURF.PASTURE, weight: 0.8 },
  { name: 'copse', surface: SURF.NONE, weight: 1 },
];
const FIELD_WEIGHTS = FIELD_KINDS.map(k => k.weight);
const FIELD_SUM = FIELD_WEIGHTS.reduce((a, w) => a + w, 0);

/** Parcel border kinds. */
export const EDGE = { HEDGE: 0, WALL: 1, TRACK: 2, OPEN: 3 } as const;
const EDGE_WEIGHTS = [5, 2, 1.4, 1.6];
const EDGE_SUM = EDGE_WEIGHTS.reduce((a, w) => a + w, 0);

/** Mean parcel column width and row depth, lattice meters. */
const COL = 112;
const ROW = 88;
const COL_JITTER = 56;
const ROW_JITTER = 40;

const SALT_COLUMN = 401;
const SALT_ROW = 402;
const SALT_KIND = 403;
const SALT_EDGE = 404;

export const colX = (seed: number, i: number): number =>
  i * COL + (hash01(hash32(seed, i, 0, SALT_COLUMN)) - 0.5) * COL_JITTER;
const colOffset = (seed: number, i: number): number => hash01(hash32(seed, i, 1, SALT_COLUMN)) * ROW;
export const rowZ = (seed: number, i: number, j: number): number =>
  j * ROW + colOffset(seed, i) + (hash01(hash32(seed, i, j, SALT_ROW)) - 0.5) * ROW_JITTER;

/** A parcel: column i, row j and its lattice rectangle. */
export interface Parcel {
  i: number;
  j: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export const newParcel = (): Parcel => ({ i: 0, j: 0, x0: 0, x1: 0, z0: 0, z1: 0 });

/** Row of column i that contains lattice z. Jitter is below half a row, so one step of correction suffices. */
function rowAt(seed: number, i: number, pz: number): number {
  const j = Math.floor((pz - colOffset(seed, i)) / ROW);
  if (rowZ(seed, i, j) > pz) {
    return j - 1;
  }
  return rowZ(seed, i, j + 1) <= pz ? j + 1 : j;
}

export function parcelAt(seed: number, px: number, pz: number, out: Parcel): Parcel {
  let i = Math.floor(px / COL);
  if (colX(seed, i) > px) {
    i--;
  } else if (colX(seed, i + 1) <= px) {
    i++;
  }
  const j = rowAt(seed, i, pz);
  out.i = i;
  out.j = j;
  out.x0 = colX(seed, i);
  out.x1 = colX(seed, i + 1);
  out.z0 = rowZ(seed, i, j);
  out.z1 = rowZ(seed, i, j + 1);
  return out;
}

export const fieldKind = (seed: number, i: number, j: number): number =>
  pickWeighted(FIELD_WEIGHTS, FIELD_SUM, hash01(hash32(seed, i, j, SALT_KIND)), FIELD.PASTURE);

/**
 * Kind of the border owned by parcel (i, j): side 0 = west (x = x0), side 1 = south (z = z0). A function of the
 * border only, so every chunk that sees it agrees.
 */
export const edgeKind = (seed: number, i: number, j: number, side: 0 | 1): number =>
  pickWeighted(EDGE_WEIGHTS, EDGE_SUM, hash01(hash32(seed, i * 2 + side, j, SALT_EDGE)), EDGE.OPEN);

export interface NearestEdge {
  /** Distance in lattice meters. */
  d: number;
  kind: number;
}

/** Distance to the nearest border of parcel p and that border's kind. */
export function nearestEdge(seed: number, px: number, pz: number, p: Parcel, out: NearestEdge): NearestEdge {
  const west = px - p.x0;
  const east = p.x1 - px;
  const south = pz - p.z0;
  const north = p.z1 - pz;
  out.d = west;
  out.kind = edgeKind(seed, p.i, p.j, 0);
  if (south < out.d) {
    out.d = south;
    out.kind = edgeKind(seed, p.i, p.j, 1);
  }
  if (north < out.d) {
    out.d = north;
    out.kind = edgeKind(seed, p.i, p.j + 1, 1);
  }
  if (east < out.d) {
    // the east border is the west border of the neighbouring column's parcel at this z
    out.d = east;
    out.kind = edgeKind(seed, p.i + 1, rowAt(seed, p.i + 1, pz), 0);
  }
  return out;
}
