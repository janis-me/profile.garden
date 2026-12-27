import { encodeElev, fnv1a, type Macro, RENDER_CHUNK } from '@profile-garden/core';
import { describe, expect, it } from 'vitest';
import { buildGrid, type ChunkTerrainData, chunkFeatures, createCtx, createWorld, STRIDE } from '../src/index.ts';

// The golden hash covers heights, normals, ground control texels, tint and features of a few chunks of a small synthetic
// world with a town and a start. It must be identical in every JS engine. A change means a change of the world rules:
// bump WORLDGEN_VERSION.
const GOLDEN = 'a9d2a8fd';

/** A 32 x 32 macro raster built from integers only, so the test does not depend on a bake. */
function goldenMacro(): Macro {
  const width = 32;
  const height = 32;
  const n = width * height;
  const baseDm = new Uint16Array(n);
  const dist = new Uint8Array(n);
  const hill = new Uint8Array(n);
  const mtn = new Uint8Array(n);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const k = j * width + i;
      const d2 = (i - 16) * (i - 16) + (j - 16) * (j - 16);
      baseDm[k] = encodeElev(30 + ((i * 7 + j * 13) % 40));
      dist[k] = d2 < 9 ? 0 : Math.min(255, (d2 - 9) * 6);
      hill[k] = 128 + (dist[k] >> 1);
      mtn[k] = d2 > 100 ? Math.min(255, (d2 - 100) * 2) : 0;
    }
  }
  return { width, height, cell: 64, originX: -1024, originZ: -1024, baseDm, dist, hill, mtn };
}

const data: ChunkTerrainData = {
  blocks: [
    [-1, -1, 412, 0xff],
    [0, -1, 420, 0x5a],
    [-1, 0, 405, 0x03],
    [0, 0, 417, 0xf7],
    [1, 0, 425, 0],
    [0, 1, 431, 0],
    [1, 1, 428, 0x81],
  ],
};

/** Render chunk x, z and grid segments. */
const CHUNKS: [number, number, number][] = [
  [0, 0, 72],
  [-1, -1, 36],
  [1, 0, 18],
  [2, 0, 72],
  [-3, -3, 36],
  [-9, 7, 18],
  [-9, 6, 36],
  [5, -6, 72],
  [3, 2, 36],
  [-4, 1, 72],
];

function goldenHash(): { hash: string; features: number } {
  const world = createWorld(20261209, goldenMacro(), [
    { kind: 'spawn', x: -310, z: 260, radius: 50, road: { x: -210, z: 215, town: 'L1-0' } },
  ]);
  let h = 0x811c9dc5;
  let features = 0;
  for (const [cx, cz, segs] of CHUNKS) {
    const ctx = createCtx(world, data);
    const g = buildGrid(ctx, cx * RENDER_CHUNK, cz * RENDER_CHUNK, RENDER_CHUNK, segs);
    h = fnv1a(new Uint8Array(g.heights.buffer), h);
    h = fnv1a(g.control, h);
    h = fnv1a(new Uint8Array(g.normals.buffer), h);
    h = fnv1a(g.tint, h);
    const f = chunkFeatures(ctx, cx * RENDER_CHUNK, cz * RENDER_CHUNK, RENDER_CHUNK, (x, z) => x * 31 + z);
    features += f.length / STRIDE;
    h = fnv1a(new Uint8Array(f.buffer), h);
  }
  return { hash: h.toString(16).padStart(8, '0'), features };
}

describe('worldgen golden hash', () => {
  it('matches the golden value', () => {
    const { hash, features } = goldenHash();
    expect(features).toBeGreaterThan(100);
    expect(hash).toBe(GOLDEN);
  });
});
