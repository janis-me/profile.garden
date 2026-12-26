// How the player's character comes into the world at the start, as pure functions of the seconds since it came into
// view: it drops in, is squashed a little when it lands, and blades of grass fly up. Drawn by Arrival.tsx and Blades.tsx.

/** It falls from this high (m) in this time (s). */
const DROP = 5;
export const FALL = 0.34;
const STRETCH = 0.14;
/** The squash: how much, how fast it swings and how fast it dies away (1 / s). */
const SQUASH = 0.5;
const SWING = 17;
const CALM = 6.5;
/** Everything is still after this long (s). */
export const REST = 1.5;

/** Height above the ground (m) and stretch of the body. */
export function drop(s: number): { y: number; stretch: number } {
  if (s < FALL) {
    const k = Math.max(0, s) / FALL;
    return { y: DROP * (1 - k * k), stretch: 1 + STRETCH * k };
  }
  const after = s - FALL;
  return { y: 0, stretch: 1 - SQUASH * Math.exp(-CALM * after) * Math.sin(SWING * after) };
}

/** A blade in the air: metres from where the character landed, size (0 to 1) and turn (rad). */
export interface Blade {
  x: number;
  y: number;
  z: number;
  size: number;
  turn: number;
}

/** How long they fly (s). */
const FLIGHT = 0.85;
const GRAVITY = 7;

const frac = (v: number) => v - Math.floor(v);

/** The way of blade `i` of `count`: outwards in a ring, up and down again. */
export function blade(i: number, count: number, s: number): Blade {
  const t = s - FALL;
  const luck = frac(i * 0.618);
  const angle = ((i + luck * 0.7) / count) * Math.PI * 2;
  const out = 0.25 + (1 - Math.exp(-3 * Math.max(0, t))) * (0.5 + luck * 0.5);
  const up = 1.7 + frac(i * 0.382) * 1.5;
  return {
    x: Math.cos(angle) * out,
    y: Math.max(0.04, up * t - (GRAVITY / 2) * t * t),
    z: Math.sin(angle) * out,
    size: t <= 0 || t >= FLIGHT ? 0 : Math.min(1, (FLIGHT - t) * 5),
    turn: t * (6 + luck * 8) + i,
  };
}
