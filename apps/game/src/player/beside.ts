import type { Point } from '../avatar/ground.ts';
import { RADIUS } from './body.ts';

/** The body of somebody who walks into the player stops here: a little inside, so that contact holds (m). */
export const BESIDE = 2 * RADIUS - 0.06;
/** Two capsules on exactly the same axis have no way apart, and Rapier fails on them, so there is always a little (m). */
export const OFF_AXIS = 0.02;

/**
 * Where a character's body stands when the character is at `at` and the player at `player`: no nearer than `least`.
 * Whoever walks into the player would push with the force of a wall, and squeeze them through a real one, so the body
 * stays beside them instead.
 */
export function besidePlayer(at: Point, player: Point, least: number): Point {
  const dx = at.x - player.x;
  const dz = at.z - player.z;
  const d = Math.hypot(dx, dz);
  if (d >= least) {
    return at;
  }
  return d === 0 ? { x: at.x + least, z: at.z } : { x: player.x + (dx / d) * least, z: player.z + (dz / d) * least };
}
