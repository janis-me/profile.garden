// The data a render chunk reads: block rows from its data chunk file (contract F), with lot kinds resolved.
import { blockCenterX, blockCenterZ, type Chunk, type P2, toWorld } from '@profile-garden/core';
import type { CustomPlots } from './custom.ts';
import { GREEN_FADE, SKATE_REACH } from './landforms.ts';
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
export type ChunkTerrainData = Pick<Chunk, 'blocks'>;

export interface Ctx {
  readonly world: World;
  readonly blocks: ReadonlyMap<number, BlockRow>;
  /** Natural height at the centre of blocks without a row, by block key. */
  readonly naturalCache: Map<number, number>;
  /** Plots the players customized (custom.ts); empty for the generated world. */
  readonly custom: CustomPlots;
}

/** Map key of a block; block coordinates stay within +-32768. */
export const blockKey = (bx: number, bz: number): number => (bx + 32768) * 65536 + (bz + 32768);

const DM = 10;

const NO_CUSTOM: CustomPlots = new Map();

/** From the middle of a block to its corners (m). */
const HALF_BLOCK = 36;

/** Whether a block reaches into the green at the start, where an empty one has no use of its own. */
function nearSpawn({ spawn }: World, { x, z }: P2): boolean {
  if (!spawn) {
    return false;
  }
  const reach = Math.max(spawn.radius + GREEN_FADE, SKATE_REACH) + HALF_BLOCK;
  const dx = x - spawn.x;
  const dz = z - spawn.z;
  return dx * dx + dz * dz < reach * reach;
}

export function createCtx(world: World, data: ChunkTerrainData | null, custom: CustomPlots = NO_CUSTOM): Ctx {
  const blocks = new Map<number, BlockRow>();
  if (data) {
    const centre: P2 = { x: 0, z: 0 };
    const ms = newMacroSample();
    for (const [bx, bz, hdm, mask] of data.blocks) {
      toWorld(world.seed, blockCenterX(bx), blockCenterZ(bz), centre);
      const dist = sampleMacro(world.macro, centre.x, centre.z, ms).dist;
      const lot = mask === 0 && nearSpawn(world, centre) ? LOT.NONE : lotKind(world.seed, bx, bz, mask, dist);
      blocks.set(blockKey(bx, bz), { h: hdm / DM, mask, lot });
    }
  }
  return { world, blocks, naturalCache: new Map(), custom };
}

export const blockRow = (ctx: Ctx, bx: number, bz: number): BlockRow | undefined => ctx.blocks.get(blockKey(bx, bz));

export const lotAt = (ctx: Ctx, bx: number, bz: number): number => ctx.blocks.get(blockKey(bx, bz))?.lot ?? LOT.NONE;
