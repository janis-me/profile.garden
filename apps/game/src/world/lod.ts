import type { Lod } from '@profile-garden/assets';
import type { Quality } from '../settings.ts';

/** The chunks up to this far from the focus chunk (in chunks, along either axis) get LOD 0, and up to there LOD 1. */
export type Rings = readonly [full: number, medium: number];

/** The wider rings cost about half as many triangles again; changes of detail then happen out of sight. */
export const RINGS: Readonly<Record<Quality, Rings>> = { high: [2, 5], low: [1, 3] };

/** LOD of a render chunk by its Chebyshev distance from the focus chunk, in chunks. */
export function lodFor(d: number, [full, medium]: Rings): Lod {
  if (d <= full) {
    return 0;
  }
  return d <= medium ? 1 : 2;
}
