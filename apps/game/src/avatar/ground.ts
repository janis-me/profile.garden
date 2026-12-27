// Where a character can stand in a place: the free ground of a plot or of the green at the start, from the physics
// shapes and the terrain of the loaded chunks.
import { RAMP_WIDTH, SOLID, SOLID_STRIDE } from '@profile-garden/assets';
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

interface Place {
  /** The middle, and how far from it solid things matter (m). */
  centre: Point;
  reach: number;
  /** A point of the place for u and v in [0, 1). */
  at(u: number, v: number): Point;
}

/** Room a character keeps to every solid thing (m). */
const CLEAR = 0.55;
/** Solids farther than this from the middle of a plot do not reach into it (m). */
const PLOT_REACH = 14;
/** The part of the plot characters use, as a share of its side: not between the fence and the first bed. */
const EDGE = 0.1;
const STEP = 0.3;

const chunkOf = (v: number): number => Math.floor(v / RENDER_CHUNK);

/** Terrain height, or null where no chunk is loaded in full detail. */
export function terrainHeight(source: GroundSource, p: Point): number | null {
  const cx = chunkOf(p.x);
  const cz = chunkOf(p.z);
  const h = source.heightfield(cx, cz);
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

export class Ground {
  private readonly source: GroundSource;
  private readonly place: Place;
  private readonly solids: number[][] = [];

  /** `extra` are shapes that no chunk knows, in the same rows (playground/layout.ts). */
  public constructor(source: GroundSource, place: Place, extra: readonly number[][] = []) {
    this.source = source;
    this.place = place;
    this.solids.push(...extra);
    const { centre, reach } = place;
    for (let cz = chunkOf(centre.z - reach); cz <= chunkOf(centre.z + reach); cz++) {
      for (let cx = chunkOf(centre.x - reach); cx <= chunkOf(centre.x + reach); cx++) {
        const s = source.solids(cx, cz) ?? new Float32Array(0);
        for (let i = 0; i < s.length; i += SOLID_STRIDE) {
          const row = [...s.subarray(i, i + SOLID_STRIDE)];
          if (Math.hypot((row[1] ?? 0) - centre.x, (row[3] ?? 0) - centre.z) < reach) {
            this.solids.push(row);
          }
        }
      }
    }
  }

  public static plot(source: GroundSource, seed: number, { cx, cz }: { cx: number; cz: number }): Ground {
    const k = (t: number) => (EDGE + t * (1 - 2 * EDGE)) * PLOT_UNITS;
    return new Ground(source, {
      centre: cellToWorld(seed, cx, cz, { x: 0, z: 0 }),
      reach: PLOT_REACH,
      at: (u, v) => plotToWorld(seed, cx, cz, k(u), k(v), { x: 0, z: 0 }),
    });
  }

  /** The ring between two radii around a point. */
  public static ring(
    source: GroundSource,
    centre: Point,
    [inner, outer]: readonly [number, number],
    extra: readonly number[][] = [],
  ): Ground {
    return new Ground(
      source,
      {
        centre,
        reach: outer + 2,
        at: (u, v) => {
          const r = inner + v * (outer - inner);
          return { x: centre.x + Math.cos(u * Math.PI * 2) * r, z: centre.z + Math.sin(u * Math.PI * 2) * r };
        },
      },
      extra,
    );
  }

  public at(u: number, v: number): Point {
    return this.place.at(u, v);
  }

  public free(p: Point): boolean {
    return this.solids.every(([shape = 0, x = 0, , z = 0, a = 0, , c = 0, yaw = 0]) => {
      const dx = p.x - x;
      const dz = p.z - z;
      if (shape === SOLID.CYLINDER || shape === SOLID.BALL) {
        return Math.hypot(dx, dz) > a + CLEAR;
      }
      // into the axes of the box, kerb or wedge; local +x is (cos yaw, -sin yaw)
      const along = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      const across = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      const side = shape === SOLID.WEDGE ? RAMP_WIDTH / 2 : c;
      return Math.abs(along) > a + CLEAR || Math.abs(across) > side + CLEAR;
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

  public height(p: Point): number | null {
    return terrainHeight(this.source, p);
  }
}
