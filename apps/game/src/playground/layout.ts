// The playground on the green around the start: ramps for the skateboard, trampolines and balls. It stands between the
// plaza and the old trees (worldgen features/spawn.ts), and leaves the way from the start to the fountain free. The map
// knows nothing of it, so it can change without a new bake.
import { SOLID } from '@profile-garden/assets';
import type { Point } from '../avatar/ground.ts';

/** The side view of a ramp, convex, along its run (m). */
type Profile = readonly (readonly [along: number, up: number])[];

const KICKER: Profile = [
  [-1.8, 0],
  [1.5, 1.05],
  [1.8, 1.05],
  [1.8, 0],
];
const TABLE: Profile = [
  [-4.2, 0],
  [-1.7, 0.95],
  [1.7, 0.95],
  [4.2, 0],
];

export interface Ramp {
  /** From the middle of the green (m). */
  at: Point;
  /** Turn around the vertical axis (rad); the run goes along local +x. */
  yaw: number;
  width: number;
  profile: Profile;
}

export interface Trampoline {
  at: Point;
  radius: number;
  /** Speed upwards it gives (m/s). */
  power: number;
}

/** A place at a distance from the middle, by its angle: 0 is east (+x), a quarter turn is south (+z). */
const polar = (r: number, turn: number): Point => ({
  x: Math.cos(turn * Math.PI * 2) * r,
  z: Math.sin(turn * Math.PI * 2) * r,
});

/** Ramps run along the circle, so a round around the plaza takes all of them. */
const ramp = (turn: number, profile: Profile, width: number): Ramp => ({
  at: polar(18.5, turn),
  yaw: -(turn + 0.25) * Math.PI * 2,
  width,
  profile,
});

export const RAMPS: readonly Ramp[] = [ramp(0.42, TABLE, 3), ramp(0.6, KICKER, 2.4), ramp(0.7, KICKER, 2.4)];

export const TRAMPOLINES: readonly Trampoline[] = [
  { at: polar(18, 0.06), radius: 1.3, power: 8.5 },
  { at: polar(18.5, 0.99), radius: 1.3, power: 10 },
  { at: polar(18, 0.92), radius: 1.6, power: 12 },
];

/** The mat above the ground, and the rim around it (m). */
export const MAT_HEIGHT = 0.22;
export const RIM = 0.25;
/** Feet this close to a mat push it down (m). */
const CONTACT = 0.1;

/** The trampoline that somebody stands on: `at` from the middle of the green, with the feet `above` its mat (m). */
export const matUnder = (at: Point, above: (t: Trampoline) => number): Trampoline | undefined =>
  TRAMPOLINES.find(t => Math.hypot(at.x - t.at.x, at.z - t.at.z) < t.radius && above(t) < CONTACT);

export const BALLS: readonly Point[] = [
  { x: -4.5, z: 15.5 },
  { x: 5.5, z: 16.5 },
  { x: 7, z: 19 },
];

/** Grass ends this far around a thing, as a share of its radius: the corners of a ramp stay in the grass. */
const CLEARED = 1.1;

/** Every ramp and trampoline as a circle around it. */
const circles = [
  ...RAMPS.map(r => ({ at: r.at, radius: Math.max(...r.profile.map(([x]) => x)) })),
  ...TRAMPOLINES.map(t => ({ at: t.at, radius: t.radius })),
];

/** Room that strolling characters leave, in the rows that `Ground` reads (SOLID_STRIDE numbers each). */
export const obstacles = (centre: Point): number[][] =>
  circles.map(({ at, radius }) => [SOLID.BALL, centre.x + at.x, 0, centre.z + at.z, radius, 0, 0, 0]);

/** Where no grass grows, or it would stand in the trampolines and along the low ends of the ramps. */
export const clearings = (centre: Point): { x: number; z: number; radius: number }[] =>
  circles.map(({ at, radius }) => ({ x: centre.x + at.x, z: centre.z + at.z, radius: radius * CLEARED }));

/** Whether a point (from the middle of the green) is on a ramp. */
export const onRamp = (p: Point): boolean =>
  RAMPS.some(({ at, yaw, width, profile }) => {
    const [x, z] = [p.x - at.x, p.z - at.z];
    // the way of three.js to turn around the vertical axis, backwards
    const along = x * Math.cos(yaw) - z * Math.sin(yaw);
    const across = x * Math.sin(yaw) + z * Math.cos(yaw);
    const ends = profile.map(([a]) => a);
    return Math.abs(across) <= width / 2 && along >= Math.min(...ends) && along <= Math.max(...ends);
  });

/** The ramps go this far into the ground, so an uneven meadow leaves no gap below them (m). */
export const RAMP_FOOT = 0.4;

/** The corners of a ramp: its profile at both sides, and its ends once more below the ground. */
export function rampPoints({ profile, width }: Ramp): Float32Array {
  const along = profile.map(([x]) => x);
  const side = [...profile, [Math.min(...along), -RAMP_FOOT] as const, [Math.max(...along), -RAMP_FOOT] as const];
  return Float32Array.from([-width / 2, width / 2].flatMap(z => side.flatMap(([x, y]) => [x, y, z])));
}
