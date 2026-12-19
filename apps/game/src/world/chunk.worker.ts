// Builds render chunks off the main thread: fetches data chunk files, runs worldgen and the asset registry, and
// transfers the finished buffers.
import { buildChunk, type ChunkMesh, type Lod, type TemplateSet, transferables } from '@profile-garden/assets';
import { type Chunk, type ChunkGrid, DATA_CHUNK, type Landform, RENDER_CHUNK, readMacro } from '@profile-garden/core';
import { type CustomPlots, createWorld, type World } from '@profile-garden/worldgen';
import * as Comlink from 'comlink';
import { ChunkDirectory } from '../snapshot/snapshot.ts';

/** Data chunk files kept per worker; one file covers 4 x 4 render chunks. */
const CACHE_SIZE = 48;

let world: World | null = null;
let templates: TemplateSet = [];
let directory: ChunkDirectory | null = null;
let custom: CustomPlots = new Map();
const cache = new Map<string, Promise<Chunk | null>>();

function dataChunk(dcx: number, dcz: number): Promise<Chunk | null> {
  const key = `${dcx}_${dcz}`;
  let p = cache.get(key);
  if (p) {
    // refresh its place in the least-recently-used order
    cache.delete(key);
  } else {
    if (!directory) {
      throw new Error('chunk worker used before init');
    }
    p = directory.load(dcx, dcz);
    // a failed fetch is retried on the next request instead of being cached
    p.catch(() => cache.delete(key));
  }
  cache.set(key, p);
  if (cache.size > CACHE_SIZE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) {
      cache.delete(oldest);
    }
  }
  return p;
}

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
    if (!world) {
      throw new Error('chunk worker used before init');
    }
    const t0 = performance.now();
    const data = await dataChunk(
      Math.floor((cx * RENDER_CHUNK) / DATA_CHUNK),
      Math.floor((cz * RENDER_CHUNK) / DATA_CHUNK),
    );
    const mesh = buildChunk(world, templates, data, cx, cz, lod, custom);
    return Comlink.transfer({ mesh, ms: performance.now() - t0 }, transferables(mesh));
  },
};

export type ChunkWorkerApi = typeof api;
Comlink.expose(api);
