// Builds render chunks off the main thread: fetches data chunks, runs worldgen and the asset registry, and
// transfers the finished buffers.
import { buildChunk, type ChunkMesh, type Lod, type TemplateSet, transferables } from '@profile-garden/assets';
import { type ChunkGrid, DATA_CHUNK, type Landform, RENDER_CHUNK, readMacro } from '@profile-garden/core';
import { type CustomPlots, createWorld, type World } from '@profile-garden/worldgen';
import * as Comlink from 'comlink';
import { ChunkDirectory } from '../snapshot/snapshot.ts';

let world: World | null = null;
let templates: TemplateSet = [];
let directory: ChunkDirectory | null = null;
let custom: CustomPlots = new Map();

export interface BuildResult {
  mesh: ChunkMesh;
  ms: number;
}

const api = {
  init(
    snapshotUrl: string,
    grid: ChunkGrid,
    seed: number,
    macro: ArrayBuffer,
    landforms: readonly Landform[],
    assets: TemplateSet,
  ): void {
    templates = assets;
    directory = new ChunkDirectory(snapshotUrl, grid);
    world = createWorld(seed, readMacro(macro), landforms);
  },

  /** Plots the players customized; builds after this call use them. */
  setCustom(plots: CustomPlots): void {
    custom = plots;
  },

  async build(cx: number, cz: number, lod: Lod): Promise<BuildResult> {
    if (!(world && directory)) {
      throw new Error('chunk worker used before init');
    }
    const t0 = performance.now();
    const data = await directory.load(
      Math.floor((cx * RENDER_CHUNK) / DATA_CHUNK),
      Math.floor((cz * RENDER_CHUNK) / DATA_CHUNK),
    );
    const mesh = buildChunk(world, templates, data, cx, cz, lod, custom);
    return Comlink.transfer({ mesh, ms: performance.now() - t0 }, transferables(mesh));
  },
};

export type ChunkWorkerApi = typeof api;
Comlink.expose(api);
