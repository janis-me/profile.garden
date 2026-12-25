// Turns the four drawn views of a character into a solid figure of small cubes, so a flat sprite can stand in the 3D
// world: it is lit from the sun's side, casts a real shadow and can be seen from any angle.
//
// Every pixel row becomes a slice. Its width comes from the front and back views, its depth from the side views, and
// the slice is the rounded shape that fits both. The front view paints the faces that look forward, the side views the
// faces that look sideways, the back view the rest. Local axes: +z is forward, +y up, +x the character's left (the
// right side of its front view); one unit is one pixel, the origin is between the feet.
import type { Frame, Views } from './sheet.ts';

export interface VoxelMesh {
  position: Float32Array;
  normal: Int8Array;
  color: Uint8Array;
  index: Uint32Array;
}

/** Roundness of a slice: 2 is an ellipse, larger is boxier. */
const ROUNDNESS = 2.7;
/** How much of a face's normal follows the rounded body instead of the cube face, so the figure shades as one. */
const SOFT_NORMAL = 0.8;
/** Below 1, the front and back drawings reach further around the figure than halfway to its sides. */
const FACING_BIAS = 0.8;
/** Rows in this lower part of the figure can show two legs. */
const LEGS = 0.34;
/** The head is this upper part of the figure, and its face this front part of a side view. */
const HEAD = 0.5;
const FACE = 0.55;
/** Colours further apart than this (sum over the channels) are not the same skin or hair. */
const UNLIKE = 90;
/** A run of pixels apart from the body (a held item, a tail) is at most this thick across (px). */
const LOOSE_DEPTH = 4;

/** Rows whose edges are this close (px) belong to one smooth shape; a hat's brim or a belt stays a step. */
const SAME_SHAPE = 3;

interface Run {
  a: number;
  b: number;
}

/** An axis-aligned rounded piece of a slice. */
interface Piece {
  x: Run;
  z: Run;
}

