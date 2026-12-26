// Terrain mesh layout shared by the worker (vertex data) and the main thread (index buffers). Vertices: (segs + 1)^2
// grid rows (z) of columns (x), then 4 * segs skirt vertices that walk the border counter-clockwise seen from above,
// pushed down. Skirts hide cracks between chunks of different LOD.
import { DATA_CHUNK, RENDER_CHUNK } from '@profile-garden/core';
import type { TerrainGrid } from '@profile-garden/worldgen';

/** Segments per side of a chunk mesh for each LOD: 1 m, 2 m, 4 m and 8 m. */
export const LODS = [72, 36, 18, 36] as const;
export type Lod = 0 | 1 | 2 | 3;
/** The far tile: one mesh for a whole data chunk, for what is so far away that single chunks would be too many. */
export const FAR_TILE: Lod = 3;
/** Render chunks along one side of a far tile. */
export const FAR_TILE_CHUNKS = DATA_CHUNK / RENDER_CHUNK;
/** Metres along one side of a mesh of a LOD. */
export const lodSize = (lod: Lod): number => (lod === FAR_TILE ? DATA_CHUNK : RENDER_CHUNK);

/** How far skirts reach down (m): at least this, and more where the grid is so coarse that cracks can be higher. */
const SKIRT_DEPTH = 3;

/**
 * The depth of pond water over a vertex (m) that the fourth tint byte can hold, from 0 to 255. The lowest value means dry
 * ground; the water does not even make it wet there.
 */
export const POND_DEPTH = { min: -0.4, max: 1.6 } as const;

function borderLoop(segs: number): number[] {
  const n = segs + 1;
  const loop: number[] = [];
  for (let i = 0; i < segs; i++) {
    loop.push(i); // z = 0, +x
  }
  for (let j = 0; j < segs; j++) {
    loop.push(j * n + segs); // x = max, +z
  }
  for (let i = segs; i > 0; i--) {
    loop.push(segs * n + i); // z = max, -x
  }
  for (let j = segs; j > 0; j--) {
    loop.push(j * n); // x = 0, -z
  }
  return loop;
}

export const vertexCount = (segs: number): number => (segs + 1) * (segs + 1) + 4 * segs;

/** Triangle indices of the grid and its skirt; shared by every chunk of one LOD. */
export function terrainIndex(segs: number): Uint16Array {
  const n = segs + 1;
  const loop = borderLoop(segs);
  const idx = new Uint16Array(segs * segs * 6 + loop.length * 6);
  let o = 0;
  for (let j = 0; j < segs; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * n + i;
      const b = a + n;
      idx.set([a, b, a + 1, a + 1, b, b + 1], o);
      o += 6;
    }
  }
  const base = n * n;
  for (let k = 0; k < loop.length; k++) {
    const k1 = (k + 1) % loop.length;
    idx.set([loop[k], loop[k1], base + k, loop[k1], base + k1, base + k], o);
    o += 6;
  }
  return idx;
}

export interface TerrainMesh {
  /** Chunk-local positions. */
  position: Float32Array;
  normal: Float32Array;
  /** Biome tint per vertex as normalized bytes, and the depth of pond water over it (POND_DEPTH). */
  tint: Uint8Array;
  /**
   * The ground control map: (segs + 1)^2 texels of 4 bytes over the grid (not the skirt), uploaded as a texture. The
   * shader reads it at the fragment's position, so the ground is not tied to how vertices interpolate.
   */
  control: Uint8Array;
  minY: number;
  maxY: number;
}

export function terrainMesh(g: TerrainGrid): TerrainMesh {
  const { segs, step } = g;
  const n = segs + 1;
  const count = vertexCount(segs);
  const skirt = Math.max(SKIRT_DEPTH, step);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const tint = new Uint8Array(count * 4);
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v = j * n + i;
      const y = g.heights[v];
      position[v * 3] = i * step;
      position[v * 3 + 1] = y;
      position[v * 3 + 2] = j * step;
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  normal.set(g.normals);
  tint.set(g.tint);
  for (let v = 0; v < n * n; v++) {
    tint[v * 4 + 3] = pondByte(g.pond[v] - g.heights[v]);
  }
  const loop = borderLoop(segs);
  for (let k = 0; k < loop.length; k++) {
    const src = loop[k];
    const dst = n * n + k;
    position[dst * 3] = position[src * 3];
    position[dst * 3 + 1] = position[src * 3 + 1] - skirt;
    position[dst * 3 + 2] = position[src * 3 + 2];
    normal.copyWithin(dst * 3, src * 3, src * 3 + 3);
    tint.copyWithin(dst * 4, src * 4, src * 4 + 4);
  }
  return { position, normal, tint, control: g.control, minY: minY - skirt, maxY };
}

const pondByte = (depth: number): number => {
  const share = (depth - POND_DEPTH.min) / (POND_DEPTH.max - POND_DEPTH.min);
  return Math.round(Math.min(1, Math.max(0, share)) * 255);
};

/** Height of the rendered surface (bilinear on the grid) at a chunk-local point. */
export function surfaceHeight(mesh: TerrainMesh, segs: number, size: number, x: number, z: number): number {
  const n = segs + 1;
  const step = size / segs;
  const gx = Math.min(Math.max(x / step, 0), segs - 1e-6);
  const gz = Math.min(Math.max(z / step, 0), segs - 1e-6);
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  const fx = gx - i;
  const fz = gz - j;
  const y = (a: number, b: number) => mesh.position[((j + b) * n + i + a) * 3 + 1];
  return (y(0, 0) * (1 - fx) + y(1, 0) * fx) * (1 - fz) + (y(0, 1) * (1 - fx) + y(1, 1) * fx) * fz;
}
