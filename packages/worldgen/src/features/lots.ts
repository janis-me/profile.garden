// Features of open city blocks: squares, ponds, parks, allotments and skate parks.
import { AXIS_X, AXIS_Z, blockStart, hash01, hash32, PAD_X, PAD_Z } from '@profile-garden/core';
import { flatHeight, POND_RX, POND_RZ, POND_WATER, streetSurface } from '../city.ts';
import type { Ctx } from '../ctx.ts';
import { K } from '../kinds.ts';
import { LOT } from '../lots.ts';
import { RING8 } from '../math.ts';
import type { Emitter } from './emitter.ts';
import { skatePark } from './skate.ts';

const SALT = 501;
const SQUARE_BENCHES = [
  [-9, 0, 1, 0],
  [9, 0, -1, 0],
  [0, -8, 0, 1],
  [0, 8, 0, -1],
] as const;

export function lotFeatures(ctx: Ctx, e: Emitter, bx: number, bz: number, lot: number) {
  const x0 = blockStart(AXIS_X, bx);
  const z0 = blockStart(AXIS_Z, bz);
  const h = hash32(e.seed, bx, bz, SALT);
  switch (lot) {
    case LOT.SQUARE:
      square(e, x0 + PAD_X / 2, z0 + PAD_Z / 2, flatHeight(ctx, bx, bz), h);
      break;
    case LOT.POND:
      pond(e, x0 + PAD_X / 2, z0 + PAD_Z / 2, flatHeight(ctx, bx, bz), h);
      break;
    case LOT.PARK:
      park(ctx, e, x0 + PAD_X / 2, z0 + PAD_Z / 2);
      break;
    case LOT.SKATE_PARK: {
      const y = flatHeight(ctx, bx, bz);
      skatePark((kind, x, z, fx, fz, variant) =>
        e.point(kind, x0 + PAD_X / 2 + x, z0 + PAD_Z / 2 + z, y, fx, fz, 1, variant),
      );
      break;
    }
    case LOT.ALLOTMENTS:
      allotments(ctx, e, x0, z0, h);
      break;
    default:
      break;
  }
}

function square(e: Emitter, cx: number, cz: number, y: number, h: number) {
  e.point(K.FOUNTAIN, cx, cz, y, 1, 0, 1 + 0.4 * hash01(h), h & 255);
  for (const [ox, oz, fx, fz] of SQUARE_BENCHES) {
    e.point(K.BENCH, cx + ox, cz + oz, y, fx, fz, 1, 0);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      e.point(K.BROADLEAF, cx + sx * 24, cz + sz * 9, y, 1, 0, 0.9, h & 255);
      e.point(K.LAMP, cx + sx * 30, cz + sz * 14, y, 1, 0, 1, 0);
    }
  }
}

function pond(e: Emitter, cx: number, cz: number, y: number, h: number) {
  e.point(K.POND, cx, cz, y - POND_WATER, POND_RX, POND_RZ, 1, h & 255);
  RING8.forEach(([dx, dz], k) => {
    const r = 1.12 + 0.1 * hash01(hash32(h, k, 0, 2));
    if (hash01(hash32(h, k, 1, 2)) < 0.7) {
      e.point(K.BUSH, cx + dx * POND_RX * r, cz + dz * POND_RZ * r, y, 1, 0, 0.7, k);
    }
  });
  e.point(K.BROADLEAF, cx - POND_RX - 5, cz, y, 1, 0, 1.1, h & 255);
  e.point(K.BENCH, cx, cz - POND_RZ - 3, y, 0, 1, 1, 0);
}

function park(ctx: Ctx, e: Emitter, cx: number, cz: number) {
  e.point(K.BENCH, cx - 6, cz, streetSurface(ctx, cx - 6, cz), 1, 0, 1, 0);
  e.point(K.BENCH, cx + 6, cz, streetSurface(ctx, cx + 6, cz), -1, 0, 1, 0);
  e.point(K.LAMP, cx, cz + 4, streetSurface(ctx, cx, cz + 4), 1, 0, 1, 0);
}

function allotments(ctx: Ctx, e: Emitter, x0: number, z0: number, h: number) {
  for (let k = 0; k < 3; k++) {
    const px = x0 + 8 + k * 22 + 4 * hash01(hash32(h, k, 0, 3));
    const pz = z0 + (k & 1 ? PAD_Z - 5 : 5);
    e.point(K.SHED, px, pz, streetSurface(ctx, px, pz), 1, 0, 0.8 + 0.3 * hash01(hash32(h, k, 1, 3)), k);
  }
}
