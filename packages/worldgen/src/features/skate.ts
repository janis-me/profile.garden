// The skate park: ramps, ledges and what stands around them, in one layout for the park at the start (spawn.ts) and
// for those in the towns (lots.ts). It fills 54 x 22 m; x runs along its length.
import { K, RAMP } from '../kinds.ts';

/** Places a thing at (x, z) from the middle of the park, facing (fx, fz). */
export type Put = (kind: number, x: number, z: number, fx: number, fz: number, variant: number) => void;

/** Ramps rise towards the side they face; two of them side by side are twice as wide. */
const RAMPS: readonly (readonly [variant: number, x: number, z: number, facing: 1 | -1])[] = [
  // up a quarter pipe, over the table, up the other one and back
  [RAMP.QUARTER, -24, -7, -1],
  [RAMP.QUARTER, -24, -4, -1],
  [RAMP.TABLE, 0, -7, 1],
  [RAMP.TABLE, 0, -4, 1],
  [RAMP.QUARTER, 24, -7, 1],
  [RAMP.QUARTER, 24, -4, 1],
  // two kickers with a ledge in the gap
  [RAMP.KICKER, -8, 4, 1],
  [RAMP.LEDGE, 0, 4, 1],
  [RAMP.KICKER, 8, 4, -1],
  [RAMP.LEDGE, -20, 5, 1],
  [RAMP.LEDGE, 20, 5, 1],
];

export function skatePark(put: Put): void {
  for (const [variant, x, z, facing] of RAMPS) {
    put(K.RAMP, x, z, facing, 0, variant);
  }
  for (const x of [-13, 13]) {
    put(K.BENCH, x, 9.5, 0, -1, 0);
    put(K.LAMP, x + 6, 10, 0, -1, 0);
  }
}
