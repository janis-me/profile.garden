// Rivers: where the towns leave room, water runs from the middle of the land to the sea. Placement moves regions apart
// (python/garden_map/territories.py), so rivers follow the borders between communities without knowing them.
import type { Noise, SpawnLandform } from '@profile-garden/worldgen';
import type { Grid } from './raster.ts';

/** A river keeps this far from every plot (m), measured from the middle of its bed. */
const CLEAR = 100;
/** Bank between the water and the plots beside it (m). */
const BANK = 45;
/** Half the width of a river at its spring and at its widest (m), and the length of all its arms that makes it so wide. */
const SPRING = 30;
const WIDEST = 110;
const FULL_FLOW = 90_000;
/** A new river starts at least this far from the others (m) and is at least this long until it meets one or the sea. */
const APART = 2200;
const SHORTEST = 1500;
/** Free ground between the spawn green and a river (m). */
const SPAWN_BANK = 130;
/** The course is smoothed over this many cells to each side. */
const SMOOTH = 3;
/** Rivers shape the land up to this far from their banks (m). */
export const VALLEY = 300;

interface Point {
  x: number;
  z: number;
  /** Half the width of the water. */
  half: number;
}

/**
 * Distance of every cell to the nearest river bank in meters: negative in the water, Infinity far from all rivers.
 * `toPlots` is the distance to the nearest plot and `sea` marks the cells of the sea.
 */
export function riverBanks(
  grid: Grid,
  toPlots: Float64Array,
  sea: Uint8Array,
  noise: Noise,
  spawn: SpawnLandform | null,
): Float64Array {
  const banks = new Float64Array(grid.width * grid.height).fill(Number.POSITIVE_INFINITY);
  for (const course of courses(grid, toPlots, sea, noise, spawn)) {
    for (let i = 1; i < course.length; i++) {
      drawSegment(grid, banks, course[i - 1], course[i]);
    }
  }
  return banks;
}

function courses(
  grid: Grid,
  toPlots: Float64Array,
  sea: Uint8Array,
  noise: Noise,
  spawn: SpawnLandform | null,
): Point[][] {
  const { width: w, cell } = grid;
  const x = (k: number) => grid.originX + ((k % w) + 0.5) * cell;
  const z = (k: number) => grid.originZ + (Math.floor(k / w) + 0.5) * cell;
  const open = (k: number) =>
    toPlots[k] >= CLEAR && !(spawn && (x(k) - spawn.x) ** 2 + (z(k) - spawn.z) ** 2 < (spawn.radius + SPAWN_BANK) ** 2);
  // easier in the middle of a gap, and where the noise says so, which bends the course in open country
  const effort = (k: number) => 1 + 150 / toPlots[k] + 1.5 * Math.max(0, noise.forest(x(k), z(k)));
  const { down, length, order } = drain(grid, sea, open, effort);

  const river = new Uint8Array(sea.length);
  const reach = new Float64Array(sea.length).fill(Number.POSITIVE_INFINITY);
  const springs: number[] = [];
  // the farthest places from the sea first: the main rivers, then their arms
  for (let i = order.length - 1; i >= 0; i--) {
    const spring = order[i];
    if (reach[spring] < APART) {
      continue;
    }
    let end = spring;
    while (!(river[end] || sea[end])) {
      end = down[end];
    }
    if (length[spring] - length[end] < SHORTEST) {
      continue;
    }
    springs.push(spring);
    for (let k = spring; k !== end; k = down[k]) {
      river[k] = 1;
      near(grid, k, APART, (n, d) => {
        reach[n] = Math.min(reach[n], d);
      });
    }
  }

  const flow = new Float64Array(sea.length);
  for (let i = order.length - 1; i >= 0; i--) {
    const k = order[i];
    if (river[k]) {
      flow[k] += length[k] - length[down[k]];
      flow[down[k]] += flow[k];
    }
  }
  const drawn = new Uint8Array(sea.length);
  return springs.map(spring => {
    const cells = [spring];
    for (let k = spring; !(sea[k] || drawn[k]); k = down[k]) {
      drawn[k] = 1;
      cells.push(down[k]);
    }
    return smoothed(cells.map(k => ({ x: x(k), z: z(k) }))).map((p, i) => {
      const k = cells[i];
      const wide = SPRING + (WIDEST - SPRING) * Math.sqrt(Math.min(1, flow[k] / FULL_FLOW));
      return { ...p, half: Math.max(SPRING, Math.min(wide, toPlots[k] - BANK)) };
    });
  });
}

/** Averages a course over its neighbours; both ends stay where they are. */
function smoothed(points: { x: number; z: number }[]): { x: number; z: number }[] {
  return points.map((_, i) => {
    const r = Math.min(SMOOTH, i, points.length - 1 - i);
    const part = points.slice(i - r, i + r + 1);
    return {
      x: part.reduce((s, p) => s + p.x, 0) / part.length,
      z: part.reduce((s, p) => s + p.z, 0) / part.length,
    };
  });
}

