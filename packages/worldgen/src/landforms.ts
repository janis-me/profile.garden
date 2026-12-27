// Layer "landforms": land that was planned for the world rather than for an account (manifest `landforms`).
// The spawn is the gathering place: a green around a paved plaza with a fountain, ringed by a worn path, with a skate
// park at its side and a paved road to the nearest town. The bake calms the terrain under it and finds the road's end;
// this layer paints the ground, scatter and fields keep it open, and features/spawn.ts places its props.
//
// Everything on the green has its place in a local frame that is turned with the road, so the road always leaves it at
// the same side: local +x is right and +z is towards the player who starts there and looks along -z.
import type { Landform, P2 } from '@profile-garden/core';
import { clamp01, smooth } from './math.ts';
import type { Noise } from './noise.ts';
import type { Sample } from './sample.ts';
import { SURF } from './surfaces.ts';

type SpawnLandform = Extract<Landform, { kind: 'spawn' }>;

export interface Spawn {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** The turn from the local frame to the world. */
  readonly cos: number;
  readonly sin: number;
  /** The road from the middle to the town: its length (m), 0 without one. */
  readonly road: number;
  /** Nothing of the spawn lies farther from the middle (m). */
  readonly reach: number;
}

/** Radius of the paved plaza, and of the worn ring path with its half width (m). */
export const PLAZA_RADIUS = 13;
export const RING_RADIUS = 34;
const RING_HALF = 1.1;
/** The green fades into the land around it over this distance (m). */
export const GREEN_FADE = 18;
/** The direction of the road in the local frame: from the start it leaves behind the fountain, to the left. */
export const ROAD_DIRECTION: Readonly<P2> = { x: -0.42578, z: -0.90483 };
/** Half the width of the road, and how far beside it nothing grows (m). */
export const ROAD_HALF = 2.2;
const ROAD_CLEAR = 6;
/** The paved ground of the skate park in the local frame: its middle and half its size (m). */
export const SKATE_GROUND = { x: -48, z: 0, halfX: 11, halfZ: 27 } as const;
/** An open spot in sight of the start, where the game puts its public screen: trees keep this far away from it (m). */
export const STAGE = { x: 10.2, z: -17.2, radius: 10 } as const;
/** The far corners of that ground and what lies around it (m). */
export const SKATE_REACH = 70;

export function spawnOf(landforms: readonly Landform[]): Spawn | null {
  const sp: SpawnLandform | undefined = landforms.find(l => l.kind === 'spawn');
  if (!sp) {
    return null;
  }
  const { x, z, radius } = sp;
  const dx = sp.road ? sp.road.x - x : 0;
  const dz = sp.road ? sp.road.z - z : 0;
  const road = Math.sqrt(dx * dx + dz * dz);
  const [ux, uz] = road > 0 ? [dx / road, dz / road] : [ROAD_DIRECTION.x, ROAD_DIRECTION.z];
  return {
    x,
    z,
    radius,
    cos: ux * ROAD_DIRECTION.x + uz * ROAD_DIRECTION.z,
    sin: uz * ROAD_DIRECTION.x - ux * ROAD_DIRECTION.z,
    road,
    reach: Math.max(radius + GREEN_FADE, SKATE_REACH, road + ROAD_CLEAR),
  };
}

type Turned = Pick<Spawn, 'x' | 'z' | 'cos' | 'sin'>;

/** A place in the local frame in world meters, and back. */
export const fromSpawn = (sp: Turned, p: P2): P2 => ({
  x: sp.x + p.x * sp.cos - p.z * sp.sin,
  z: sp.z + p.x * sp.sin + p.z * sp.cos,
});
export function toSpawn(sp: Turned, x: number, z: number, out: P2): P2 {
  const dx = x - sp.x;
  const dz = z - sp.z;
  out.x = dx * sp.cos + dz * sp.sin;
  out.z = dz * sp.cos - dx * sp.sin;
  return out;
}

/** Where a new player stands: just off the plaza, before the fountain. */
export const spawnStart = (sp: Spawn): P2 => fromSpawn(sp, { x: 0, z: PLAZA_RADIUS + 5 });

const at: P2 = { x: 0, z: 0 };

/** Distance to the road from the middle (m); far away without a road. */
function roadDistance(sp: Spawn, p: P2): number {
  if (sp.road === 0) {
    return 1e9;
  }
  const along = Math.min(sp.road, Math.max(0, p.x * ROAD_DIRECTION.x + p.z * ROAD_DIRECTION.z));
  const dx = p.x - ROAD_DIRECTION.x * along;
  const dz = p.z - ROAD_DIRECTION.z * along;
  return Math.sqrt(dx * dx + dz * dz);
}

/** Distance outside of the skate park's ground (m), 0 inside. */
function skateDistance(p: P2): number {
  const dx = Math.max(0, Math.abs(p.x - SKATE_GROUND.x) - SKATE_GROUND.halfX);
  const dz = Math.max(0, Math.abs(p.z - SKATE_GROUND.z) - SKATE_GROUND.halfZ);
  return Math.sqrt(dx * dx + dz * dz);
}

/** What the spawn is at a world point: the weights of the green, and of the land that is kept free of fields and plants. */
export interface SpawnSite {
  green: number;
  open: number;
}

export function spawnSite(sp: Spawn, x: number, z: number, out: SpawnSite): SpawnSite {
  out.green = 0;
  out.open = 0;
  const dx = x - sp.x;
  const dz = z - sp.z;
  const d2 = dx * dx + dz * dz;
  if (d2 >= sp.reach * sp.reach) {
    return out;
  }
  toSpawn(sp, x, z, at);
  out.green = 1 - smooth(clamp01((Math.sqrt(d2) - sp.radius) / GREEN_FADE));
  const road = 1 - smooth(clamp01((roadDistance(sp, at) - ROAD_HALF) / (ROAD_CLEAR - ROAD_HALF)));
  const skate = 1 - smooth(clamp01(skateDistance(at) / 5));
  out.open = Math.max(out.green, road, skate);
  return out;
}

/** Paints the green, the plaza, the ring path, the road and the skate park into `s`. */
export function spawnGround(sp: Spawn, noise: Noise, x: number, z: number, site: SpawnSite, s: Sample): void {
  if (site.open <= 0) {
    return;
  }
  const jitter = noise.edges(x, z);
  if (site.green > s.cover) {
    s.surf = SURF.MEADOW;
    s.cover = site.green;
  }
  toSpawn(sp, x, z, at);
  const d = Math.sqrt(at.x * at.x + at.z * at.z);
  const road = ROAD_HALF - roadDistance(sp, at) + jitter * 0.3;
  const plaza = PLAZA_RADIUS - d + jitter * 0.8;
  s.paved = Math.max(s.paved, smooth(clamp01(Math.max(plaza, road, 1 - skateDistance(at) * 2))));
  const ring = smooth(clamp01((RING_HALF - Math.abs(d - RING_RADIUS) + jitter * 0.5) / 0.6));
  if (ring > s.markCover) {
    s.mark = SURF.WORN;
    s.markCover = ring;
  }
}
