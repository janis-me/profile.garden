// Ground materials: what the terrain surface is made of. worldgen writes indices into this list to the control map of
// every render chunk; the game keeps one texture layer per entry, in the same order. Append only: the indices are data.

export const GROUND = ['grass', 'dirt', 'rock', 'cobble', 'soil', 'sand', 'gravel'] as const;

export type GroundName = (typeof GROUND)[number];

export const G = { GRASS: 0, DIRT: 1, ROCK: 2, COBBLE: 3, SOIL: 4, SAND: 5, GRAVEL: 6 } as const;

/** A weight per ground material, from a partial map by name. */
export function groundWeights(w: Partial<Record<GroundName, number>>): Float64Array {
  return Float64Array.from(GROUND, name => w[name] ?? 0);
}

/** Bytes per control map texel: base material, overlay material, overlay share (0-255), and flags (reserved, 255). */
export const CONTROL_STRIDE = 4;

/**
 * Encodes the two strongest weights of `w` as one control texel at out[o..o+3]. Ties go to the lower index, so the
 * result does not depend on float noise in the order of equal weights.
 */
export function encodeControl(w: Float64Array, out: Uint8Array, o: number): void {
  let a = 0;
  let b = -1;
  for (let i = 1; i < w.length; i++) {
    if (w[i] > w[a]) {
      b = a;
      a = i;
    } else if (b < 0 || w[i] > w[b]) {
      b = i;
    }
  }
  const wa = w[a];
  const wb = b < 0 ? 0 : w[b];
  const sum = wa + wb;
  out[o] = a;
  out[o + 1] = b < 0 || wb <= 0 ? a : b;
  out[o + 2] = sum > 0 ? Math.round((wb / sum) * 255) : 0;
  out[o + 3] = 255;
}
