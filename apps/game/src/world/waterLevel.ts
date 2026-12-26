// How high the water stands at a point, for feet and wheels in it.
import { RENDER_CHUNK, WATER_LEVEL } from '@profile-garden/core';
import type { Point } from '../avatar/ground.ts';

export interface WaterSource {
  /** Chunk-local triangles of the ponds and basins that belong to a chunk, or null. */
  water(cx: number, cz: number): Float32Array | null;
}

/** Ponds belong to the chunk of their middle and reach this far into others (m). */
const REACH = 24;

/** Which side of the line from a to b the point is on. */
const side = (t: Float32Array, a: number, b: number, x: number, z: number): number =>
  (t[b] - t[a]) * (z - t[a + 2]) - (t[b + 2] - t[a + 2]) * (x - t[a]);

/** The highest of the level triangles over or under a point, -Infinity if there is none. */
export function levelIn(triangles: Float32Array, x: number, z: number): number {
  let level = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < triangles.length; i += 9) {
    const [a, b, c] = [
      side(triangles, i, i + 3, x, z),
      side(triangles, i + 3, i + 6, x, z),
      side(triangles, i + 6, i, x, z),
    ];
    if ((a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0)) {
      level = Math.max(level, triangles[i + 1] ?? level);
    }
  }
  return level;
}

/** The water at a point: a pond or a basin, or else the sea, which lies below most of the land. */
export function waterLevel(source: WaterSource, { x, z }: Point): number {
  let level = WATER_LEVEL;
  const chunk = (v: number) => Math.floor(v / RENDER_CHUNK);
  for (let cz = chunk(z - REACH); cz <= chunk(z + REACH); cz++) {
    for (let cx = chunk(x - REACH); cx <= chunk(x + REACH); cx++) {
      const triangles = source.water(cx, cz);
      if (triangles) {
        level = Math.max(level, levelIn(triangles, x - cx * RENDER_CHUNK, z - cz * RENDER_CHUNK));
      }
    }
  }
  return level;
}
