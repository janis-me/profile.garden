// Props of a plot's garden, by the layout in gardens.ts. Positions are plot-local metres (u across, v from the gate);
// Plan maps them into the lattice, mirrored and turned to the street the plot fronts onto.
import { CELL, rand } from '@profile-garden/core';
import { GARDEN, newGarden, plotGarden } from '../gardens.ts';
import { FLOWER_COLOURS, K, VEGETABLE_KINDS } from '../kinds.ts';
import type { Emitter } from './emitter.ts';

/** Front flower rows stay clear of the sign, which stands at u = CELL / 2 +- 2.4. */
const FRONT_ROWS = [
  [1.6, 4.4],
  [11.8, 14.4],
] as const;
/** Rockery: rocks and flowers around the birdbath, as (du, dv) from it; none on the side of the path. */
const ROCKERY_RING = [
  [3.2, 0.6],
  [2.4, 2.4],
  [0.4, 3.3],
  [-2.3, 2.5],
  [-3.2, 0.4],
  [-3.4, -1.6],
  [3.3, -1.8],
] as const;

class Plan {
  private readonly e: Emitter;
  private readonly x0: number;
  private readonly z0: number;
  private readonly y: number;
  private readonly south: boolean;
  private readonly mirror: boolean;

  public constructor(e: Emitter, x0: number, z0: number, y: number, south: boolean, mirror: boolean) {
    this.e = e;
    this.x0 = x0;
    this.z0 = z0;
    this.y = y;
    this.south = south;
    this.mirror = mirror;
  }

  private px(u: number): number {
    return this.x0 + (this.mirror ? CELL - u : u);
  }

  private pz(v: number): number {
    return this.south ? this.z0 + v : this.z0 + CELL - v;
  }

  /** A point prop at (u, v) facing (du, dv). */
  public point(kind: number, u: number, v: number, du: number, dv: number, scale: number, variant: number): void {
    const fx = this.mirror ? -du : du;
    const fz = this.south ? dv : -dv;
    this.e.point(kind, this.px(u), this.pz(v), this.y, fx, fz, scale, variant, true);
  }

  /** A row (edge prop) from (u0, v0) to (u1, v1). */
  public row(kind: number, u0: number, v0: number, u1: number, v1: number, variant: number): void {
    this.e.edge(kind, this.px(u0), this.pz(v0), this.px(u1), this.pz(v1), this.y, 1, variant, true);
  }
}

const garden = newGarden();

