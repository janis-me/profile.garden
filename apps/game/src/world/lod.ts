import type { Lod } from '@profile-garden/assets';

/** LOD of a render chunk by its Chebyshev distance from the focus chunk, in chunks. */
export function lodFor(d: number): Lod {
  if (d <= 1) {
    return 0;
  }
  return d <= 3 ? 1 : 2;
}
