import { SOLID } from '@profile-garden/assets';
import { plotToWorld, RENDER_CHUNK, worldToPlot } from '@profile-garden/core';
import { describe, expect, it } from 'vitest';
import { findArms } from '../src/avatar/arms.ts';
import { Gait, type Pose, standing } from '../src/avatar/gait.ts';
import { GARDENERS, gardenerSheet } from '../src/avatar/gardeners.ts';
import { Ground, type GroundSource, type Point } from '../src/avatar/ground.ts';
import { type Prop, takeOff } from '../src/avatar/props.ts';
import { type Frame, sheetLayout, sheetViews, strideOf, type Views } from '../src/avatar/sheet.ts';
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

  it('are as large as the characters of rpg.actor: a full 48 px frame, and the usual width of 180 of them', () => {
    const wide = (f: Frame, from: number, to: number) => {
      const xs = Array.from({ length: f.width }, (_, x) => x).filter(x =>
        Array.from({ length: to - from }, (_, y) => f.data[((from + y) * f.width + x) * 4 + 3]).some(Boolean),
      );
      return Math.max(...xs) - Math.min(...xs) + 1;
    };
    for (const g of GARDENERS) {
      const stand = sheetViews(gardenerSheet(g), LAYOUT)[1];
      if (!stand) {
        throw new Error('no views');
      }
      expect([stand.front.height, footRow(stand)], g.id).toEqual([48, 47]);
      expect(wide(stand.front, 0, 1), g.id).toBeGreaterThan(0);
      // the middle half of the sample: head 25 to 29 px, arms and body 27 px, both about 17 to 22 px deep
      expect(Math.abs(wide(stand.front, 12, 20) - 26), g.id).toBeLessThanOrEqual(3);
      expect(Math.abs(wide(stand.front, 26, 36) - 27), g.id).toBeLessThanOrEqual(2);
      expect(Math.abs(wide(stand.left, 24, 34) - 16), g.id).toBeLessThanOrEqual(3);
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
    expect(high).toBe(48);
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

describe('arms', () => {
  const W = 20;
  const H = 24;
  /** A block figure: a head, a body 8 wide, arms 3 wide with a gap before the hands, and two legs. */
  const draw = (set: (x: number, y: number) => boolean): Frame => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      if (set(i % W, Math.floor(i / W))) {
        data.set([200, 150, 120, 255], i * 4);
      }
    }
    return { width: W, height: H, data };
  };
  const inside = (v: number, a: number, b: number) => v >= a && v <= b;
  const body = (x: number, y: number) => (y < 10 ? inside(x, 4, 15) : inside(x, 6, 13));
  const arm = (x: number, y: number) =>
    inside(y, 11, 18) && (inside(x, 2, y < 15 ? 5 : 4) || inside(x, y < 15 ? 14 : 15, 17));
  const facing = draw((x, y) => body(x, y) || arm(x, y));
  const side = draw((x, y) => inside(x, 6, 13) && y < H);
  const views: Views = { front: facing, back: facing, left: side, right: side };

  it('are found beside the body, down to the hands', () => {
    const arms = findArms(views, 10, H - 1);
    expect(arms.map(a => [a.from, a.to])).toEqual([
      [11, 18],
      [11, 18],
    ]);
    expect(arms.map(a => a.piece(18)?.x)).toEqual([
      { a: 2, b: 4 },
      { a: 15, b: 17 },
    ]);
  });

  it('reach into the body where nothing is drawn between them, so no gap opens', () => {
    const [low] = findArms(views, 10, H - 1);
    expect(low?.piece(12)?.x.b).toBeGreaterThan(6);
    expect(low?.covers(5, 12)).toBe(true);
    expect(low?.covers(6, 12)).toBe(false);
  });

  it('are as thick in every row, however wide the body is', () => {
    const [low] = findArms(views, 10, H - 1);
    const thick = [11, 13, 15, 17].map(y => (low?.piece(y)?.z.b ?? 0) - (low?.piece(y)?.z.a ?? 0));
    expect(new Set(thick).size).toBe(1);
  });

  it('are not seen in a figure without a step in its outline', () => {
    const robe = draw((x, y) => inside(x, 8 - Math.floor(y / 4), 11 + Math.floor(y / 4)));
    expect(findArms({ ...views, front: robe, back: robe }, 10, H - 1)).toEqual([]);
  });
});

describe('carried things', () => {
  const [, stand] = sheetViews(gardenerSheet(GARDENERS[0] as (typeof GARDENERS)[number]), LAYOUT);
  if (!stand) {
    throw new Error('no views');
  }
  const PINK = [255, 0, 255, 255];
  const NAMES = ['front', 'left', 'right', 'back'] as const;
  const each = (make: (n: (typeof NAMES)[number]) => Frame): Views => ({
    front: make('front'),
    left: make('left'),
    right: make('right'),
    back: make('back'),
  });
  /** A pink cup of 5 x 5 pixels, in front of the belly but too far back in the side views; hidden from behind. */
  const { width, height } = stand.front;
  const cup: Prop = {
    kind: 'hand',
    views: each(n => {
      const data = new Uint8ClampedArray(width * height * 4);
      const shift = { front: 0, back: 0, left: 3, right: -3 }[n];
      for (let y = 0; n !== 'back' && y < 5; y++) {
        for (let x = 0; x < 5; x++) {
          data.set(PINK, ((footRow(stand) - 10 + y) * width + (width >> 1) - 2 + shift + x) * 4);
        }
      }
      return { width, height, data };
    }),
  };
  const holding = each(n => {
    const data = new Uint8ClampedArray(stand[n].data);
    cup.views[n].data.forEach((v, i, all) => {
      if (all[i | 3]) {
        data[i] = v;
      }
    });
    return { width, height, data };
  });
  const isPink = (d: ArrayLike<number>, i: number) => d[i] === 255 && d[i + 1] === 0 && d[i + 2] === 255;
  const pinkIn = (f: Frame) => f.data.filter((_, i) => i % 4 === 0 && isPink(f.data, i)).length;

  it('come off the body, which is whole again under them', () => {
    const { body, props } = takeOff(holding, [cup]);
    expect(props).toEqual([cup]);
    for (const n of NAMES) {
      expect(pinkIn(body[n]), n).toBe(0);
    }
    const drawn = (f: Frame) => f.data.filter((a, i) => i % 4 === 3 && a > 0).length;
    expect(drawn(body.front)).toBeGreaterThanOrEqual(drawn(stand.front) - 2);
  });

  it('are left alone if the sheet was changed after the layers were saved', () => {
    expect(takeOff(stand, [cup])).toEqual({ body: stand, props: [] });
  });

  it('stand out in front of the body as solids', () => {
    const m = voxelize(holding, footRow(holding), { stride: 0, props: [cup] });
    let front = 0;
    let sides = 0;
    // four corners to a face
    for (let i = 0; i < m.position.length / 3; i += 4) {
      if (isPink(m.color, i * 4)) {
        front += m.normal[i * 4 + 2] === 127 ? 1 : 0;
        sides += Math.abs(m.normal[i * 4] ?? 0) === 127 ? 1 : 0;
      }
    }
    expect(front).toBeGreaterThanOrEqual(25 * 0.75);
    expect(sides).toBeGreaterThan(0);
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
    expect([...run(standing(), 2).columns]).toEqual([1]);
    const walk = run({ ...standing(), speed: 3 }, 2);
    expect(walk.columns).toEqual(new Set([0, 1, 2]));
    expect(walk.gait.lean).toBeGreaterThan(0.03);
  });

  it('squashes on landing and settles again', () => {
    const { gait } = run({ ...standing(), climb: -5, grounded: false }, 0.5);
    let low = 1;
    for (let i = 0; i < 30; i++) {
      gait.update(FRAME, standing());
      low = Math.min(low, gait.stretch);
    }
    expect(low).toBeLessThan(0.93);
    run(standing(), 2, gait);
    expect(Math.abs(gait.stretch - 1)).toBeLessThan(0.01);
  });

  it('stands sideways on the board, leans into a turn and flips the board in a jump', () => {
    const { gait, columns } = run({ ...standing(), riding: true, speed: 8, turn: 1 }, 2);
    expect(columns.has(1)).toBe(true);
    expect(gait.side).toBeGreaterThan(1);
    expect(gait.roll).toBeGreaterThan(0.2);
    expect(gait.flip).toBe(0);
    const jump = { ...standing(), riding: true, speed: 8, climb: 4, grounded: false };
    run(jump, 0.1, gait);
    expect(gait.flip).toBeGreaterThan(1);
    run(jump, 1, gait);
    expect(gait.flip).toBe(0);
    run(standing(), 2, gait);
    expect(Math.abs(gait.side)).toBeLessThan(0.01);
  });

  it('hops once for every greeting', () => {
    const { gait } = run({ ...standing(), greetings: 4 }, 0.5);
    expect(gait.lift).toBeLessThan(0.01);
    run({ ...standing(), greetings: 5 }, 0.15, gait);
    expect(gait.lift).toBeGreaterThan(0.1);
    run({ ...standing(), greetings: 5 }, 2, gait);
    expect(gait.lift).toBeLessThan(0.01);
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
    const w = Wanderer.at(home, far, sequence(7));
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
    const w = Wanderer.at(home, far, sequence(3)) as Wanderer;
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

  it('answers a greeting from nearby only', () => {
    const w = Wanderer.at(home, far, sequence(3)) as Wanderer;
    w.update(FRAME, far, 1);
    w.update(FRAME, far, 2);
    expect(w.greetings).toBe(0);
    const near = { x: w.x + 3, z: w.z };
    w.update(FRAME, near, 2);
    expect(w.greetings).toBe(1);
    w.update(FRAME, near, 3);
    expect(w.greetings).toBe(2);
  });

  it('does not appear next to the visitor', () => {
    for (let seed = 1; seed < 40; seed++) {
      const w = Wanderer.at(home, { x: 2, z: 2 }, sequence(seed)) as Wanderer;
      expect(Math.hypot(w.x - 2, w.z - 2)).toBeGreaterThan(2);
    }
  });

  it('is nowhere if there is no room', () => {
    expect(Wanderer.at({ ...home, free: () => false }, far, sequence(1))).toBeNull();
  });
});

describe('Ground of a plot', () => {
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
            ...[SOLID.KERB, middle.x - 5, 0, middle.z, 3, 0.3, 0.1, Math.PI / 2],
          ])
        : new Float32Array(0),
  };
  const ground = Ground.plot(source, seed, cell);

  it('keeps clear of posts and walls', () => {
    const at = (dx: number, dz: number) => ({ x: middle.x + dx, z: middle.z + dz });
    expect(ground.free(at(0, 0.9))).toBe(false);
    expect(ground.free(at(0, 1.2))).toBe(true);
    // the wall runs along z
    expect(ground.free(at(4, 2.5))).toBe(false);
    expect(ground.free(at(3, 2.5))).toBe(true);
    // and so does the kerb
    expect(ground.free(at(-5, 2.5))).toBe(false);
    expect(ground.free(at(-3, 0))).toBe(true);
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
