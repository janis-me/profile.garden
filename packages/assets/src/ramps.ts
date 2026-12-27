// The shapes of the ramps of a skate park, for the asset that is drawn and for the physics. A ramp is a profile along
// local +x, as wide as RAMP_WIDTH across; a quarter pipe is a row of straight pieces, so every piece is convex.
import { RAMP } from '@profile-garden/worldgen';

/** Points along the top of a ramp, by rising x: [along, up] (m). */
export type RampProfile = readonly (readonly [along: number, up: number])[];

export const RAMP_WIDTH = 3;
/** Ramps go this far into the ground, so an uneven one leaves no gap below them (m). */
export const RAMP_FOOT = 0.4;

/** By the variants of RAMP. */
export const RAMP_PROFILES: Readonly<Record<number, RampProfile>> = {
  [RAMP.KICKER]: [
    [-1.8, 0],
    [1.5, 1],
    [1.8, 1],
  ],
  [RAMP.TABLE]: [
    [-4.2, 0],
    [-1.7, 0.95],
    [1.7, 0.95],
    [4.2, 0],
  ],
  [RAMP.QUARTER]: [
    [-2, 0],
    [-1.1, 0.18],
    [-0.3, 0.55],
    [0.3, 1.05],
    [0.7, 1.55],
    [2.2, 1.55],
  ],
  [RAMP.LEDGE]: [
    [-2, 0.45],
    [2, 0.45],
  ],
};
