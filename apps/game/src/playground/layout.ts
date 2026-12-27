// What the game itself puts on the green around the start: trampolines, balls, the public screen and the signpost at
// the road. They stand between the plaza and the old trees (worldgen features/spawn.ts), and leave the way from the
// start to the fountain free. The map knows nothing of them, so they can change without a new bake. All places are in
// the local frame of the green (worldgen landforms.ts): the player starts at +z and looks along -z.
import { SOLID } from '@profile-garden/assets';
import { fromSpawn, PLAZA_RADIUS, ROAD_DIRECTION, ROAD_HALF, type Spawn, STAGE } from '@profile-garden/worldgen';
import type { Point } from '../avatar/ground.ts';

/** The place of the green in the world, and how it is turned. */
export type Green = Pick<Spawn, 'x' | 'z' | 'cos' | 'sin'>;

/** The turn around the vertical axis, as three.js counts it, of something that has `yaw` in the local frame (rad). */
export const worldYaw = (green: Green, yaw = 0): number => yaw - Math.atan2(green.sin, green.cos);

export interface Trampoline {
  at: Point;
  radius: number;
  /** Speed upwards it gives (m/s). */
  power: number;
}

/** A place at a distance from the middle, by its angle: 0 is +x, a quarter turn is +z. */
const polar = (r: number, turn: number): Point => ({
  x: Math.cos(turn * Math.PI * 2) * r,
  z: Math.sin(turn * Math.PI * 2) * r,
});

/** Posts go this far into the ground, so an uneven meadow leaves no gap below them (m). */
export const FOOT = 0.4;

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

/** The trampoline that somebody at a point of the world stands on, with the feet `above` its mat (m). */
export const matUnder = (green: Green, p: Point, above: (at: Point) => number): Trampoline | undefined =>
  TRAMPOLINES.find(t => {
    const at = fromSpawn(green, t.at);
    return Math.hypot(p.x - at.x, p.z - at.z) < t.radius && above(at) < CONTACT;
  });

export const BALLS: readonly Point[] = [
  { x: -4.5, z: 15.5 },
  { x: 5.5, z: 16.5 },
  { x: 7, z: 19 },
];

/** The public screen; its frame has the front at +x and y = 0 on the ground (screens/screenCase.ts). */
export const PUBLIC_SCREEN = {
  at: { x: STAGE.x, z: STAGE.z },
  /** Looks at the middle of the green. */
  yaw: Math.atan2(STAGE.z, -STAGE.x),
  width: 7.3,
  depth: 2.2,
} as const;

/** Metres of the road from the middle of the green to the signpost beside it. */
const SIGN_ALONG = PLAZA_RADIUS + 3;
const SIGN_BESIDE = ROAD_HALF + 0.8;

/** Where the road to the town begins. Its boards look at the player at the start, along +z. */
export const SIGNPOST: Point = {
  x: ROAD_DIRECTION.x * SIGN_ALONG - ROAD_DIRECTION.z * SIGN_BESIDE,
  z: ROAD_DIRECTION.z * SIGN_ALONG + ROAD_DIRECTION.x * SIGN_BESIDE,
};
const POST = 0.2;

/** Grass ends this far around a trampoline, as a share of its radius. */
const CLEARED = 1.1;

/** Room that strolling characters leave, in the rows that `Ground` reads (SOLID_STRIDE numbers each). */
export function obstacles(green: Green): number[][] {
  const round = (p: Point, radius: number) => {
    const { x, z } = fromSpawn(green, p);
    return [SOLID.BALL, x, 0, z, radius, 0, 0, 0];
  };
  const { at, yaw, width, depth } = PUBLIC_SCREEN;
  const screen = fromSpawn(green, at);
  return [
    ...TRAMPOLINES.map(t => round(t.at, t.radius + RIM)),
    round(SIGNPOST, POST),
    [SOLID.BOX, screen.x, 0, screen.z, depth / 2, 0, width / 2, worldYaw(green, yaw)],
  ];
}

/** Where no grass grows, or it would stand in the trampolines. */
export const clearings = (green: Green): { x: number; z: number; radius: number }[] =>
  TRAMPOLINES.map(({ at, radius }) => ({ ...fromSpawn(green, at), radius: radius * CLEARED }));
