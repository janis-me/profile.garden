// Where a character can stand in a plot: its free ground, from the physics shapes and the terrain of the loaded chunks.
import { SOLID, SOLID_STRIDE } from '@profile-garden/assets';
import { cellToWorld, PLOT_UNITS, plotToWorld, RENDER_CHUNK } from '@profile-garden/core';

/** The chunk queries it needs from the ChunkManager. */
export interface GroundSource {
  heightfield(cx: number, cz: number): Float32Array | null;
  solids(cx: number, cz: number): Float32Array | null;
}

export interface Point {
  x: number;
  z: number;
}

/** Room a character keeps to every solid thing (m). */
const CLEAR = 0.55;
/** Solids farther than this from the middle of a plot do not reach into it (m). */
const REACH = 14;
/** The part of the plot characters use, as a share of its side: not between the fence and the first bed. */
const EDGE = 0.1;
const STEP = 0.3;

const chunkOf = (v: number): number => Math.floor(v / RENDER_CHUNK);

export class PlotGround {
  private readonly source: GroundSource;
  private readonly seed: number;
  private readonly cell: { cx: number; cz: number };
  private readonly solids: number[][] = [];

  public constructor(source: GroundSource, seed: number, cell: { cx: number; cz: number }) {
    this.source = source;
    this.seed = seed;
    this.cell = cell;
    const c = cellToWorld(seed, cell.cx, cell.cz, { x: 0, z: 0 });
    for (let cz = chunkOf(c.z - REACH); cz <= chunkOf(c.z + REACH); cz++) {
      for (let cx = chunkOf(c.x - REACH); cx <= chunkOf(c.x + REACH); cx++) {
        const s = source.solids(cx, cz) ?? new Float32Array(0);
        for (let i = 0; i < s.length; i += SOLID_STRIDE) {
          const row = [...s.subarray(i, i + SOLID_STRIDE)];
          if (Math.hypot((row[1] ?? 0) - c.x, (row[3] ?? 0) - c.z) < REACH) {
            this.solids.push(row);
          }
        }
      }
    }
  }

  /** A point of the plot; u and v in [0, 1). */
  public at(u: number, v: number): Point {
    const k = (t: number) => (EDGE + t * (1 - 2 * EDGE)) * PLOT_UNITS;
    return plotToWorld(this.seed, this.cell.cx, this.cell.cz, k(u), k(v), { x: 0, z: 0 });
  }

  public free(p: Point): boolean {
    return this.solids.every(([shape = 0, x = 0, , z = 0, a = 0, , c = 0, yaw = 0]) => {
      const dx = p.x - x;
      const dz = p.z - z;
      if (shape !== SOLID.BOX) {
        return Math.hypot(dx, dz) > a + CLEAR;
      }
      // into the box's own axes; local +x is (cos yaw, -sin yaw)
      const along = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      const across = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      return Math.abs(along) > a + CLEAR || Math.abs(across) > c + CLEAR;
    });
  }

  /** Whether the straight way from a to b is free. */
  public clear(a: Point, b: Point): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / STEP);
    for (let i = 0; i <= n; i++) {
      const t = n === 0 ? 0 : i / n;
      if (!this.free({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })) {
        return false;
      }
    }
    return true;
  }

  /** Terrain height, or null where no chunk is loaded in full detail. */
  public height(p: Point): number | null {
    const cx = chunkOf(p.x);
    const cz = chunkOf(p.z);
    const h = this.source.heightfield(cx, cz);
    if (!h) {
      return null;
    }
    const n = Math.sqrt(h.length);
    const gx = ((p.x - cx * RENDER_CHUNK) / RENDER_CHUNK) * (n - 1);
    const gz = ((p.z - cz * RENDER_CHUNK) / RENDER_CHUNK) * (n - 1);
    const ix = Math.min(n - 2, Math.floor(gx));
    const iz = Math.min(n - 2, Math.floor(gz));
    const at = (i: number, j: number) => h[iz + j + (ix + i) * n] ?? 0;
    const fx = gx - ix;
    const fz = gz - iz;
    return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fz) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fz;
  }
}
