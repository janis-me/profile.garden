// The Rapier shape of each solid that a chunk has (packages/assets chunk.ts).
import { KERB_FOOT, RAMP_FOOT, RAMP_WIDTH, SOLID } from '@profile-garden/assets';
import type { useRapier } from '@react-three/rapier';

type Rapier = ReturnType<typeof useRapier>['rapier'];

/** The shape of one row of solids (packages/assets chunk.ts). */
export function solidShape(rapier: Rapier, [shape = 0, , , , a = 0, b = 0, c = 0]: Float32Array) {
  switch (shape) {
    case SOLID.BOX:
      return rapier.ColliderDesc.cuboid(a, b, c);
    case SOLID.BALL:
      return rapier.ColliderDesc.ball(a);
    case SOLID.KERB:
      return rapier.ColliderDesc.convexHull(kerbPoints(a, b, c));
    case SOLID.WEDGE:
      return rapier.ColliderDesc.convexHull(wedgePoints(a, b, c));
    default:
      return rapier.ColliderDesc.cylinder(b, a);
  }
}

/** The corners of a kerb around its middle, from the half extents of its top. */
export function kerbPoints(a: number, b: number, c: number): Float32Array {
  const corners = (x: number, y: number, z: number) => [x, y, z, x, y, -z, -x, y, z, -x, y, -z];
  return Float32Array.from([...corners(a, b, c), ...corners(a + KERB_FOOT, -b, c + KERB_FOOT)]);
}

/** The corners of a piece of a ramp around the middle of its foot, from its half length and its two heights. */
function wedgePoints(a: number, start: number, end: number): Float32Array {
  const across = [-RAMP_WIDTH / 2, RAMP_WIDTH / 2];
  return Float32Array.from(across.flatMap(z => [-a, start, z, a, end, z, -a, -RAMP_FOOT, z, a, -RAMP_FOOT, z]));
}
