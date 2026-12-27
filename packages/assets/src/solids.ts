// The physics shapes of the props of a chunk, from their placements.
import type { Ground, Placement, Solid } from './placement.ts';

/**
 * Floats of one shape: which one (SOLID), its centre x, y, z, then
 * - cylinder: radius, half height
 * - ball: radius
 * - box: half extents x, y, z and the rotation about +y (rad)
 * - kerb: the same as a box for its top, while its foot is KERB_FOOT wider on every side
 * - wedge: half length along its yaw, height at its start and at its end, yaw; it stands on y and is RAMP_WIDTH wide
 */
export const SOLID_STRIDE = 8;
export const SOLID = { CYLINDER: 0, BALL: 1, BOX: 2, KERB: 3, WEDGE: 4 } as const;
/** How far the foot of a kerb reaches out (m): a toe that touches the stone is already on its way up. */
export const KERB_FOOT = 0.5;

/** The physics shapes of instance k (world coordinates), one row of `solids` each. */
export function addSolids(out: number[], placement: Placement, inst: Float32Array, k: number, ground: Ground): void {
  for (const solid of placement.solid?.(inst[k + 7]) ?? []) {
    addSolid(out, solid, placement.rule, inst, k, ground);
  }
}

function addSolid(
  out: number[],
  solid: Solid,
  rule: Placement['rule'],
  inst: Float32Array,
  k: number,
  ground: Ground,
): void {
  const x = inst[k + 1];
  const z = inst[k + 3];
  const ax = inst[k + 4];
  const az = inst[k + 5];
  const scale = inst[k + 6];
  // Rapier turns local +x to (cos a, 0, -sin a) for a rotation a about +y
  const yaw = Math.atan2(-az, ax);
  if (rule.shape === 'edge') {
    if (solid.shape !== 'wall' && solid.shape !== 'kerb') {
      return;
    }
    const follow = rule.follow(inst[k + 7]);
    const ya = follow ? ground(x, z) : inst[k + 2];
    const yb = follow ? ground(x + ax, z + az) : inst[k + 2];
    const base = Math.min(ya, yb);
    const half = (scale + Math.abs(ya - yb)) / 2;
    const len = Math.hypot(ax, az);
    const shape = solid.shape === 'kerb' ? SOLID.KERB : SOLID.BOX;
    out.push(shape, x + ax / 2, base + half, z + az / 2, len / 2, half, solid.thickness / 2, yaw);
    return;
  }
  const y = rule.base === 'ground' ? ground(x, z) : inst[k + 2];
  switch (solid.shape) {
    case 'cylinder': {
      const half = (solid.height * scale) / 2;
      out.push(SOLID.CYLINDER, x, y + half, z, solid.radius * scale, half, 0, 0);
      break;
    }
    case 'ball':
      out.push(SOLID.BALL, x, y + solid.lift * scale, z, solid.radius * scale, 0, 0, 0);
      break;
    case 'box': {
      const [sx, sy, sz] = solid.size;
      out.push(SOLID.BOX, x, y + (sy * scale) / 2, z, (sx * scale) / 2, (sy * scale) / 2, (sz * scale) / 2, yaw);
      break;
    }
    case 'basin':
      addBasin(out, solid, x, y, z, scale);
      break;
    case 'ramp':
      for (const [i, [to, high]] of solid.profile.entries()) {
        const [from, low] = solid.profile[Math.max(0, i - 1)];
        if (to > from) {
          const middle = (from + to) / 2;
          out.push(
            SOLID.WEDGE,
            x + Math.cos(yaw) * middle,
            y,
            z - Math.sin(yaw) * middle,
            (to - from) / 2,
            low,
            high,
            yaw,
          );
        }
      }
      break;
    default:
  }
}

/** The sides of a basin; its asset has as many (`Turned`), with a corner on the z axis. */
const SIDES = 8;

/** A floor to stand on, and a box for each side of the wall around it. */
function addBasin(
  out: number[],
  solid: Extract<Solid, { shape: 'basin' }>,
  x: number,
  y: number,
  z: number,
  scale: number,
) {
  const floor = (solid.floor * scale) / 2;
  out.push(SOLID.CYLINDER, x, y + floor, z, solid.radius * scale, floor, 0, 0);
  const turn = Math.PI / SIDES;
  const outside = solid.radius * scale * Math.cos(turn);
  const inside = solid.inside * scale * Math.cos(turn);
  const half = (solid.height * scale) / 2;
  const middle = (outside + inside) / 2;
  for (let i = 0; i < SIDES; i++) {
    const a = (2 * i + 1) * turn;
    // the length of the outer edge; the boxes overlap at the corners
    const length = solid.radius * scale * Math.sin(turn);
    const at = [x + Math.sin(a) * middle, y + half, z + Math.cos(a) * middle] as const;
    out.push(SOLID.BOX, ...at, length, half, (outside - inside) / 2, a);
  }
}
