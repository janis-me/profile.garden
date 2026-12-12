// A coarse grid of terrain samples over a render chunk and a halo, independent of the render LOD, so every LOD and
// every feature layer sees the same rule inputs. Continuous values are bilinear; slope (normal y) comes from central
// differences.
import type { Ctx } from './ctx.ts';
import { newSample, sample } from './sample.ts';

export const RULE_STEP = 4;

export interface Rules {
  h: number;
  city: number;
  road: number;
  roadW: number;
  street: number;
  farm: number;
  cover: number;
  veg: [number, number, number, number];
  /** Normal y: 1 on flat ground. */
  ny: number;
}

/** Fields per grid point: h, city, road, roadW, street, farm, cover, veg (4), normal y. */
const F = 12;

export class RuleGrid {
  private readonly g: Float64Array;
  private readonly n: number;
  private readonly out: Rules = {
    h: 0,
    city: 0,
    road: 0,
    roadW: 0,
    street: 0,
    farm: 0,
    cover: 0,
    veg: [0, 0, 0, 0],
    ny: 1,
  };

  private readonly x0: number;
  private readonly z0: number;

  public constructor(ctx: Ctx, x0: number, z0: number, size: number) {
    this.x0 = x0;
    this.z0 = z0;
    const n = size / RULE_STEP + 3;
    this.n = n;
    this.g = new Float64Array(n * n * F);
    const g = this.g;
    const s = newSample();
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        sample(ctx, x0 + (i - 1) * RULE_STEP, z0 + (j - 1) * RULE_STEP, s);
        const o = (j * n + i) * F;
        g[o] = s.h;
        g[o + 1] = s.city;
        g[o + 2] = s.road;
        g[o + 3] = s.roadW;
        g[o + 4] = Math.max(s.street, s.paved);
        g[o + 5] = s.farm;
        g[o + 6] = s.cover;
        g[o + 7] = s.blend.veg[0];
        g[o + 8] = s.blend.veg[1];
        g[o + 9] = s.blend.veg[2];
        g[o + 10] = s.blend.veg[3];
      }
    }
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const il = Math.max(i - 1, 0);
        const ir = Math.min(i + 1, n - 1);
        const jl = Math.max(j - 1, 0);
        const jr = Math.min(j + 1, n - 1);
        const nx = (g[(j * n + il) * F] - g[(j * n + ir) * F]) / ((ir - il) * RULE_STEP);
        const nz = (g[(jl * n + i) * F] - g[(jr * n + i) * F]) / ((jr - jl) * RULE_STEP);
        g[(j * n + i) * F + 11] = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
      }
    }
  }

  /** Interpolated rules at a world point inside the chunk or its halo. The result is reused by the next call. */
  public at(x: number, z: number): Readonly<Rules> {
    const { g, n } = this;
    const gx = Math.min(Math.max((x - this.x0) / RULE_STEP + 1, 0), n - 1.000001);
    const gz = Math.min(Math.max((z - this.z0) / RULE_STEP + 1, 0), n - 1.000001);
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const fx = gx - i;
    const fz = gz - j;
    const o00 = (j * n + i) * F;
    const o10 = o00 + F;
    const o01 = o00 + n * F;
    const o11 = o01 + F;
    const v = (k: number): number => {
      const t = g[o00 + k] + (g[o10 + k] - g[o00 + k]) * fx;
      const b = g[o01 + k] + (g[o11 + k] - g[o01 + k]) * fx;
      return t + (b - t) * fz;
    };
    const r = this.out;
    r.h = v(0);
    r.city = v(1);
    r.road = v(2);
    r.roadW = v(3);
    r.street = v(4);
    r.farm = v(5);
    r.cover = v(6);
    r.veg[0] = v(7);
    r.veg[1] = v(8);
    r.veg[2] = v(9);
    r.veg[3] = v(10);
    r.ny = v(11);
    return r;
  }
}
