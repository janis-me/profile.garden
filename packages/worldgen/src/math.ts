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
