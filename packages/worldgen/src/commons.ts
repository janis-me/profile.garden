// Layer "commons": the empty cells of house blocks. Placement leaves single cells without a plot, so many
// blocks have a few empty cells. Neighbouring empty cells of a block form one commons, and each commons becomes a pond,
// grove, wildflower meadow, pocket park, community garden or small plaza, chosen from a hash. Needs no baked data.
// Ground (heights, painted surfaces) is decided here and read by the terraces in city.ts; props are in
// features/commons.ts.
import { BLOCK_X, BLOCK_Z, CELL, hash01, hash32 } from '@profile-garden/core';
import { clamp01, pickWeighted, smooth } from './math.ts';
import { SURF } from './surfaces.ts';

export const COMMONS = { POND: 0, GROVE: 1, MEADOW: 2, PARK: 3, GARDEN: 4, PLAZA: 5 } as const;

/** Weights of the commons kinds for one cell and for larger commons (indexed by COMMONS). */
const WEIGHTS_SINGLE = [2, 2, 2, 2, 0, 1.2];
const WEIGHTS_LARGE = [2, 2, 2, 2, 1.6, 0.6];
const sum = (w: readonly number[]) => w.reduce((a, b) => a + b, 0);
const SUM_SINGLE = sum(WEIGHTS_SINGLE);
const SUM_LARGE = sum(WEIGHTS_LARGE);
const SALT = 801;

const CELLS = BLOCK_X * BLOCK_Z;

/**
 * COMPONENT[empty * CELLS + i]: the cells (bit mask, bit ix + BLOCK_X * iz) of the commons that contains cell i, for a
 * block whose empty cells are `empty`; 0 when cell i is not empty. Cells connect through shared sides.
 */
const COMPONENT = (() => {
  const out = new Uint8Array(256 * CELLS);
  for (let empty = 0; empty < 256; empty++) {
    for (let i = 0; i < CELLS; i++) {
      if (((empty >> i) & 1) === 1) {
        out[empty * CELLS + i] = component(empty, i);
      }
    }
  }
  return out;
})();

/** The cells of `empty` connected to cell `start` through shared sides, as a bit mask. */
function component(empty: number, start: number): number {
  let comp = 0;
  const stack = [start];
  while (stack.length) {
    const c = stack.pop() ?? 0;
    if (((empty >> c) & 1) === 0 || ((comp >> c) & 1) === 1) {
      continue;
    }
    comp |= 1 << c;
    const x = c % BLOCK_X;
    const z = (c - x) / BLOCK_X;
    for (const [ok, next] of [
      [x > 0, c - 1],
      [x < BLOCK_X - 1, c + 1],
      [z > 0, c - BLOCK_X],
      [z < BLOCK_Z - 1, c + BLOCK_X],
    ] as const) {
      if (ok) {
        stack.push(next);
      }
    }
  }
  return comp;
}

/** A commons and where it lies in its block (cells). */
export interface Commons {
  kind: number;
  /** Member cells as a bit mask (bit ix + BLOCK_X * iz). */
  cells: number;
  /** Number of member cells. */
  size: number;
  /** Bounding box in cells, inclusive. */
  ix0: number;
  iz0: number;
  ix1: number;
  iz1: number;
  /** The member cell that holds a single centrepiece (the pond, the shed), as a cell index. */
  centre: number;
  /** Hash for the commons' own choices. */
  h: number;
}

export const newCommons = (): Commons => ({
  kind: 0,
  cells: 0,
  size: 0,
  ix0: 0,
  iz0: 0,
  ix1: 0,
  iz1: 0,
  centre: 0,
  h: 0,
});

/** The commons containing empty cell (ix, iz) of block (bx, bz) with plot mask `mask`. */
export function commonsOf(seed: number, bx: number, bz: number, mask: number, ix: number, iz: number, out: Commons) {
  const cells = COMPONENT[(~mask & 255) * CELLS + ix + BLOCK_X * iz];
  let first = -1;
  let size = 0;
  out.ix0 = BLOCK_X;
  out.iz0 = BLOCK_Z;
  out.ix1 = -1;
  out.iz1 = -1;
  for (let c = 0; c < CELLS; c++) {
    if (((cells >> c) & 1) === 0) {
      continue;
    }
    if (first < 0) {
      first = c;
    }
    size++;
    const x = c % BLOCK_X;
    const z = (c - x) / BLOCK_X;
    out.ix0 = Math.min(out.ix0, x);
    out.iz0 = Math.min(out.iz0, z);
    out.ix1 = Math.max(out.ix1, x);
    out.iz1 = Math.max(out.iz1, z);
  }
  const h = hash32(seed, bx * CELLS + first, bz, SALT);
  out.cells = cells;
  out.size = size;
  out.kind =
    size > 1
      ? pickWeighted(WEIGHTS_LARGE, SUM_LARGE, hash01(h), COMMONS.PARK)
      : pickWeighted(WEIGHTS_SINGLE, SUM_SINGLE, hash01(h), COMMONS.PARK);
  let pick = (h >>> 8) % size;
  out.centre = first;
  for (let c = 0; c < CELLS; c++) {
    if (((cells >> c) & 1) === 1 && pick-- === 0) {
      out.centre = c;
      break;
    }
  }
  out.h = hash32(h, size, cells, SALT + 1);
  return out;
}

export const isMember = (c: Commons, ix: number, iz: number): boolean =>
  ix >= 0 && ix < BLOCK_X && iz >= 0 && iz < BLOCK_Z && ((c.cells >> (ix + BLOCK_X * iz)) & 1) === 1;