const opaque = (f: Frame, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < f.width && y < f.height && f.data[(y * f.width + x) * 4 + 3] === 255;

/** Runs of set cells in [0, n). */
function runs(n: number, set: (i: number) => boolean): Run[] {
  const out: Run[] = [];
  let start = -1;
  for (let i = 0; i <= n; i++) {
    const on = i < n && set(i);
    if (on && start < 0) {
      start = i;
    } else if (!on && start >= 0) {
      out.push({ a: start, b: i - 1 });
      start = -1;
    }
  }
  return out;
}

const size = (r: Run): number => r.b - r.a + 1;
const mid = (r: Run): number => (r.a + r.b) / 2;

type Rgb = readonly [number, number, number];

function mean(f: Frame, r: Run, y: number): Rgb | null {
  let n = 0;
  const s: [number, number, number] = [0, 0, 0];
  for (let x = r.a; x <= r.b; x++) {
    if (opaque(f, x, y)) {
      const i = (y * f.width + x) * 4;
      s[0] += f.data[i] ?? 0;
      s[1] += f.data[i + 1] ?? 0;
      s[2] += f.data[i + 2] ?? 0;
      n++;
    }
  }
  return n > 0 ? [s[0] / n, s[1] / n, s[2] / n] : null;
}

/** Where in row `y` of the views a colour fits best (how a held item seen from the side is found in the front view). */
function locate(views: readonly { f: Frame; flip: boolean }[], y: number, c: Rgb | null, fallback: number): number {
  let best = 48 * 48 * 3;
  let at = fallback;
  if (!c) {
    return at;
  }
  for (const { f, flip } of views) {
    for (let x = 0; x < f.width; x++) {
      if (opaque(f, x, y)) {
        const i = (y * f.width + x) * 4;
        const d =
          ((f.data[i] ?? 0) - c[0]) ** 2 + ((f.data[i + 1] ?? 0) - c[1]) ** 2 + ((f.data[i + 2] ?? 0) - c[2]) ** 2;
        if (d < best) {
          best = d;
          at = flip ? f.width - 1 - x : x;
        }
      }
    }
  }
  return at;
}

const around = (at: number, thick: number): Run => ({
  a: Math.round(at - (thick - 1) / 2),
  b: Math.round(at - (thick - 1) / 2) + thick - 1,
});

/** The body's run: the widest one, preferring those over the middle. */
function mainRun(list: readonly Run[], centre: number): Run | undefined {
  let best: Run | undefined;
  let score = Number.NEGATIVE_INFINITY;
  for (const r of list) {
    const s = size(r) - Math.abs(mid(r) - centre) * 0.5;
    if (s > score) {
      best = r;
      score = s;
    }
  }
  return best;
}

export interface VoxelOptions {
  /** Which leg is in front in this step of the walk: 1 the left, -1 the right, 0 neither. */
  stride: -1 | 0 | 1;
}

/** What fills a cube: nothing, or a cube painted by the front and back views, or by the side views. */
const EMPTY = 0;
const FACING = 1;
const SIDE = 2;

/** The slices of a figure as an occupancy grid. */
class Figure {
  public readonly w: number;
  public readonly h: number;
  /** Depth of the grid: the width of the side views. */
  public readonly d: number;
  public readonly cells: Uint8Array;
  private readonly v: Views;
  /** The body's outline per row, smoothed over its neighbours. */
  private readonly body: { x: Run | undefined; z: Run | undefined }[] = [];

  public constructor(v: Views, options: VoxelOptions) {
    this.v = v;
    this.w = v.front.width;
    this.h = v.front.height;
    this.d = v.left.width;
    this.cells = new Uint8Array(this.w * this.h * this.d);
    let top = this.h;
    let bottom = -1;
    for (let y = 0; y < this.h; y++) {
      if (this.xRuns(y).length || this.zRuns(y).length) {
        top = Math.min(top, y);
        bottom = y;
      }
    }
    for (let y = 0; y < this.h; y++) {
      this.body.push(this.bodyAt(y));
    }
    for (let y = top; y <= bottom; y++) {
      const legs = y > bottom - (bottom - top + 1) * LEGS;
      for (const p of this.pieces(y, legs ? options.stride : null)) {
        this.fill(y, p);
      }
    }
  }

  /** The figure's width in row y: what the front or the back view shows. */
  private xRuns(y: number): Run[] {
    const { front, back } = this.v;
    return runs(this.w, x => opaque(front, x, y) || opaque(back, back.width - 1 - x, y));
  }

  /** The figure's depth in row y, z growing forward: the right view looks to +z, the left view to -z. */
  private zRuns(y: number): Run[] {
    const { left, right } = this.v;
    return runs(this.d, z => opaque(right, z, y) || opaque(left, left.width - 1 - z, y));
  }

  private bodyAt(y: number): { x: Run | undefined; z: Run | undefined } {
    return {
      x: mainRun(this.xRuns(y), (this.w - 1) / 2),
      z: mainRun(this.zRuns(y), (this.d - 1) / 2),
    };
  }

  /** The body's width or depth in row y, averaged with the rows around it where they continue the same shape. */
  private smooth(axis: 'x' | 'z', y: number, r: Run): Run {
    let a = r.a * 2;
    let b = r.b * 2;
    let n = 2;
    for (const near of [this.body[y - 1]?.[axis], this.body[y + 1]?.[axis]]) {
      if (near && Math.abs(near.a - r.a) <= SAME_SHAPE && Math.abs(near.b - r.b) <= SAME_SHAPE) {
        a += near.a;
        b += near.b;
        n += 1;
      }
    }
    return { a: a / n, b: b / n };
  }

  /** The rounded pieces of row y. `stride` is null above the legs. */
  private pieces(y: number, stride: -1 | 0 | 1 | null): Piece[] {
    const xs = this.xRuns(y);
    const zs = this.zRuns(y);
    const { x, z } = this.body[y] ?? {};
    if (!(x && z)) {
      // drawn from one side only (a hat's tip): as deep as it is wide, but thin
      const one = x ?? z;
      if (!one) {
        return [];
      }
      const thick = Math.min(LOOSE_DEPTH, size(one));
      return x
        ? xs.map(r => ({ x: r, z: around((this.d - 1) / 2, thick) }))
        : zs.map(r => ({ x: around((this.w - 1) / 2, thick), z: r }));
    }
    if (stride !== null) {
      const legs = this.legs(xs, zs, stride);
      if (legs) {
        return legs;
      }
    }
    const out: Piece[] = [{ x: this.smooth('x', y, x), z: this.smooth('z', y, z) }];
    const { front, back, left, right } = this.v;
    for (const r of xs) {
      if (r.a !== x.a) {
        const similar = stride !== null && size(r) >= size(x) * 0.6;
        const c = mean(front, r, y);
        const at = locate(
          [
            { f: right, flip: false },
            { f: left, flip: true },
          ],
          y,
          c,
          mid(z),
        );
        out.push({ x: r, z: similar ? z : clip(around(at, Math.min(LOOSE_DEPTH, size(r) + 1)), this.d) });
      }
    }
    for (const r of zs) {
      if (r.a !== z.a) {
        const c = mean(right, r, y);
        const at = locate(
          [
            { f: front, flip: false },
            { f: back, flip: true },
          ],
          y,
          c,
          mid(x),
        );
        out.push({ x: clip(around(at, Math.min(LOOSE_DEPTH, size(r) + 1)), this.w), z: r });
      }
    }
    return out;
  }

  /** Two legs in a stride: one forward, one back, each on its own side. Null if the row does not look like that. */
  private legs(xs: readonly Run[], zs: readonly Run[], stride: -1 | 0 | 1): Piece[] | null {
    if (stride === 0 || zs.length !== 2 || xs.length > 2) {
      return null;
    }
    const [back, front] = zs;
    let [low, high] = xs;
    if (!(back && front && low)) {
      return null;
    }
    if (!high) {
      const m = Math.floor(mid(low));
      high = { a: m + 1, b: low.b };
      low = { a: low.a, b: m };
      if (size(low) < 2 || size(high) < 2) {
        return null;
      }
    }
    return stride > 0
      ? [
          { x: high, z: front },
          { x: low, z: back },
        ]
      : [
          { x: low, z: front },
          { x: high, z: back },
        ];
  }

  private fill(y: number, { x, z }: Piece): void {
    const rx = size(x) / 2;
    const rz = size(z) / 2;
    // thin pieces stay square: rounding would leave a single row of cubes
    const p = Math.min(rx, rz) < 2 ? 8 : ROUNDNESS;
    for (let k = Math.round(z.a); k <= Math.round(z.b); k++) {
      const v = Math.abs(k - mid(z)) / rz;
      for (let i = Math.round(x.a); i <= Math.round(x.b); i++) {
        const u = Math.abs(i - mid(x)) / rx;
        if (u ** p + v ** p <= 1) {
          // painted by the view its rounded surface turns to, so a face seen at an angle does not mix two drawings
          const facing = v ** (p - 1) / rz >= (u ** (p - 1) / rx) * FACING_BIAS;
          this.cells[this.cell(i, y, k)] = facing ? FACING : SIDE;
        }
      }
    }
  }

  private cell(x: number, y: number, z: number): number {
    return (y * this.d + z) * this.w + x;
  }

  public has(x: number, y: number, z: number): boolean {
    return (
      x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d && this.cells[this.cell(x, y, z)] !== EMPTY
    );
  }

  /** Whether a cube has all six neighbours, so none of its faces show. */
  public inside(x: number, y: number, z: number): boolean {
    return FACES.every(({ n }) => this.has(x + n[0], y + n[1], z + n[2]));
  }

  public paintedBySide(x: number, y: number, z: number): boolean {
    return this.cells[this.cell(x, y, z)] === SIDE;
  }
}

const clip = (r: Run, n: number): Run => ({ a: Math.max(0, r.a), b: Math.min(n - 1, r.b) });

/**
 * Colours of a view with the drawn outline taken off: sprites have a dark rim where their flat picture ends, which on a
 * solid figure would run down the middle of its cheeks. Rim pixels take most of the colour next to them, and empty
 * pixels the nearest one in their row, so a face just outside the drawing still finds a colour.
 */
function paint(f: Frame): Uint8ClampedArray {
  const { width: w, height: h, data } = f;
  const out = new Uint8ClampedArray(data);
  for (let y = 0; y < h; y++) {
    for (const r of runs(w, x => opaque(f, x, y))) {
      if (size(r) >= 5) {
        liftRim(data, out, (y * w + r.a) * 4, 4);
        liftRim(data, out, (y * w + r.b) * 4, -4);
      }
    }
    for (let x = 0; x < w; x++) {
      const near = opaque(f, x, y) ? undefined : nearestInRow(f, x, y);
      if (near !== undefined) {
        out.copyWithin((y * w + x) * 4, (y * w + near) * 4, (y * w + near) * 4 + 4);
      }
    }
  }
  return out;
}

const luma = (data: Uint8ClampedArray, i: number): number =>
  (data[i] ?? 0) * 0.3 + (data[i + 1] ?? 0) * 0.59 + (data[i + 2] ?? 0) * 0.11;

/** Gives the rim pixel at byte i, and the one after it, most of the colour two pixels in; `inward` is a pixel's step. */
function liftRim(data: Uint8ClampedArray, out: Uint8ClampedArray, i: number, inward: 4 | -4): void {
  const j = i + inward * 2;
  if (luma(data, i) >= luma(data, j)) {
    return;
  }
  for (let c = 0; c < 3; c++) {
    out[i + c] = (data[i + c] ?? 0) * 0.25 + (data[j + c] ?? 0) * 0.75;
    out[i + inward + c] = (data[i + inward + c] ?? 0) * 0.5 + (data[j + c] ?? 0) * 0.5;
  }
}

function nearestInRow(f: Frame, x: number, y: number): number | undefined {
  for (let k = 1; k < f.width; k++) {
    const near = [x - k, x + k].find(n => opaque(f, n, y));
    if (near !== undefined) {
      return near;
    }
  }
  return undefined;
}

/**
 * Takes the eye out of a side view: the front view already draws both eyes, and a figure seen at an angle would show
 * three. In the front half of the head's rows, pixels unlike the most common colour there take that colour.
 */
function withoutEye(f: Frame, painted: Uint8ClampedArray, facesRight: boolean): Uint8ClampedArray {
  const { width: w, height: h } = f;
  const out = new Uint8ClampedArray(painted);
  const rows = Array.from({ length: h }, (_, y) => runs(w, x => opaque(f, x, y)));
  const top = rows.findIndex(r => r.length > 0);
  const bottom = rows.findLastIndex(r => r.length > 0);
  const key = (i: number) => `${painted[i]},${painted[i + 1]},${painted[i + 2]}`;
  const dist = (i: number, j: number) =>
    Math.abs((painted[i] ?? 0) - (painted[j] ?? 0)) +
    Math.abs((painted[i + 1] ?? 0) - (painted[j + 1] ?? 0)) +
    Math.abs((painted[i + 2] ?? 0) - (painted[j + 2] ?? 0));
  for (let y = top; y < top + (bottom - top) * HEAD; y++) {
    const r = mainRun(rows[y] ?? [], (w - 1) / 2);
    if (!r || size(r) < 8) {
      continue;
    }
    const half = Math.ceil(size(r) * FACE);
    const [a, b] = facesRight ? [r.b - half + 1, r.b] : [r.a, r.a + half - 1];
    // the most common colour around: this row and the ones next to it
    const count = new Map<string, { n: number; at: number }>();
    for (let yy = Math.max(top, y - 2); yy <= Math.min(bottom, y + 2); yy++) {
      for (let x = a; x <= b; x++) {
        const i = (yy * w + x) * 4;
        const c = count.get(key(i)) ?? { n: 0, at: i };
        c.n++;
        count.set(key(i), c);
      }
    }
    const common = [...count.values()].reduce((m, c) => (c.n > m.n ? c : m)).at;
    for (let x = a; x <= b; x++) {
      const i = (y * w + x) * 4;
      if (dist(i, common) > UNLIKE) {
        out.set(painted.subarray(common, common + 3), i);
      }
    }
  }
  return out;
}

/** Faces of a cube: outward direction and the four corners, counter-clockwise from outside. */
const FACES = [
  {
    n: [1, 0, 0],
    c: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
  },
  {
    n: [-1, 0, 0],
    c: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
  },
  {
    n: [0, 1, 0],
    c: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
  },
  {
    n: [0, -1, 0],
    c: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  },
  {
    n: [0, 0, 1],
    c: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
  },
  {
    n: [0, 0, -1],
    c: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  },
] as const;

/** Lowest drawn row of a frame's front view, or -1 for an empty frame. */
export function footRow(v: Views): number {
  for (let y = v.front.height - 1; y >= 0; y--) {
    for (let x = 0; x < v.front.width; x++) {
      if (opaque(v.front, x, y)) {
        return y;
      }
    }
  }
  return -1;
}

type Vec3 = readonly [number, number, number];

/** The solid figure of one step. `foot` is the pixel row that stands on the ground (y = 0 is below it). */
export function voxelize(v: Views, foot: number, options: VoxelOptions = { stride: 0 }): VoxelMesh {
  const fig = new Figure(v, options);
  const paints = {
    front: paint(v.front),
    back: paint(v.back),
    left: withoutEye(v.left, paint(v.left), false),
    right: withoutEye(v.right, paint(v.right), true),
  };
  const out = { position: [] as number[], normal: [] as number[], color: [] as number[], index: [] as number[] };
  const { w, h, d } = fig;

  const colourAt = (x: number, y: number, z: number, soft: Vec3): readonly [Uint8ClampedArray, number] => {
    if (fig.paintedBySide(x, y, z)) {
      return soft[0] >= 0 ? [paints.left, (y * d + (d - 1 - z)) * 4] : [paints.right, (y * d + z) * 4];
    }
    return soft[2] >= 0 ? [paints.front, (y * w + x) * 4] : [paints.back, (y * w + (w - 1 - x)) * 4];
  };
  /** The faces of the cube at (x, y, z) that nothing covers. */
  const cube = (x: number, y: number, z: number) => {
    const soft = softNormal(fig, x, y, z);
    const [from, at] = colourAt(x, y, z, soft);
    for (const { n, c } of FACES) {
      // y grows downwards in the drawing and upwards in the figure
      if (fig.has(x + n[0], y - n[1], z + n[2])) {
        continue;
      }
      const base = out.position.length / 3;
      const m = blend(n, soft);
      for (const [cx, cy, cz] of c) {
        out.position.push(x + cx - w / 2, foot - y + cy, z + cz - d / 2);
        out.normal.push(m[0] * 127, m[1] * 127, m[2] * 127, 0);
        out.color.push(from[at] ?? 0, from[at + 1] ?? 0, from[at + 2] ?? 0, 255);
      }
      out.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };

  for (let y = 0; y < h; y++) {
    for (let z = 0; z < d; z++) {
      for (let x = 0; x < w; x++) {
        if (fig.has(x, y, z) && !fig.inside(x, y, z)) {
          cube(x, y, z);
        }
      }
    }
  }
  return {
    position: new Float32Array(out.position),
    normal: new Int8Array(out.normal),
    color: new Uint8Array(out.color),
    index: new Uint32Array(out.index),
  };
}

/** The normal of a cube face, bent towards the rounded body's. */
function blend(face: Vec3, soft: Vec3): Vec3 {
  const x = face[0] * (1 - SOFT_NORMAL) + soft[0] * SOFT_NORMAL;
  const y = face[1] * (1 - SOFT_NORMAL) + soft[1] * SOFT_NORMAL;
  const z = face[2] * (1 - SOFT_NORMAL) + soft[2] * SOFT_NORMAL;
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

/** Away from where the figure is solid around a cube: the direction its rounded surface faces. */
function softNormal(fig: Figure, x: number, y: number, z: number): Vec3 {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  const R = 2;
  for (let dy = -R; dy <= R; dy++) {
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        if (fig.has(x + dx, y + dy, z + dz)) {
          nx -= dx;
          ny += dy;
          nz -= dz;
        }
      }
    }
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}
