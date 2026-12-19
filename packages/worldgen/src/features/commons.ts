// Props of the commons (commons.ts): the empty cells of house blocks. Each cell emits its own share, so features
// belong to the chunk that owns the cell, like plot features. Positions are cell offsets (ex, ez) in metres.
import { BLOCK_X, CELL, hash32, rand } from '@profile-garden/core';
import { streetSurface } from '../city.ts';
import { COMMONS, type Commons, commonsOf, isMember, newCommons, POND_WATER, pondRadii } from '../commons.ts';
import type { Ctx } from '../ctx.ts';
import { FLOWER_COLOURS, K, VEGETABLE_KINDS } from '../kinds.ts';
import { RING } from '../math.ts';
import type { Emitter } from './emitter.ts';

const commons = newCommons();

/**
 * The props of empty cell (ix, iz) of block (bx, bz), with lattice corner (x0, z0) and terrace height y. The ground of
 * a commons is the street surface (commonsHeight), so props with a given height sample it; only the pond sits at y.
 */
export function commonsFeatures(
  ctx: Ctx,
  e: Emitter,
  bx: number,
  bz: number,
  mask: number,
  ix: number,
  iz: number,
  x0: number,
  z0: number,
  y: number,
) {
  const c = commonsOf(e.seed, bx, bz, mask, ix, iz, commons);
  const cell = ix + BLOCK_X * iz;
  const h = hash32(c.h, ix, iz, 7);
  const r = rand(h, 9);
  const at = (kind: number, ex: number, ez: number, fx: number, fz: number, scale: number, variant: number) =>
    e.point(kind, x0 + ex, z0 + ez, y, fx, fz, scale, variant, true);
  /** One choice per cell of an n x n jittered grid over the cell, margin m from its edges. */
  const grid = (n: number, m: number, pick: (ex: number, ez: number, k: number) => void) => {
    const step = (CELL - 2 * m) / n;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        pick(m + (i + 0.15 + 0.7 * r(k + 100)) * step, m + (j + 0.15 + 0.7 * r(k + 200)) * step, k);
      }
    }
  };
  switch (c.kind) {
    case COMMONS.POND:
      if (cell === c.centre) {
        pond(e, c, x0, z0, y, r);
      } else {
        grid(2, 2, (ex, ez, k) => {
          const p = r(k);
          if (p < 0.35) {
            at(K.BROADLEAF, ex, ez, 1, 0, 0.6 + 0.4 * r(k + 10), k);
          } else if (p < 0.75) {
            at(K.FLOWERS, ex, ez, 1, 0, 0.9 + 0.4 * r(k + 10), (h + k) % FLOWER_COLOURS);
          }
        });
      }
      break;
    case COMMONS.GROVE:
      grid(3, 1.5, (ex, ez, k) => {
        const p = r(k);
        if (p < 0.5) {
          const conifer = r(k + 20) < 0.4;
          at(conifer ? K.CONIFER : K.BROADLEAF, ex, ez, 1, 0, (conifer ? 0.55 : 0.75) + 0.4 * r(k + 10), k);
        } else if (p < 0.7) {
          at(K.BUSH, ex, ez, 1, 0, 0.7 + 0.4 * r(k + 10), k);
        } else if (p < 0.8) {
          at(K.ROCK, ex, ez, r(k + 30) - 0.5, 0.5, 0.5 + 0.4 * r(k + 10), k);
        } else if (p < 0.92) {
          at(K.FLOWERS, ex, ez, 1, 0, 0.8, (h + k) % FLOWER_COLOURS);
        }
      });
      break;
    case COMMONS.MEADOW:
      grid(4, 1.2, (ex, ez, k) => {
        const p = r(k);
        if (p < 0.55) {
          at(K.FLOWERS, ex, ez, 1, 0, 0.9 + 0.5 * r(k + 10), (h + (k >> 2)) % FLOWER_COLOURS);
        } else if (p < 0.6) {
          at(K.BUSH, ex, ez, 1, 0, 0.6 + 0.3 * r(k + 10), k);
        } else if (p < 0.63) {
          at(K.ROCK, ex, ez, r(k + 30) - 0.5, 0.5, 0.4 + 0.3 * r(k + 10), k);
        }
      });
      if (cell === c.centre) {
        at(K.BROADLEAF, 8 + 3 * r(40) - 1.5, 8 + 3 * r(41) - 1.5, 1, 0, 0.8 + 0.3 * r(42), h & 255);
      }
      break;
    case COMMONS.PARK:
      park(c, ix, iz, at, r, h);
      break;
    case COMMONS.GARDEN:
      garden(ctx, c, cell, at, e, x0, z0, h);
      break;
    case COMMONS.PLAZA:
      plaza(ctx, c, ix, iz, at, e, x0, z0, h);
      break;
    default:
  }
}

type At = (kind: number, ex: number, ez: number, fx: number, fz: number, scale: number, variant: number) => boolean;

function pond(e: Emitter, c: Commons, x0: number, z0: number, y: number, r: (k: number) => number) {
  const [rx, rz] = pondRadii(c);
  const cx = x0 + CELL / 2;
  const cz = z0 + CELL / 2;
  e.point(K.POND, cx, cz, y - POND_WATER, rx, rz, 1, c.h & 255, true);
  for (const [k, [dx, dz]] of RING.entries()) {
    const p = r(k);
    const out = 1.02 + 0.2 * r(k + 20);
    const px = cx + dx * rx * out;
    const pz = cz + dz * rz * out;
    if (p < 0.45) {
      e.point(K.REEDS, px, pz, y, dx, dz, 0.8 + 0.5 * r(k + 40), k, true);
    } else if (p < 0.62) {
      e.point(K.ROCK, px, pz, y, dx, dz, 0.4 + 0.3 * r(k + 40), k, true);
    } else if (p < 0.72) {
      e.point(K.BUSH, cx + dx * (rx + 1.4), cz + dz * (rz + 1.4), y, 1, 0, 0.7, k, true);
    } else if (p < 0.8) {
      e.point(K.FLOWERS, cx + dx * (rx + 1), cz + dz * (rz + 1), y, 1, 0, 0.9, k % FLOWER_COLOURS, true);
    }
  }
  // a bench on the shore, looking at the water
  const side = c.h & 1 ? 1 : -1;
  e.point(K.BENCH, cx, cz + side * (rz + 1.6), y, 0, -side, 1, 0, true);
}