/** Pond in its cell: radii (m) by hash, basin depth and water level below the pond's flat ground (the cell's terrace height). */
const POND_DEPTH = 1.6;
export const POND_WATER = 0.35;
export const pondRadii = (c: Commons): [number, number] => [
  5 + 1.2 * hash01(hash32(c.h, 1, 0, 5)),
  4.6 + 1.2 * hash01(hash32(c.h, 2, 0, 5)),
];

/** Pond ellipse value at (ex, ez) in the pond cell: below 1 inside. */
function pondShape(c: Commons, ex: number, ez: number, jitter: number): number {
  const [rx, rz] = pondRadii(c);
  const dx = (ex - CELL / 2) / rx;
  const dz = (ez - CELL / 2) / rz;
  return dx * dx + dz * dz + jitter * 0.08;
}

/**
 * Ground height of a commons at (ex, ez) in cell (ix, iz). A commons follows the smooth street `surface`, so it needs
 * no terrace walls; only the pond lies flat, at its cell's terrace height `terrace`, so its water line is level. The
 * flat ground fades into the surface before the cell's edge.
 */
export function commonsHeight(
  c: Commons,
  ix: number,
  iz: number,
  ex: number,
  ez: number,
  jitter: number,
  terrace: number,
  surface: number,
): number {
  if (c.kind !== COMMONS.POND || ix + BLOCK_X * iz !== c.centre) {
    return surface;
  }
  const q = pondShape(c, ex, ez, jitter);
  const edge = Math.min(ex, CELL - ex, ez, CELL - ez);
  const flat = (1 - smooth(clamp01((q - 1.1) / 0.6))) * smooth(clamp01(edge / 1.2));
  const h = surface + (terrace - surface) * flat;
  return q < 1 ? h - POND_DEPTH * smooth(1 - q) : h;
}

/** Water level at a point of a commons: that of the pond in whose basin it lies, -Infinity elsewhere. */
export function commonsWater(
  c: Commons,
  ix: number,
  iz: number,
  ex: number,
  ez: number,
  jitter: number,
  terrace: number,
): number {
  const inside = c.kind === COMMONS.POND && ix + BLOCK_X * iz === c.centre && pondShape(c, ex, ez, jitter) < 1;
  return inside ? terrace - POND_WATER : Number.NEGATIVE_INFINITY;
}

/** Lot surface of a commons kind (painted under its marks). */
export const COMMONS_SURFACE: readonly number[] = [
  SURF.MEADOW,
  SURF.NONE,
  SURF.MEADOW,
  SURF.LAWN,
  SURF.LAWN,
  SURF.LAWN,
];

/**
 * Small surfaces of the commons at offset (ex, ez) in cell (ix, iz): shore, worn paths, beds, paving. Writes the
 * strongest to `out` (left alone where there is none).
 */
export function commonsMark(
  c: Commons,
  ix: number,
  iz: number,
  ex: number,
  ez: number,
  jitter: number,
  out: { mark: number; markCover: number },
): void {
  // position in the commons' bounding box (m)
  const u = (ix - c.ix0) * CELL + ex;
  const v = (iz - c.iz0) * CELL + ez;
  const w = (c.ix1 - c.ix0 + 1) * CELL;
  const d = (c.iz1 - c.iz0 + 1) * CELL;
  const put = (surf: number, cover: number) => {
    if (cover > out.markCover) {
      out.mark = surf;
      out.markCover = cover;
    }
  };
  switch (c.kind) {
    case COMMONS.POND:
      if (ix + BLOCK_X * iz === c.centre) {
        const q = pondShape(c, ex, ez, jitter);
        put(SURF.SHORE, clamp01((1.45 - q) * 3));
      }
      break;
    case COMMONS.MEADOW:
    case COMMONS.PARK: {
      // a worn path along the commons' long side, meandering
      const along = w >= d;
      const off = (along ? v - d / 2 : u - w / 2) + jitter * 1.1 + (c.h & 1 ? 1.5 : -1.5);
      put(SURF.WORN, clamp01((0.6 - Math.abs(off)) * 1.6 + 0.5) * (c.kind === COMMONS.PARK ? 0.9 : 0.7));
      break;
    }
    case COMMONS.GROVE:
      // forest floor: patches of bare ground under the trees
      put(SURF.WORN, clamp01(jitter * 1.4 - 0.1) * 0.6);
      break;
    case COMMONS.GARDEN: {
      // a bed either side of a path through each cell, across the block
      const path = Math.abs(ex - CELL / 2);
      put(SURF.DIRT, clamp01((0.75 - path + jitter * 0.2) * 1.7 + 0.5));
      // the centre cell of a larger garden is its lawn with the shed (features/commons.ts)
      const hub = c.size > 1 && ix + BLOCK_X * iz === c.centre;
      if (!hub && path > 1.6 && path < 6.4 && ez > 2.5 && ez < 13.5) {
        const edge = Math.min(path - 1.6, 6.4 - path, ez - 2.5, 13.5 - ez);
        put(SURF.PLOWED, clamp01((edge + jitter * 0.2) * 1.7 + 0.5));
      }
      break;
    }
    case COMMONS.PLAZA: {
      const r = 2.5;
      const qu = Math.abs(u - w / 2) - (w / 2 - 2) + r;
      const qv = Math.abs(v - d / 2) - (d / 2 - 2) + r;
      const ou = Math.max(qu, 0);
      const ov = Math.max(qv, 0);
      const dist = Math.sqrt(ou * ou + ov * ov) + Math.min(Math.max(qu, qv), 0) - r;
      put(SURF.PAVED, clamp01(0.5 - (dist - jitter * 0.3) * 1.7));
      break;
    }
    default:
  }
}
