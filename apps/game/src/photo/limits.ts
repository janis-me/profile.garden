// How far the photo camera may go: what it looks at stays near the character, and neither end goes into the ground.

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** The lowest height the camera may have at a place (m). */
export type Floor = (x: number, z: number) => number;

/** How far the camera's target may be moved away from the character (m). */
export const PAN = 3;
/** From straight above: nothing steeper, or the camera has no up direction (rad). */
const STEEPEST = 0.1;

/** The target, back within reach of the character and above the ground. */
export function limitTarget(target: Point3, anchor: Point3, floor: Floor): Point3 {
  const d = Math.hypot(target.x - anchor.x, target.y - anchor.y, target.z - anchor.z);
  const share = Math.min(1, PAN / d);
  const x = anchor.x + (target.x - anchor.x) * share;
  const z = anchor.z + (target.z - anchor.z) * share;
  return { x, y: Math.max(floor(x, z), anchor.y + (target.y - anchor.y) * share), z };
}

/**
 * The angle from straight above at which a camera that would be below the floor just stays on it, or null if it is
 * above the floor anyway.
 */
export function liftedPolar(eye: Point3, target: Point3, floor: Floor): number | null {
  const lowest = floor(eye.x, eye.z);
  if (eye.y >= lowest) {
    return null;
  }
  const distance = Math.hypot(eye.x - target.x, eye.y - target.y, eye.z - target.z);
  return Math.max(STEEPEST, Math.acos(Math.min(1, (lowest - target.y) / distance)));
}
