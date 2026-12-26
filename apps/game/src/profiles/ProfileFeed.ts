// Asks the profile store for the owners of the plots around the player, nearest first, and not while moving fast (a
// teleport or the free camera would waste the request budget on plots the player only passes).
import type { PlotAnchor } from '@profile-garden/assets';
import type { Profile, ProfileStore } from './ProfileStore.ts';

/** Profiles are requested only for plots this close, and not while moving faster than `maxSpeed` (m/s). */
const FETCH_RADIUS = 64;
/** A plot this close without a profile makes the next request go out without waiting for a full batch. */
const URGENT_RADIUS = 24;

export class ProfileFeed {
  /** Accounts without a plot nearby whose profiles are wanted too, after those of the plots (avatar/Visitors.tsx). */
  public guests: readonly string[] = [];
  private readonly profiles: ProfileStore;
  private readonly maxSpeed: number;
  private last: { x: number; z: number; t: number } | null = null;

  public constructor(profiles: ProfileStore, maxSpeed = 12) {
    this.profiles = profiles;
    this.maxSpeed = maxSpeed;
  }

  /** The loaded profile of an account: undefined while unknown, null if it has none to show. */
  public profile(did: string): Profile | null | undefined {
    return this.profiles.get(did);
  }

  /** Asks for the profile again when the player is near its plot. */
  public forget(did: string): void {
    this.profiles.forget(did);
  }

  /** Asks for the profiles of the plots nearest to (x, z). */
  public update(anchors: readonly PlotAnchor[], x: number, z: number, now: number): void {
    const speed = this.last
      ? Math.hypot(x - this.last.x, z - this.last.z) / Math.max(0.001, (now - this.last.t) / 1000)
      : 0;
    this.last = { x, z, t: now };
    if (speed >= this.maxSpeed) {
      this.profiles.want([]);
      this.profiles.tick(now, false);
      return;
    }
    const near = anchors
      .map(a => ({ did: a.did, d2: (a.x - x) * (a.x - x) + (a.z - z) * (a.z - z) }))
      .filter(e => e.d2 < FETCH_RADIUS * FETCH_RADIUS)
      .sort((a, b) => a.d2 - b.d2);
    this.profiles.want([...near.map(e => e.did), ...this.guests]);
    const urgent = near.some(e => e.d2 < URGENT_RADIUS * URGENT_RADIUS && this.profiles.get(e.did) === undefined);
    this.profiles.tick(now, urgent);
  }
}
