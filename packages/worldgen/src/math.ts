// Small helpers inside the deterministic math subset.

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Smoothstep of t in [0, 1]. */
export const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Pick an index from a weight table with r in [0, 1); `fallback` guards against rounding at the end. */
export function pickWeighted(weights: readonly number[], total: number, r: number, fallback: number): number {
  let left = r * total;
  for (let i = 0; i < weights.length; i++) {
    left -= weights[i];
    if (left < 0) {
      return i;
    }
  }
  return fallback;
}

/** Twelve unit directions, 30 degrees apart (no trigonometry in worldgen). */
export const RING = [
  [1, 0],
  [0.866, 0.5],
  [0.5, 0.866],
  [0, 1],
  [-0.5, 0.866],
  [-0.866, 0.5],
  [-1, 0],
  [-0.866, -0.5],
  [-0.5, -0.866],
  [0, -1],
  [0.5, -0.866],
  [0.866, -0.5],
] as const;

/** Eight unit directions, 45 degrees apart. */
export const RING8 = [
  [1, 0],
  [Math.SQRT1_2, Math.SQRT1_2],
  [0, 1],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [-1, 0],
  [-Math.SQRT1_2, -Math.SQRT1_2],
  [0, -1],
  [Math.SQRT1_2, -Math.SQRT1_2],
] as const;