interface Drainage {
  /** The next cell on the way to the sea. */
  down: Int32Array;
  /** Meters along that way. */
  length: Float64Array;
  /** Open cells that drain into the sea, by their effort to reach it. */
  order: number[];
}

/** The easiest way to the sea from every open cell (Dijkstra's algorithm, started at the coast). */
function drain(grid: Grid, sea: Uint8Array, open: (k: number) => boolean, effort: (k: number) => number): Drainage {
  const { width: w, height: h, cell } = grid;
  const n = w * h;
  const down = new Int32Array(n).fill(-1);
  const length = new Float64Array(n);
  const cost = new Float64Array(n).fill(Number.POSITIVE_INFINITY);
  const order: number[] = [];
  const heap = new Heap();
  for (let k = 0; k < n; k++) {
    if (sea[k]) {
      cost[k] = 0;
      heap.push(0, k);
    }
  }
  const done = new Uint8Array(n);
  for (let k = heap.pop(); k !== undefined; k = heap.pop()) {
    if (done[k]) {
      continue;
    }
    done[k] = 1;
    if (!sea[k]) {
      order.push(k);
    }
    const i = k % w;
    const j = (k - i) / w;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const m = k + dj * w + di;
        if (i + di < 0 || i + di >= w || j + dj < 0 || j + dj >= h || done[m] || !open(m)) {
          continue;
        }
        const step = cell * Math.sqrt(di * di + dj * dj);
        const c = cost[k] + step * effort(m);
        if (c < cost[m]) {
          cost[m] = c;
          down[m] = k;
          length[m] = length[k] + step;
          heap.push(c, m);
        }
      }
    }
  }
  return { down, length, order };
}

/** Calls `visit` for every cell within `radius` meters of cell k. */
function near(grid: Grid, k: number, radius: number, visit: (k: number, distance: number) => void): void {
  const { width: w, height: h, cell } = grid;
  const r = Math.ceil(radius / cell);
  const i = k % w;
  const j = (k - i) / w;
  for (let nj = Math.max(0, j - r); nj <= Math.min(h - 1, j + r); nj++) {
    for (let ni = Math.max(0, i - r); ni <= Math.min(w - 1, i + r); ni++) {
      const d = cell * Math.sqrt((ni - i) ** 2 + (nj - j) ** 2);
      if (d <= radius) {
        visit(nj * w + ni, d);
      }
    }
  }
}

/** Lowers `banks` to the distance from the water between two points of a course. */
function drawSegment(grid: Grid, banks: Float64Array, a: Point, b: Point): void {
  const { width: w, height: h, cell } = grid;
  const pad = Math.max(a.half, b.half) + VALLEY;
  const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - pad - grid.originX) / cell));
  const i1 = Math.min(w - 1, Math.floor((Math.max(a.x, b.x) + pad - grid.originX) / cell));
  const j0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - pad - grid.originZ) / cell));
  const j1 = Math.min(h - 1, Math.floor((Math.max(a.z, b.z) + pad - grid.originZ) / cell));
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz || 1;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const px = grid.originX + (i + 0.5) * cell - a.x;
      const pz = grid.originZ + (j + 0.5) * cell - a.z;
      const t = Math.min(1, Math.max(0, (px * dx + pz * dz) / len2));
      const d = Math.sqrt((px - t * dx) ** 2 + (pz - t * dz) ** 2) - (a.half + (b.half - a.half) * t);
      const k = j * w + i;
      banks[k] = Math.min(banks[k], d);
    }
  }
}

/** A binary heap of cells, the lowest key first. */
class Heap {
  private readonly keys: number[] = [];
  private readonly cells: number[] = [];

  public push(key: number, cell: number): void {
    const { keys, cells } = this;
    let i = keys.length;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (keys[up] <= key) {
        break;
      }
      keys[i] = keys[up];
      cells[i] = cells[up];
      i = up;
    }
    keys[i] = key;
    cells[i] = cell;
  }

  public pop(): number | undefined {
    const { keys, cells } = this;
    const top = cells[0];
    const key = keys.pop();
    const cell = cells.pop();
    if (key === undefined || cell === undefined || keys.length === 0) {
      return top;
    }
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= keys.length) {
        break;
      }
      if (c + 1 < keys.length && keys[c + 1] < keys[c]) {
        c++;
      }
      if (keys[c] >= key) {
        break;
      }
      keys[i] = keys[c];
      cells[i] = cells[c];
      i = c;
    }
    keys[i] = key;
    cells[i] = cell;
    return top;
  }
}