function park(c: Commons, ix: number, iz: number, at: At, r: (k: number) => number, h: number) {
  // The worn path (commonsMark) runs along the long side of the commons. Work in path coordinates: p along the path,
  // q across it, with the path at q = line in this cell.
  const along = c.ix1 - c.ix0 >= c.iz1 - c.iz0;
  const shift = c.h & 1 ? 1.5 : -1.5;
  const line = along
    ? ((c.iz1 - c.iz0 + 1) * CELL) / 2 - shift - (iz - c.iz0) * CELL
    : ((c.ix1 - c.ix0 + 1) * CELL) / 2 - shift - (ix - c.ix0) * CELL;
  const put = (kind: number, p: number, q: number, fq: number, scale: number, variant: number) => {
    if (q > 1 && q < CELL - 1) {
      at(kind, along ? p : q, along ? q : p, along ? 0 : fq, along ? fq : 0, scale, variant);
    }
  };
  // a bench beside the path, on the side with room, looking at it
  const side = line < CELL / 2 ? 1 : -1;
  put(K.BENCH, CELL / 2, line + side * 2.2, -side, 1, 0);
  if (ix + BLOCK_X * iz === c.centre) {
    put(K.LAMP, CELL / 2 + 3, line + side * 1.4, 1, 0.8, 0);
  }
  // trees and flowers away from the path
  for (let k = 0; k < 5; k++) {
    const p = 2 + 12 * r(10 + k);
    const q = 2 + 12 * r(20 + k);
    const off = q - line;
    if (off < 3.5 && off > -3.5) {
      continue;
    }
    if (k < 2) {
      put(K.BROADLEAF, p, q, 1, 0.75 + 0.4 * r(30 + k), (h >>> (k * 4)) & 255);
    } else {
      put(K.FLOWERS, p, q, 1, 0.9, (h + k) % FLOWER_COLOURS);
    }
  }
}

function garden(ctx: Ctx, c: Commons, cell: number, at: At, e: Emitter, x0: number, z0: number, h: number) {
  // rows are short and the surface is smooth: base them on the lower end so they never float
  const row = (ax: number, az: number, bx: number, bz: number, kind: number, variant: number) => {
    const y = Math.min(streetSurface(ctx, x0 + ax, z0 + az), streetSurface(ctx, x0 + bx, z0 + bz));
    e.edge(kind, x0 + ax, z0 + az, x0 + bx, z0 + bz, y, 1, variant, true);
  };
  if (c.size > 1 && cell === c.centre) {
    // the shared corner of the community garden: a shed, a table and flowers along the path
    at(K.SHED, 4, 8, 0, 1, 0.9, h & 255);
    at(K.TABLE, 12, 8, 0, 1, 1, h % 3);
    row(6.9, 2.5, 6.9, 13.5, K.FLOWER_ROW, h % FLOWER_COLOURS);
    row(9.1, 2.5, 9.1, 13.5, K.FLOWER_ROW, (h + 1) % FLOWER_COLOURS);
    return;
  }
  const left = h % VEGETABLE_KINDS;
  const right = (h >>> 3) % VEGETABLE_KINDS;
  for (let ez = 3.3; ez < 13; ez += 1.15) {
    row(2, ez, 6.1, ez, K.VEG_ROW, left);
    row(9.9, ez, 14, ez, K.VEG_ROW, right);
  }
}

function plaza(ctx: Ctx, c: Commons, ix: number, iz: number, at: At, e: Emitter, x0: number, z0: number, h: number) {
  // the fountain stands at the centre of the commons' bounding box, emitted by the cell that holds it
  const u = ((c.ix1 - c.ix0 + 1) * CELL) / 2;
  const v = ((c.iz1 - c.iz0 + 1) * CELL) / 2;
  const fx = c.ix0 + Math.floor((u - 0.01) / CELL);
  const fz = c.iz0 + Math.floor((v - 0.01) / CELL);
  const ex = u - (fx - c.ix0) * CELL;
  const ez = v - (fz - c.iz0) * CELL;
  if (ix === fx && iz === fz && isMember(c, fx, fz)) {
    e.point(K.FOUNTAIN, x0 + ex, z0 + ez, streetSurface(ctx, x0 + ex, z0 + ez), 1, 0, 0.5, h & 255, true);
    at(K.BENCH, ex - 4, ez, 1, 0, 1, 0);
    at(K.BENCH, ex + 4, ez, -1, 0, 1, 0);
  }
  // lamps and small trees in the cell's corners that are corners of the plaza
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    if (isMember(c, ix + sx, iz) || isMember(c, ix, iz + sz)) {
      continue;
    }
    const cx = sx < 0 ? 3 : CELL - 3;
    const cz = sz < 0 ? 3 : CELL - 3;
    if ((sx + sz + ix + iz) & 1) {
      at(K.LAMP, cx, cz, 1, 0, 0.8, 0);
    } else {
      at(K.BROADLEAF, cx, cz, 1, 0, 0.55, (h >>> (sx + 2)) & 255);
    }
  }
}
