// The data a render chunk reads: block rows and roads from its data chunk file (contract F), with lot kinds resolved.
import { blockCenterX, blockCenterZ, type Chunk, type P2, ROAD_FALLOFF, toWorld } from '@profile-garden/core';
import type { CustomPlots } from './custom.ts';
import { LOT, lotKind } from './lots.ts';
import { newMacroSample, sampleMacro } from './macro.ts';
import type { World } from './terrain.ts';

export interface BlockRow {
  /** Baked pad height in meters. */
  h: number;
  mask: number;
  lot: number;
}

/** What worldgen reads from a chunk file. */
export type ChunkTerrainData = Pick<Chunk, 'blocks' | 'roads'>;

export interface Ctx {
  readonly world: World;
  readonly blocks: ReadonlyMap<number, BlockRow>;
  /** 7 floats per segment in meters: x0 z0 h0 x1 z1 h1 halfWidth, in baked id order. */
  readonly roads: Float64Array;
  /** Natural height at the centre of blocks without a row, by block key. */
  readonly naturalCache: Map<number, number>;
  /** Plots the players customized (custom.ts); empty for the generated world. */
  readonly custom: CustomPlots;
}

/** Map key of a block; block coordinates stay within +-32768. */
export const blockKey = (bx: number, bz: number): number => (bx + 32768) * 65536 + (bz + 32768);

/** World-space rectangle [minX, minZ, maxX, maxZ]. */
export type Bounds = readonly [minX: number, minZ: number, maxX: number, maxZ: number];

const ROAD_STRIDE = 7;
const DM = 10;

const NO_CUSTOM: CustomPlots = new Map();

/** Context for a chunk. With bounds, only roads that can influence that rectangle are kept. */
export function createCtx(
  world: World,
  data: ChunkTerrainData | null,
  bounds?: Bounds,
  custom: CustomPlots = NO_CUSTOM,
): Ctx {
  const blocks = new Map<number, BlockRow>();
  const roads: number[] = [];
  if (data) {
    const centre: P2 = { x: 0, z: 0 };
    const ms = newMacroSample();
    for (const [bx, bz, hdm, mask] of data.blocks) {
      toWorld(world.seed, blockCenterX(bx), blockCenterZ(bz), centre);
      const dist = sampleMacro(world.macro, centre.x, centre.z, ms).dist;
      blocks.set(blockKey(bx, bz), { h: hdm / DM, mask, lot: lotKind(world.seed, bx, bz, mask, dist) });
    }
    const sorted = [...data.roads].sort((a, b) => a[0] - b[0]);
    for (const [, x0, z0, h0, x1, z1, h1, hw] of sorted) {
      const s = [x0 / DM, z0 / DM, h0 / DM, x1 / DM, z1 / DM, h1 / DM, hw / DM];
      if (!bounds || roadReaches(s, bounds)) {
        roads.push(...s);
      }
    }
  }
  return { world, blocks, roads: new Float64Array(roads), naturalCache: new Map(), custom };
}

function roadReaches(s: readonly number[], bounds: Bounds): boolean {
  const r = s[6] + ROAD_FALLOFF;
  if (Math.max(s[0], s[3]) < bounds[0] - r || Math.min(s[0], s[3]) > bounds[2] + r) {
    return false;
  }
  return !(Math.max(s[1], s[4]) < bounds[1] - r || Math.min(s[1], s[4]) > bounds[3] + r);
}

export const roadCount = (ctx: Ctx): number => ctx.roads.length / ROAD_STRIDE;

export const blockRow = (ctx: Ctx, bx: number, bz: number): BlockRow | undefined => ctx.blocks.get(blockKey(bx, bz));

export const lotAt = (ctx: Ctx, bx: number, bz: number): number => ctx.blocks.get(blockKey(bx, bz))?.lot ?? LOT.NONE;
