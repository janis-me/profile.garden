// Draws map tiles off the main thread (paint.ts).
import { type Chunk, type ChunkGrid, type Landform, readMacro } from '@profile-garden/core';
import { type CustomPlots, createWorld } from '@profile-garden/worldgen';
import * as Comlink from 'comlink';
import { ChunkDirectory } from '../snapshot/snapshot.ts';
import { LEVELS, type TileId } from './levels.ts';
import { type Atlas, paintTile, type Town } from './paint.ts';
import type { Bounds } from './view.ts';

let atlas: Atlas | null = null;
let directory: ChunkDirectory | null = null;
let custom: CustomPlots = new Map();

const api = {
  init(
    url: string,
    grid: ChunkGrid,
    seed: number,
    macro: ArrayBuffer,
    landforms: readonly Landform[],
    towns: readonly Town[],
    bounds: Bounds,
  ): void {
    directory = new ChunkDirectory(url, grid);
    atlas = { world: createWorld(seed, readMacro(macro), landforms), towns, bounds };
  },

  /** Plots the players customized; tiles drawn after this call show them. */
  setCustom(plots: CustomPlots): void {
    custom = plots;
  },

  async draw(tile: TileId): Promise<ImageBitmap> {
    const level = LEVELS[tile.level];
    if (!(atlas && directory && level)) {
      throw new Error('tile worker used before init');
    }
    const data: Chunk | null = level.detail ? await directory.load(tile.tx, tile.tz) : null;
    const picture = await createImageBitmap(new ImageData(paintTile(atlas, tile, data, custom), level.px, level.px));
    return Comlink.transfer(picture, [picture]);
  },
};

export type TileWorkerApi = typeof api;
Comlink.expose(api);
