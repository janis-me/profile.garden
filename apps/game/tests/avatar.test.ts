import { SOLID } from '@profile-garden/assets';
import { plotToWorld, RENDER_CHUNK, worldToPlot } from '@profile-garden/core';
import { describe, expect, it } from 'vitest';
import { Gait, type Pose } from '../src/avatar/gait.ts';
import { GARDENERS, gardenerSheet } from '../src/avatar/gardeners.ts';
import { type GroundSource, PlotGround, type Point } from '../src/avatar/plotGround.ts';
import { type Frame, sheetLayout, sheetViews, strideOf } from '../src/avatar/sheet.ts';
import { footRow, voxelize } from '../src/avatar/voxel.ts';
import { type Home, Wanderer } from '../src/avatar/wander.ts';

const LAYOUT = sheetLayout(3, 4, 150);
const FRAME = 1 / 60;

/** A deterministic stand-in for Math.random. */
function sequence(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16_807) % 2_147_483_647;
    return s / 2_147_483_647;
  };
}

describe('sprite sheets', () => {
  it('plays three columns as step, stand, step and other counts as a cycle', () => {
    expect(LAYOUT.order).toEqual([0, 1, 2, 1]);
    expect([0, 1, 2].map(c => strideOf(LAYOUT, c))).toEqual([1, 0, -1]);
    expect(sheetLayout(4, 4, 200)).toMatchObject({ order: [0, 1, 2, 3], idle: 0 });
  });

  it('cuts the views out of their row and shrinks large frames', () => {
    const w = 3 * 128;
    const h = 4 * 128;
    const data = new Uint8ClampedArray(w * h * 4);
    // every row of frames in its own red, all opaque
    for (let i = 0; i < w * h; i++) {
      data.set([Math.floor(i / w / 128) * 50, 0, 0, 255], i * 4);
    }
    const [first] = sheetViews({ width: w, height: h, data }, LAYOUT);
    expect(first?.front.width).toBe(64);
    expect([first?.front, first?.left, first?.right, first?.back].map(f => f?.data[0])).toEqual([0, 50, 100, 150]);
  });
});

describe('gardeners', () => {
  it('are drawn in full: every view of every step has a figure, on the same ground', () => {
    for (const g of GARDENERS) {
      const views = sheetViews(gardenerSheet(g), LAYOUT);
      expect(new Set(views.map(footRow)).size, g.id).toBe(1);
      for (const v of views) {
        const drawn = (f: Frame) => f.data.filter((a, i) => i % 4 === 3 && a > 0).length;
        for (const f of [v.front, v.left, v.right, v.back]) {
          expect(drawn(f), g.id).toBeGreaterThan(200);
        }
      }
    }
  });
});

describe('voxelize', () => {
  const [step, stand] = sheetViews(gardenerSheet(GARDENERS[0] as (typeof GARDENERS)[number]), LAYOUT);
  if (!(step && stand)) {
    throw new Error('no views');
  }

  it('makes a closed figure that stands on the ground and fits its drawing', () => {
    const m = voxelize(stand, footRow(stand));
    expect(m.index.length).toBeGreaterThan(3000);
    expect(m.normal.length / 4).toBe(m.position.length / 3);
    let low = Number.POSITIVE_INFINITY;
    let high = 0;
    // faces of a closed surface cancel out: the sum of their area vectors is zero
    const sum = [0, 0, 0];
    const p = (i: number) => [...m.position.subarray(i * 3, i * 3 + 3)] as [number, number, number];
    for (let i = 0; i < m.index.length; i += 3) {
      const [a = [], b = [], c = []]: number[][] = [...m.index.subarray(i, i + 3)].map(p);
      const u = b.map((v, k) => v - (a[k] ?? 0)) as [number, number, number];
      const w = c.map((v, k) => v - (a[k] ?? 0)) as [number, number, number];
      sum[0] = (sum[0] ?? 0) + u[1] * w[2] - u[2] * w[1];
      sum[1] = (sum[1] ?? 0) + u[2] * w[0] - u[0] * w[2];
      sum[2] = (sum[2] ?? 0) + u[0] * w[1] - u[1] * w[0];
      low = Math.min(low, a[1] ?? 0);
      high = Math.max(high, a[1] ?? 0);
    }
    expect(low).toBe(0);
    expect(high).toBe(31);
    expect(sum).toEqual([0, 0, 0]);
  });

  it('puts one leg in front of the other in a step', () => {
    const depth = (stride: -1 | 0 | 1, left: boolean) => {
      const m = voxelize(step, footRow(step), { stride });
      let front = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < m.position.length; i += 3) {
        const [x = 0, y = 0, z = 0] = m.position.subarray(i, i + 3);
        if (y < 3 && x > 0 === left && Math.abs(x) > 1) {
          front = Math.max(front, z);
        }
      }
      return front;
    };
    expect(depth(1, true)).toBeGreaterThan(depth(1, false));
  });
});

