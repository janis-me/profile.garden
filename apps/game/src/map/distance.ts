import type { P2 } from '@profile-garden/core';

/** How far a point is from the player, in words. */
export function distanceTo(player: P2, at: P2): string {
  const m = Math.hypot(at.x - player.x, at.z - player.z);
  if (m < 30) {
    return 'you are here';
  }
  return m < 950 ? `${Math.round(m / 10) * 10} m away` : `${(m / 1000).toFixed(1)} km away`;
}
