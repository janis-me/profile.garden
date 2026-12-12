// Country roads between the major cities: a Euclidean minimum spanning tree of the city centres, each edge a gently
// wobbling line. Heights are added later from the natural terrain.
import { ROAD_HALF_WIDTH, WATER_LEVEL } from '@profile-garden/core';
import type { World } from '@profile-garden/worldgen';
import { natural } from '@profile-garden/worldgen';

export type Point = readonly [x: number, z: number];
/** A road segment as baked (contract F, decimeters): id, x0, z0, h0, x1, z1, h1, half width. */
export type RoadSegment = [number, number, number, number, number, number, number, number];

/** Vertex spacing along a road line (m). */
const VERTEX_SPACING = 24;
/** Largest sideways wobble in the middle of a road (m). */
const WOBBLE = 220;
const HEIGHT_SMOOTHING_PASSES = 6;

/** Minimum spanning tree of points by Prim's algorithm on the complete graph; O(n^2), fine for a few hundred cities. */
export function spanningTree(points: readonly Point[]): [number, number][] {
  const n = points.length;
  const best = new Float64Array(n).fill(Number.POSITIVE_INFINITY);
  const from = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const edges: [number, number][] = [];
  best[0] = 0;
  for (let step = 0; step < n; step++) {
    let u = -1;
    for (let i = 0; i < n; i++) {
      if (!done[i] && (u < 0 || best[i] < best[u])) {
        u = i;
      }
    }
    done[u] = 1;
    if (from[u] >= 0) {
      edges.push([from[u], u]);
    }
    const [ux, uz] = points[u];
    for (let v = 0; v < n; v++) {
      if (done[v]) {
        continue;
      }
      const [vx, vz] = points[v];
      const d = (vx - ux) * (vx - ux) + (vz - uz) * (vz - uz);
      if (d < best[v]) {
        best[v] = d;
        from[v] = u;
      }
    }
  }
  return edges;
}

/** A line from a to b with a perpendicular wobble from a noise field, zero at both ends. */
export function roadLine(a: Point, b: Point, wobble: (x: number, z: number) => number): Point[] {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.sqrt(dx * dx + dz * dz);
  const steps = Math.max(1, Math.ceil(len / VERTEX_SPACING));
  const line: Point[] = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const x = a[0] + dx * t;
    const z = a[1] + dz * t;
    const off = WOBBLE * wobble(x * 2.5, z * 2.5) * 4 * t * (1 - t);
    line.push([x - (dz / len) * off, z + (dx / len) * off]);
  }
  return line;
}

const dm = (v: number): number => Math.round(v * 10);

/** Segments of all lines with heights from the natural terrain, smoothed along each line and kept above water. */
export function roadSegments(world: World, lines: readonly Point[][]): RoadSegment[] {
  const out: RoadSegment[] = [];
  for (const line of lines) {
    const hs = line.map(([x, z]) => Math.max(WATER_LEVEL + 1, natural(world, x, z)));
    for (let pass = 0; pass < HEIGHT_SMOOTHING_PASSES; pass++) {
      for (let i = 1; i < hs.length - 1; i++) {
        hs[i] = (hs[i - 1] + 2 * hs[i] + hs[i + 1]) / 4;
      }
    }
    for (let i = 0; i + 1 < line.length; i++) {
      const [x0, z0] = line[i];
      const [x1, z1] = line[i + 1];
      out.push([out.length, dm(x0), dm(z0), dm(hs[i]), dm(x1), dm(z1), dm(hs[i + 1]), dm(ROAD_HALF_WIDTH)]);
    }
  }
  return out;
}
