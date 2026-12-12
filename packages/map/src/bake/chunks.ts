// Data chunk files (contract F): each holds the block rows whose lattice rectangle lies within CHUNK_RING of the
// chunk, the roads within reach, and the plots whose warped cell centre is inside it. So a chunk file is all that
// worldgen needs for the chunk, and chunk borders need no stitching.
import {
  AXIS_X,
  AXIS_Z,
  type BlockRow,
  blockStart,
  CHUNK_RING,
  type Chunk,
  type ChunkGrid,
  chunkKey,
  DATA_CHUNK,
  encodeBitmap,
  FORMAT_VERSION,
  PAD_X,
  PAD_Z,
  type Plot,
  ROAD_FALLOFF,
  ROAD_HALF_WIDTH,
} from '@profile-garden/core';
import type { Bounds } from './layout.ts';
import type { RoadSegment } from './roads.ts';

export interface ChunkSet {
  grid: ChunkGrid;
  /** By chunkKey. */
  chunks: Map<string, Chunk>;
}

/** Reach of a road segment's influence on heights, in decimeters. */
const ROAD_REACH_DM = (ROAD_HALF_WIDTH + ROAD_FALLOFF) * 10;

export function buildChunks(
  bounds: Bounds,
  rows: readonly BlockRow[],
  roads: readonly RoadSegment[],
  plots: readonly Plot[],
  plotWorld: Float64Array,
): ChunkSet {
  const width = (bounds.maxX - bounds.minX) / DATA_CHUNK;
  const height = (bounds.maxZ - bounds.minZ) / DATA_CHUNK;
  const originX = bounds.minX / DATA_CHUNK;
  const originZ = bounds.minZ / DATA_CHUNK;
  const inGrid = (cx: number, cz: number) =>
    cx >= originX && cz >= originZ && cx < originX + width && cz < originZ + height;

  const chunks = new Map<string, Chunk>();
  const chunk = (cx: number, cz: number): Chunk => {
    const key = chunkKey(cx, cz);
    let c = chunks.get(key);
    if (!c) {
      c = { v: FORMAT_VERSION, plots: [], blocks: [], roads: [] };
      chunks.set(key, c);
    }
    return c;
  };

  for (const row of rows) {
    const x0 = blockStart(AXIS_X, row[0]) - CHUNK_RING;
    const z0 = blockStart(AXIS_Z, row[1]) - CHUNK_RING;
    const x1 = blockStart(AXIS_X, row[0]) + PAD_X + CHUNK_RING;
    const z1 = blockStart(AXIS_Z, row[1]) + PAD_Z + CHUNK_RING;
    for (let cz = Math.floor(z0 / DATA_CHUNK); cz <= Math.floor(z1 / DATA_CHUNK); cz++) {
      for (let cx = Math.floor(x0 / DATA_CHUNK); cx <= Math.floor(x1 / DATA_CHUNK); cx++) {
        if (inGrid(cx, cz)) {
          chunk(cx, cz).blocks.push(row);
        }
      }
    }
  }
  for (const road of roads) {
    const cx0 = Math.floor((Math.min(road[1], road[4]) - ROAD_REACH_DM) / 10 / DATA_CHUNK);
    const cx1 = Math.floor((Math.max(road[1], road[4]) + ROAD_REACH_DM) / 10 / DATA_CHUNK);
    const cz0 = Math.floor((Math.min(road[2], road[5]) - ROAD_REACH_DM) / 10 / DATA_CHUNK);
    const cz1 = Math.floor((Math.max(road[2], road[5]) + ROAD_REACH_DM) / 10 / DATA_CHUNK);
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        if (inGrid(cx, cz)) {
          chunk(cx, cz).roads.push(road);
        }
      }
    }
  }
  plots.forEach((plot, i) => {
    chunk(Math.floor(plotWorld[i * 2] / DATA_CHUNK), Math.floor(plotWorld[i * 2 + 1] / DATA_CHUNK)).plots.push(plot);
  });

  const bitmap = new Uint8Array(Math.ceil((width * height) / 8));
  for (const key of chunks.keys()) {
    const [cx, cz] = key.split('_').map(Number) as [number, number];
    const bit = (cz - originZ) * width + (cx - originX);
    bitmap[bit >> 3] |= 1 << (bit & 7);
  }
  return { grid: { originX, originZ, width, height, present: encodeBitmap(bitmap) }, chunks };
}
