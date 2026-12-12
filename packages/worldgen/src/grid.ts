// Layer output for rendering: heights, normals, texture weights and tint on a regular grid over a render chunk.
import type { Ctx } from './ctx.ts';
import { materials, tintOf } from './materials.ts';
import { newSample, sample } from './sample.ts';

export interface TerrainGrid {
  segs: number;
  step: number;
  /** (segs + 1)^2 vertices, row major (z rows, x columns). */
  heights: Float32Array;
  normals: Float32Array;
  /** grass, dirt, stone, path; bytes summing to 255. */
  weights: Uint8Array;
  /** rgb and an unused byte. */
  tint: Uint8Array;
}

/** Per-vertex sample fields kept for the material pass: paved, pad, surf, cover, ground (3), tint (3). */
const A = 10;

/**
 * Heights on a regular grid with a one-vertex halo; normals by central differences on the halo, so normals match on
 * shared borders between chunks with the same step.
 */
export function buildGrid(ctx: Ctx, x0: number, z0: number, size: number, segs: number): TerrainGrid {
  const step = size / segs;
  const n = segs + 1;
  const hn = segs + 3;
  const halo = new Float64Array(hn * hn);
  const attr = new Float64Array(n * n * A);
  const s = newSample();
  const t = [0, 0, 0];
  for (let j = 0; j < hn; j++) {
    const z = z0 + (j - 1) * step;
    for (let i = 0; i < hn; i++) {
      sample(ctx, x0 + (i - 1) * step, z, s);
      halo[j * hn + i] = s.h;
      if (i < 1 || j < 1 || i > n || j > n) {
        continue;
      }
      const a = ((j - 1) * n + (i - 1)) * A;
      attr[a] = s.paved;
      attr[a + 1] = s.pad;
      attr[a + 2] = s.surf;
      attr[a + 3] = s.cover;
      attr.set(s.blend.ground, a + 4);
      attr.set(tintOf(s, t), a + 7);
    }
  }
  const heights = new Float32Array(n * n);
  const normals = new Float32Array(n * n * 3);
  const weights = new Uint8Array(n * n * 4);
  const tint = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v = j * n + i;
      const c = (j + 1) * hn + i + 1;
      heights[v] = halo[c];
      const nx = (halo[c - 1] - halo[c + 1]) / (2 * step);
      const nz = (halo[c - hn] - halo[c + hn]) / (2 * step);
      const len = Math.sqrt(nx * nx + 1 + nz * nz);
      normals[v * 3] = nx / len;
      normals[v * 3 + 1] = 1 / len;
      normals[v * 3 + 2] = nz / len;
      const a = v * A;
      s.paved = attr[a];
      s.pad = attr[a + 1];
      s.surf = attr[a + 2];
      s.cover = attr[a + 3];
      s.h = halo[c];
      s.blend.ground[0] = attr[a + 4];
      s.blend.ground[1] = attr[a + 5];
      s.blend.ground[2] = attr[a + 6];
      materials(ctx, s, x0 + i * step, z0 + j * step, 1 / len, weights, v * 4);
      tint[v * 4] = Math.round(Math.min(1, attr[a + 7]) * 255);
      tint[v * 4 + 1] = Math.round(Math.min(1, attr[a + 8]) * 255);
      tint[v * 4 + 2] = Math.round(Math.min(1, attr[a + 9]) * 255);
      tint[v * 4 + 3] = 255;
    }
  }
  return { segs, step, heights, normals, weights, tint };
}
