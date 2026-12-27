// Where a journey to any point of the map ends. The point can be in a pond, a barn or the sea, so the ground around it
// is looked at with worldgen on the main thread: a few milliseconds, while the map flies.
import { PLACEMENTS } from '@profile-garden/assets';
import {
  AXIS_X,
  AXIS_Z,
  DATA_CHUNK,
  locate,
  newLocated,
  type P2,
  RENDER_CHUNK,
  toLattice,
  WATER_LEVEL,
} from '@profile-garden/core';
import {
  blockRow,
  type Ctx,
  chunkFeatures,
  createCtx,
  FEATURE_KINDS,
  height,
  LOT,
  STRIDE,
  spawnOf,
} from '@profile-garden/worldgen';
import { obstacles as playgroundObstacles } from '../playground/layout.ts';
import { worldOf } from '../snapshot/groundHeight.ts';
import { ChunkDirectory, type Snapshot } from '../snapshot/snapshot.ts';

/** The ground is this far above the water where somebody can stand (m). */
const DRY = 0.3;
/** Room around the player (m). */
const ROOM = 0.8;
/** The largest props (barns) reach this far from their point (m). */
const PROP_REACH = 9;
/** Distances from the point at which a spot is looked for (m), and how many directions. */
const RINGS = [0, 2, 5, 9, 14, 20, 30, 45, 65, 95, 140, 200, 280, 400];
const DIRECTIONS = 12;

/** Something solid: everything within `radius` of the line from (x, z) to (x + ax, z + az). */
interface Obstacle extends P2 {
  ax: number;
  az: number;
  radius: number;
}

/** Row k of a list of features as obstacles: none for what one walks through or over. */
function obstacles(rows: Float32Array, k: number): Obstacle[] {
  const [kind = 0, x = 0, , z = 0, ax = 0, az = 0, scale = 1, variant = 0] = rows.subarray(k, k + STRIDE);
  const name = FEATURE_KINDS[kind]?.name;
  return ((name && PLACEMENTS[name].solid?.(variant)) || []).flatMap(solid => {
    switch (solid.shape) {
      case 'wall':
        return [{ x, z, ax, az, radius: solid.thickness / 2 }];
      case 'box':
        return [{ x, z, ax: 0, az: 0, radius: (Math.hypot(solid.size[0], solid.size[2]) / 2) * scale }];
      case 'cylinder':
      case 'ball':
      case 'basin':
        return [{ x, z, ax: 0, az: 0, radius: solid.radius * scale }];
      case 'ramp':
        return [{ x, z, ax: 0, az: 0, radius: Math.max(...solid.profile.map(([along]) => Math.abs(along))) }];
      default:
        return [];
    }
  });
}

function hits({ x, z, ax, az, radius }: Obstacle, p: P2): boolean {
  const length2 = ax * ax + az * az;
  const t = length2 > 0 ? Math.min(1, Math.max(0, ((p.x - x) * ax + (p.z - z) * az) / length2)) : 0;
  return Math.hypot(p.x - x - ax * t, p.z - z - az * t) < radius + ROOM;
}

const lattice: P2 = { x: 0, z: 0 };
const column = newLocated();
const row = newLocated();

/** Whether a point lies on a block of a town: gardens, squares and ponds. The streets between them are free. */
function onBlock(ctx: Ctx, p: P2): boolean {
  toLattice(ctx.world.seed, p.x, p.z, lattice);
  locate(AXIS_X, lattice.x, column);
  locate(AXIS_Z, lattice.z, row);
  return column.inPad && row.inPad && (blockRow(ctx, column.block, row.block)?.lot ?? LOT.NONE) !== LOT.NONE;
}

/** The nearest spot to (x, z) where one can stand: dry, on no block of a town and in no prop. Null far out at sea. */
export async function landingAt(snapshot: Snapshot, x: number, z: number): Promise<P2 | null> {
  const world = worldOf(snapshot);
  const directory = new ChunkDirectory(snapshot.url, snapshot.manifest.chunks);
  const green = spawnOf(snapshot.manifest.landforms);
  const playground: Obstacle[] = green
    ? playgroundObstacles(green).map(([, ox, , oz, a, , c]) => ({
        x: ox,
        z: oz,
        ax: 0,
        az: 0,
        radius: Math.hypot(a, c),
      }))
    : [];
  const contexts = new Map<string, Promise<Ctx>>();
  const props = new Map<string, Obstacle[]>();

  const contextAt = (px: number, pz: number): Promise<Ctx> => {
    const [cx, cz] = [Math.floor(px / DATA_CHUNK), Math.floor(pz / DATA_CHUNK)];
    const key = `${cx},${cz}`;
    const known = contexts.get(key) ?? directory.load(cx, cz).then(data => createCtx(world, data));
    contexts.set(key, known);
    return known;
  };
  /** What stands in the render chunk of a point. */
  const propsAt = async (px: number, pz: number): Promise<Obstacle[]> => {
    const [cx, cz] = [Math.floor(px / RENDER_CHUNK), Math.floor(pz / RENDER_CHUNK)];
    const key = `${cx},${cz}`;
    let known = props.get(key);
    if (!known) {
      const [x0, z0] = [cx * RENDER_CHUNK, cz * RENDER_CHUNK];
      const rows = chunkFeatures(await contextAt(x0, z0), x0, z0, RENDER_CHUNK, () => -1);
      known = Array.from({ length: rows.length / STRIDE }, (_, i) => obstacles(rows, i * STRIDE)).flat();
      props.set(key, known);
    }
    return known;
  };
  const isFree = async (p: P2): Promise<boolean> => {
    const ctx = await contextAt(p.x, p.z);
    if (height(ctx, p.x, p.z) < WATER_LEVEL + DRY || onBlock(ctx, p) || playground.some(o => hits(o, p))) {
      return false;
    }
    for (const dx of [-PROP_REACH, PROP_REACH]) {
      for (const dz of [-PROP_REACH, PROP_REACH]) {
        if ((await propsAt(p.x + dx, p.z + dz)).some(o => hits(o, p))) {
          return false;
        }
      }
    }
    return true;
  };

  for (const r of RINGS) {
    for (let i = 0; i < (r === 0 ? 1 : DIRECTIONS); i++) {
      const turn = (i / DIRECTIONS) * Math.PI * 2;
      const p = { x: x + Math.sin(turn) * r, z: z - Math.cos(turn) * r };
      if (await isFree(p)) {
        return p;
      }
    }
  }
  return null;
}
