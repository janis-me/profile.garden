/**
 * Points on the map that survive a new version of it. Every bake places the gardens anew, so the coordinates of a point
 * belong to one snapshot. The point also keeps its anchors, the gardens around it, and is looked for where they are on
 * the new map. Neighbours mostly stay neighbours, but single ones move away, leave or opt out, so it counts as found only
 * when at least half of its anchors agree. Measured between two builds of 2026-12, which differ in
 * their accounts and their method: 72 % of random points beside gardens are found again. In the middle they are 70 m
 * from where the next 20 neighbours place them, and 6 % are more than 500 m off, so a client should say when it shows a
 * point that has moved.
 */
import type { Did } from '@atcute/lexicons';
import type { GardenProfileMarker } from '@profile-garden/lexicons';
import type { P2 } from './world.ts';

export type MapPoint = GardenProfileMarker.Point & { $type: 'garden.profile.marker#point' };

/** Gardens a point is tied to, and how far away (m) they may be. */
const ANCHORS = 8;
const REACH = 400;
/** Anchors agree when they place the point within this distance (m) of each other. */
const AGREE = 200;
/** One garden alone may have moved; two that agree have not moved by chance. */
const FEWEST = 2;
/** Rounding to whole metres does not count as having moved. */
const SAME = 3;

/** A point on the map `map`, tied to the nearest of the given gardens. */
export function mapPoint(map: string, at: P2, gardens: readonly (P2 & { did: Did })[]): MapPoint {
  const x = Math.round(at.x);
  const z = Math.round(at.z);
  const anchors = gardens
    .map(({ did, ...g }) => ({ did, dx: Math.round(x - g.x), dz: Math.round(z - g.z) }))
    .filter(a => Math.hypot(a.dx, a.dz) <= REACH)
    .sort((a, b) => Math.hypot(a.dx, a.dz) - Math.hypot(b.dx, b.dz))
    .slice(0, ANCHORS);
  return { $type: 'garden.profile.marker#point', map, x, z, anchors };
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const i = sorted.length >> 1;
  const upper = sorted[i] ?? 0;
  return sorted.length % 2 === 1 ? upper : ((sorted[i - 1] ?? upper) + upper) / 2;
};

export interface FoundPoint extends P2 {
  /** The map is another one and the place is not where it was: this is about where it went. */
  moved: boolean;
}

/**
 * Where a point is on the map `map`, or null when it cannot be told. `locate` gives the middle of an account's garden on
 * that map, or null when it has none; it is asked only for points of other maps.
 */
export async function findPoint(
  point: MapPoint,
  map: string,
  locate: (did: Did) => Promise<P2 | null>,
): Promise<FoundPoint | null> {
  if (point.map === map) {
    return { x: point.x, z: point.z, moved: false };
  }
  const anchors = point.anchors ?? [];
  const guesses = (
    await Promise.all(
      anchors.map(async a => {
        const at = await locate(a.did);
        return at && { x: at.x + a.dx, z: at.z + a.dz };
      }),
    )
  ).filter(g => g !== null);
  let agreed: P2[] = [];
  for (const g of guesses) {
    const near = guesses.filter(o => Math.hypot(o.x - g.x, o.z - g.z) <= AGREE);
    if (near.length > agreed.length) {
      agreed = near;
    }
  }
  if (agreed.length < Math.max(FEWEST, anchors.length / 2)) {
    return null;
  }
  const x = median(agreed.map(g => g.x));
  const z = median(agreed.map(g => g.z));
  return { x, z, moved: Math.hypot(x - point.x, z - point.z) > SAME };
}