describe('Gait', () => {
  const run = (pose: Pose, seconds: number, gait = new Gait(LAYOUT)) => {
    const columns = new Set<number>();
    for (let t = 0; t < seconds; t += FRAME) {
      gait.update(FRAME, pose);
      columns.add(gait.column);
    }
    return { gait, columns };
  };

  it('stands still, and walks through all steps leaning forward', () => {
    expect([...run({ speed: 0, climb: 0, grounded: true }, 2).columns]).toEqual([1]);
    const walk = run({ speed: 3, climb: 0, grounded: true }, 2);
    expect(walk.columns).toEqual(new Set([0, 1, 2]));
    expect(walk.gait.lean).toBeGreaterThan(0.03);
  });

  it('squashes on landing and settles again', () => {
    const { gait } = run({ speed: 0, climb: -5, grounded: false }, 0.5);
    let low = 1;
    for (let i = 0; i < 30; i++) {
      gait.update(FRAME, { speed: 0, climb: 0, grounded: true });
      low = Math.min(low, gait.stretch);
    }
    expect(low).toBeLessThan(0.93);
    run({ speed: 0, climb: 0, grounded: true }, 2, gait);
    expect(Math.abs(gait.stretch - 1)).toBeLessThan(0.01);
  });
});

describe('Wanderer', () => {
  /** A 10 m square with a pillar in the middle. */
  const home: Home = {
    at: (u, v) => ({ x: u * 10, z: v * 10 }),
    free: p => Math.hypot(p.x - 5, p.z - 5) > 1,
    clear: (a, b) =>
      Array.from({ length: 50 }, (_, i) => i / 49).every(t =>
        home.free({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }),
      ),
  };
  const far: Point = { x: 100, z: 100 };

  it('strolls through its home without walking into things', () => {
    const w = Wanderer.at(home, sequence(7));
    expect(w).not.toBeNull();
    let walked = 0;
    for (let t = 0; t < 120; t += FRAME) {
      const before = { x: w?.x ?? 0, z: w?.z ?? 0 };
      w?.update(FRAME, far);
      walked += Math.hypot((w?.x ?? 0) - before.x, (w?.z ?? 0) - before.z);
      expect(home.free({ x: w?.x ?? 0, z: w?.z ?? 0 })).toBe(true);
    }
    expect(walked).toBeGreaterThan(10);
  });

  it('greets a visitor with a jump, turns to them, and forgets them again', () => {
    const w = Wanderer.at(home, sequence(3)) as Wanderer;
    const visitor = { x: w.x + 3, z: w.z };
    let highest = 0;
    for (let t = 0; t < 2; t += FRAME) {
      w.update(FRAME, visitor);
      highest = Math.max(highest, w.air);
    }
    expect(w.greeting).toBe(true);
    expect(highest).toBeGreaterThan(0.1);
    expect(w.air).toBe(0);
    expect(Math.sin(w.yaw)).toBeCloseTo(1, 2);
    w.update(FRAME, far);
    expect(w.greeting).toBe(false);
  });

  it('is nowhere if there is no room', () => {
    expect(Wanderer.at({ ...home, free: () => false }, sequence(1))).toBeNull();
  });
});

describe('PlotGround', () => {
  const seed = 1;
  const cell = { cx: 10, cz: 11 };
  const middle = plotToWorld(seed, cell.cx, cell.cz, 500, 500, { x: 0, z: 0 });
  const chunk = { cx: Math.floor(middle.x / RENDER_CHUNK), cz: Math.floor(middle.z / RENDER_CHUNK) };
  /** A slope of 1 m per chunk along x, with a post and a wall turned by a quarter in the plot. */
  const source: GroundSource = {
    heightfield: cx => Float32Array.from({ length: 9 }, (_, i) => cx + Math.floor(i / 3) / 2),
    solids: (cx, cz) =>
      cx === chunk.cx && cz === chunk.cz
        ? new Float32Array([
            ...[SOLID.CYLINDER, middle.x, 0, middle.z, 0.5, 1, 0, 0],
            ...[SOLID.BOX, middle.x + 4, 0, middle.z, 3, 1, 0.1, Math.PI / 2],
          ])
        : new Float32Array(0),
  };
  const ground = new PlotGround(source, seed, cell);

  it('keeps clear of posts and walls', () => {
    const at = (dx: number, dz: number) => ({ x: middle.x + dx, z: middle.z + dz });
    expect(ground.free(at(0, 0.9))).toBe(false);
    expect(ground.free(at(0, 1.2))).toBe(true);
    // the wall runs along z
    expect(ground.free(at(4, 2.5))).toBe(false);
    expect(ground.free(at(3, 2.5))).toBe(true);
    expect(ground.clear(at(-2, 0), at(2, 0))).toBe(false);
    expect(ground.clear(at(-2, 2), at(2, 2))).toBe(true);
  });

  it('stays inside the plot and stands on the terrain', () => {
    for (const [u, v] of [
      [0, 0],
      [0.999, 0.999],
    ] as const) {
      const p = ground.at(u, v);
      const f = worldToPlot(seed, cell.cx, cell.cz, p.x, p.z, { x: 0, z: 0 });
      expect(Math.min(f.x, f.z)).toBeGreaterThan(50);
      expect(Math.max(f.x, f.z)).toBeLessThan(950);
    }
    expect(ground.height(middle)).toBeCloseTo(middle.x / RENDER_CHUNK, 3);
  });
});