/** The garden props of the plot in cell (cx, cz) with lattice corner (x0, z0) and terrace height y. */
export function gardenFeatures(e: Emitter, cx: number, cz: number, x0: number, z0: number, y: number, south: boolean) {
  const g = plotGarden(e.seed, cx, cz, garden);
  const p = new Plan(e, x0, z0, y, south, g.mirror);
  const h = g.h;
  /** A random number in [0, 1) for choice k of this garden. */
  const r = rand(h, 3);
  const colour = (k: number) => (h + k) % FLOWER_COLOURS;
  switch (g.style) {
    case GARDEN.COTTAGE:
      for (const [i, u] of [5, 5.8, 10.2, 11].entries()) {
        p.row(K.FLOWER_ROW, u, 2.4, u, 9.2, colour(i >> 1));
      }
      p.point(K.BENCH, 8, 13, 0, -1, 1, 0);
      p.point(K.BUSH, 2.6, 13.4, 1, 0, 0.7 + 0.3 * r(1), h & 255);
      p.point(K.BUSH, 13.4, 13.4, 1, 0, 0.7 + 0.3 * r(2), (h >>> 8) & 255);
      p.point(K.BROADLEAF, 2.8, 6, 1, 0, 0.45 + 0.15 * r(3), (h >>> 4) & 255);
      p.point(K.FLOWERS, 13.4, 5.2, 1, 0, 1, colour(2));
      p.point(K.FLOWERS, 13.2, 8.6, 0, 1, 0.8, colour(3));
      break;
    case GARDEN.KITCHEN: {
      const left = h % VEGETABLE_KINDS;
      const right = (h >>> 3) % VEGETABLE_KINDS;
      for (let v = 3.7; v < 11.4; v += 1.1) {
        p.row(K.VEG_ROW, 2.4, v, 6.1, v, left);
        p.row(K.VEG_ROW, 9.9, v, 13.6, v, right);
      }
      p.point(K.SHED, 3.8, 13.4, 1, 0, 1, (h >>> 6) & 255);
      p.point(K.FRUIT_TREE, 12.4, 13.2, 1, 0, 0.75 + 0.25 * r(1), h & 255);
      break;
    }
    case GARDEN.ORCHARD:
      for (const [k, [u, v]] of [
        [4.2, 6.6],
        [11.8, 6.6],
        [4.2, 12.4],
        [11.8, 12.4],
      ].entries()) {
        if (r(k) < 0.85) {
          p.point(K.FRUIT_TREE, u, v, 1, 0, 0.85 + 0.3 * r(k + 10), (h >>> k) & 255);
        }
      }
      p.point(K.BENCH, 8, 9.6, 0, -1, 1, 0);
      for (const [i, [u0, u1]] of FRONT_ROWS.entries()) {
        p.row(K.FLOWER_ROW, u0, 1.8, u1, 1.8, colour(i));
      }
      break;
    case GARDEN.PATIO:
      p.point(K.TABLE, 8, 12, 0, -1, 1, h % 3);
      p.row(K.FLOWER_ROW, 2.2, 3.4, 2.2, 13.8, colour(0));
      p.row(K.FLOWER_ROW, 13.8, 3.4, 13.8, 13.8, colour(1));
      p.point(K.LAMP, 4.5, 10, 1, 0, 0.7, 0);
      p.point(K.BUSH, 5.2, 4.6, 1, 0, 0.7, h & 255);
      p.point(K.BUSH, 10.8, 4.6, 1, 0, 0.7, (h >>> 8) & 255);
      break;
    case GARDEN.ROCKERY:
      p.point(K.BIRDBATH, 8, 8.6, 1, 0, 1, 0);
      for (const [k, [du, dv]] of ROCKERY_RING.entries()) {
        const kind = r(k) < 0.55 ? K.ROCK : K.FLOWERS;
        const scale = kind === K.ROCK ? 0.4 + 0.35 * r(k + 10) : 0.8 + 0.4 * r(k + 10);
        p.point(kind, 8 + du, 8.6 + dv, du, dv, scale, kind === K.ROCK ? (h >>> k) & 255 : colour(k));
      }
      p.point(K.CONIFER, 13, 13.2, 1, 0, 0.35 + 0.1 * r(20), h & 255);
      p.point(K.BENCH, 8, 13.2, 0, -1, 1, 0);
      for (const [i, [u0, u1]] of FRONT_ROWS.entries()) {
        p.row(K.FLOWER_ROW, u0, 1.8, u1, 1.8, colour(i + 2));
      }
      break;
    default:
      meadow(p, h, r);
  }
}

/** Wild flowers, a few bushes and rocks, maybe a tree: one choice per cell of a jittered 4 x 4 grid. */
function meadow(p: Plan, h: number, r: (k: number) => number) {
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      // the sign stands in the front row
      if (j === 0 && (i === 1 || i === 2)) {
        continue;
      }
      const k = j * 4 + i;
      const u = 1.8 + i * 3.2 + 1.4 * r(k + 20);
      const v = 2.2 + j * 3.1 + 1.4 * r(k + 40);
      const pick = r(k);
      if (pick < 0.6) {
        p.point(K.FLOWERS, u, v, 1, 0, 0.8 + 0.5 * r(k + 60), (h + k) % FLOWER_COLOURS);
      } else if (pick < 0.72) {
        p.point(K.BUSH, u, v, 1, 0, 0.6 + 0.3 * r(k + 60), (h >>> (k & 7)) & 255);
      } else if (pick < 0.78) {
        p.point(K.ROCK, u, v, r(k + 80) - 0.5, 0.5, 0.4 + 0.3 * r(k + 60), k);
      } else if (pick < 0.81 && j > 1) {
        p.point(K.BROADLEAF, u, v, 1, 0, 0.45 + 0.15 * r(k + 60), k);
      }
    }
  }
}
