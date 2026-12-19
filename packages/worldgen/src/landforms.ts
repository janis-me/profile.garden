// Layer "landforms": land that placement planned for the world rather than for an account (manifest `landforms`).
// The spawn is the gathering place: a green around a paved plaza with a fountain, ringed by a worn path. The bake
// calms the terrain under it and leads the country roads to its centre; this layer paints the ground, scatter keeps
// the green open, and features/spawn.ts places its props.
import type { Landform, P2 } from '@profile-garden/core';
import { clamp01, smooth } from './math.ts';
import type { Noise } from './noise.ts';
import type { Sample } from './sample.ts';
import { SURF } from './surfaces.ts';

export type SpawnLandform = Extract<Landform, { kind: 'spawn' }>;

/** Radius of the paved plaza, and of the worn ring path with its half width (m). */
export const PLAZA_RADIUS = 13;
export const RING_RADIUS = 46;
const RING_HALF = 1.1;
/** The green fades into the land around it over this distance (m). */
export const GREEN_FADE = 40;

export const spawnOf = (landforms: readonly Landform[]): SpawnLandform | null =>
  landforms.find(l => l.kind === 'spawn') ?? null;

/** Where a new player stands: just off the plaza, looking at the fountain. */
export const spawnStart = (sp: SpawnLandform): P2 => ({ x: sp.x, z: sp.z + PLAZA_RADIUS + 5 });

/** Distance (m) from the spawn centre, or -1 beyond the green and its fade. */
export function spawnDistance(sp: SpawnLandform, x: number, z: number): number {
  const dx = x - sp.x;
  const dz = z - sp.z;
  const reach = sp.radius + GREEN_FADE;
  const d2 = dx * dx + dz * dz;
  return d2 < reach * reach ? Math.sqrt(d2) : -1;
}

/** Weight of the green at distance d: 1 inside, fading to 0 at its edge. */
export const greenWeight = (sp: SpawnLandform, d: number): number =>
  d < 0 ? 0 : 1 - smooth(clamp01((d - sp.radius) / GREEN_FADE));

/** Paints the green, the plaza and the ring path into `s` at distance d; returns the green's weight. */
export function spawnGround(sp: SpawnLandform, noise: Noise, x: number, z: number, d: number, s: Sample): number {
  const w = greenWeight(sp, d);
  if (w <= 0) {
    return 0;
  }
  const jitter = noise.edges(x, z);
  if (w > s.cover) {
    s.surf = SURF.MEADOW;
    s.cover = w;
  }
  s.paved = Math.max(s.paved, smooth(clamp01(PLAZA_RADIUS - d + jitter * 0.8)));
  const ring = smooth(clamp01((RING_HALF - Math.abs(d - RING_RADIUS) + jitter * 0.5) / 0.6));
  if (ring > s.markCover) {
    s.mark = SURF.WORN;
    s.markCover = ring;
  }
  return w;
}
