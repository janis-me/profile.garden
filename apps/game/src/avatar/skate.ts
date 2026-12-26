// How a skater on the ring path passes somebody who stands on it.

/** Room between the middles of the skater and the other (m); benches stand just beyond it. */
const PASS = 1.2;
/** The skater leaves the ring this far before the other, and is back on it as far behind them (m). */
const LENGTH = 6;

/**
 * How far outside the ring the skater goes, for somebody `ahead` of it along the ring and `outside` of the ring (m,
 * negative: behind and inside). It passes on the side where there is more room already.
 */
export function swerve(ahead: number, outside: number): number {
  if (Math.abs(outside) >= PASS) {
    return 0;
  }
  const near = Math.max(0, 1 - Math.abs(ahead) / LENGTH);
  const ease = near * near * (3 - 2 * near);
  return (outside > 0 ? outside - PASS : outside + PASS) * Math.min(1, ease * 1.5);
}
