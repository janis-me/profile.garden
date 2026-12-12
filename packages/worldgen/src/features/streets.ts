// Street furniture: trees and lamps along the gaps after a block (the x gap beside its row and the z gap beside its
// column), with the same presence and downgrade rules as the street surface in city.ts.
import {
  AXIS_X,
  AXIS_Z,
  blockStart,
  gapKind,
  PAD_X,
  PAD_Z,
  STREET,
  type StreetKind,
  streetKind,
} from '@profile-garden/core';
import { streetSurface } from '../city.ts';
import { type Ctx, lotAt } from '../ctx.ts';
import { K } from '../kinds.ts';
import { LOT } from '../lots.ts';
import type { Emitter } from './emitter.ts';

const isSparse = (lot: number): boolean => lot === LOT.NONE || lot === LOT.HOMESTEAD;

export function streetFurniture(ctx: Ctx, e: Emitter, bx: number, bz: number) {
  const a = lotAt(ctx, bx, bz);
  gap(ctx, e, bx, bz, a, true);
  gap(ctx, e, bx, bz, a, false);
}

function gap(ctx: Ctx, e: Emitter, bx: number, bz: number, a: number, alongX: boolean) {
  const b = alongX ? lotAt(ctx, bx + 1, bz) : lotAt(ctx, bx, bz + 1);
  if (a === LOT.NONE && b === LOT.NONE) {
    return;
  }
  const table = alongX ? gapKind(AXIS_X, bx) : gapKind(AXIS_Z, bz);
  const kind = isSparse(a) && isSparse(b) && table >= STREET.LANE ? STREET.TRACK : table;
  const k = streetKind(kind);
  if (!(k.trees || k.lamps)) {
    return;
  }
  const w = streetKind(table).width;
  // gap centre line (across) and the stretch along the block's pad
  const centre = (alongX ? blockStart(AXIS_X, bx) + PAD_X : blockStart(AXIS_Z, bz) + PAD_Z) + w / 2;
  const s0 = alongX ? blockStart(AXIS_Z, bz) : blockStart(AXIS_X, bx);
  const len = alongX ? PAD_Z : PAD_X;
  const at = (along: number, across: number): [number, number] =>
    alongX ? [centre + across, s0 + along] : [s0 + along, centre + across];
  if (k.trees) {
    trees(ctx, e, k, w, len, at, bx * 7 + bz * 3);
  }
  if (k.lamps) {
    lamps(ctx, e, k, len, at, alongX, (bx + bz) & 1 ? 1 : -1);
  }
}

type Along = (along: number, across: number) => [number, number];

/** Street trees on both verges. */
function trees(ctx: Ctx, e: Emitter, k: StreetKind, width: number, len: number, at: Along, variant: number) {
  const verge = k.paved / 2 + (width - k.paved) / 4;
  for (let t = k.trees / 2; t < len; t += k.trees) {
    for (const side of [-1, 1]) {
      const [px, pz] = at(t, side * verge);
      e.point(K.BROADLEAF, px, pz, streetSurface(ctx, px, pz), 1, 0, 0.75, (variant + side) & 255);
    }
  }
}

/** Lamps on one side of the street, facing it. */
function lamps(ctx: Ctx, e: Emitter, k: StreetKind, len: number, at: Along, alongX: boolean, side: number) {
  for (let t = k.lamps / 2 + 3; t < len; t += k.lamps) {
    const [px, pz] = at(t, side * (k.paved / 2 + 0.7));
    e.point(K.LAMP, px, pz, streetSurface(ctx, px, pz), alongX ? -side : 0, alongX ? 0 : -side, 1, 0);
  }
}
