// The solid of a character: which cubes its four drawn views fill.
//
// Every pixel row becomes a slice. Its width comes from the front and back views, its depth from the side views, and
// the slice is the rounded shape that fits both. The front view paints the faces that look forward, the side views the
// faces that look sideways, the back view the rest. Local axes: +z is forward, +y up, +x the character's left (the
// right side of its front view); one unit is one pixel, the origin is between the feet.
//
// Two things do not fit that rule and are built apart: what the character carries (props.ts), and what sticks out of
// the head (a bun, horns, long ears), which would stretch the whole slice of the head to its length.
import { type Arm, findArms } from './arms.ts';
import { BACK_FROM, type Prop } from './props.ts';
import {
  around,
  clip,
  distance,
  drawnAt,
  fuller,
  locate,
  mainRun,
  mean,
  mid,
  opaque,
  type Piece,
  type Rgb,
  type Run,
  runs,
  size,
} from './rows.ts';
import type { Views } from './sheet.ts';

/** Roundness of a slice: 2 is an ellipse, larger is boxier. */
const ROUNDNESS = 2.7;

const BOX = 8;

/** Below 1, the front and back drawings reach further around the figure than halfway to its sides. */
const FACING_BIAS = 0.8;

/** The same between the arms, which hide the sides: what is drawn on the chest would show again around its corner. */
const CHEST_BIAS = 0.3;

/** Rows in this lower part of the figure can show two legs. */
const LEGS = 0.34;

/** The head is this upper part of the figure, and its face this front part of a side view. */
export const HEAD = 0.5;

/** A run of pixels apart from the body (a held item, a tail) is at most this thick across (px). */
const LOOSE_DEPTH = 4;

/** What reaches further out of the head than its other rows by this much (px) is a lump on it. */
const LUMP = 3;

/** The drawing of a swinging arm in the side view is at most this far off its place in the figure (px). */
const SWING = 3;

/** In a stride the legs are drawn as one where they touch; they are two if that is this much deeper than the body. */
const APART = 1.15;

/** Something on the back that is wider than this share of the frame is a pair of wings: flat. */
const WINGS = 0.6;

/** A part of a held thing at most this wide (px), next to a wider one, is its handle: as thin as it is wide. */
const HANDLE = 2;

/** Cubes of a thing on the back over the body under it. */
const LAYER = 2;

/** A held thing moves forward at most this far (px), until this share of it shows. */
const REACH = 9;

const SHOWN = 0.75;

/** Fewer cubes than this without a connection to the figure are left out: in the drawing they touch it, here they float. */
const CRUMB = 24;

/** Rows whose edges are this close (px) belong to one smooth shape; a hat's brim or a belt stays a step. */
const SAME_SHAPE = 3;

/** What fills a cube: nothing, or a cube painted by the front and back views, or by the side views. */
const EMPTY = 0;

const FACING = 1;

const SIDE = 2;

/** Cubes of the first prop; the next one's are one more. */
const PROP = 3;

export interface VoxelOptions {
  /** Which leg is in front in this step of the walk: 1 the left, -1 the right, 0 neither. */
  stride: -1 | 0 | 1;
  /** Things in the hands and on the back, with their own views of this step. */
  props?: readonly Prop[];
}

/**
 * The pieces of one row of a thing. Where it shows several parts (the wood and the string of a bow), those of the same
 * colour belong together; putting each with each would make parts that are not there.
 */
function pairs(
  xs: readonly Run[],
  zs: readonly Run[],
  worn: boolean,
  colourX: (r: Run) => Rgb | null,
  colourZ: (r: Run) => Rgb | null,
): Piece[] {
  const nearest = (list: readonly Run[], of: (r: Run) => Rgb | null, c: Rgb | null) =>
    list.reduce((m, r) => (distance(of(r), c) < distance(of(m), c) ? r : m));
  if (xs.length === 0 || zs.length === 0) {
    return [];
  }
  const out =
    xs.length >= zs.length
      ? xs.map(x => ({ x, z: nearest(zs, colourZ, colourX(x)) }))
      : zs.map(z => ({ x: nearest(xs, colourX, colourZ(z)), z }));
  const wide = Math.max(...xs.map(size));
  return worn
    ? out
    : out.map(({ x, z }) => ({
        x,
        z: size(x) <= HANDLE && wide > HANDLE * 2 && size(z) > HANDLE ? around(mid(z), HANDLE) : z,
      }));
}

/** Calls back for every cube of a slice's piece, and whether its rounded surface turns to the front or back there. */
function each(
  { x, z }: Piece,
  roundness: number,
  bias: number,
  cube: (x: number, z: number, facing: boolean) => void,
): void {
  const rx = size(x) / 2;
  const rz = size(z) / 2;
  // thin pieces stay square: rounding would leave a single row of cubes
  const p = Math.min(rx, rz) < 2 ? BOX : roundness;
  for (let k = Math.round(z.a); k <= Math.round(z.b); k++) {
    const v = Math.abs(k - mid(z)) / rz;
    for (let i = Math.round(x.a); i <= Math.round(x.b); i++) {
      const u = Math.abs(i - mid(x)) / rx;
      if (u ** p + v ** p <= 1) {
        // painted by the view its rounded surface turns to, so a face seen at an angle does not mix two drawings
        cube(i, k, v ** (p - 1) / rz >= (u ** (p - 1) / rx) * bias);
      }
    }
  }
}

/** The slices of a figure as an occupancy grid. */
export class Figure {
  public readonly w: number;
  public readonly h: number;
  /** Depth of the grid: the width of the side views. */
  public readonly d: number;
  public readonly cells: Uint8Array;
  private readonly v: Views;
  /** The body's outline per row, smoothed over its neighbours. */
  private readonly body: { x: Run | undefined; z: Run | undefined }[] = [];
  /** The runs of `body` as they are drawn, with what sticks out. */
  private readonly drawn: { x: Run | undefined; z: Run | undefined }[] = [];
  /** The first row below the head. */
  private readonly neck: number;
  private readonly arms: readonly Arm[] = [];
  /** How far the body reaches to the back and the front between the arms; null if none were found. */
  private readonly chest: Run | null = null;
  private readonly lumps = new Map<number, Piece[]>();
  /** How far each prop was moved forward from where its side view has it. */
  private readonly moved: number[] = [];

  public constructor(v: Views, options: VoxelOptions, props: readonly Prop[]) {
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
    this.neck = Math.round(top + (bottom - top) * HEAD);
    this.arms = findArms(v, this.neck, bottom);
    this.chest = this.usualDepth(top, bottom);
    for (let y = 0; y < this.h; y++) {
      this.drawn.push(this.bodyAt(y));
      this.body.push({ ...this.drawn[y] } as (typeof this.body)[number]);
    }
    this.takeLumps(top, this.neck);
    for (let y = top; y <= bottom; y++) {
      const legs = y > bottom - (bottom - top + 1) * LEGS;
      for (const p of this.pieces(y, legs ? options.stride : null)) {
        this.fill(y, p);
      }
      for (const arm of this.arms) {
        const p = arm.piece(y);
        if (p) {
          // painted by the front and back views only: the side view shows it at a slightly different depth, and would
          // put the colours of the hip on the hand
          this.fill(y, p, 0);
        }
      }
    }
    this.dropCrumbs();
    for (const [k, p] of props.entries()) {
      this.carry(p, PROP + k);
    }
  }

  /** Empties small groups of cubes that touch nothing else, not even by a corner. */
  private dropCrumbs(): void {
    const seen = new Uint8Array(this.cells.length);
    for (let start = 0; start < this.cells.length; start++) {
      if (seen[start] || this.cells[start] === EMPTY) {
        continue;
      }
      seen[start] = 1;
      const group = [start];
      // grows while it is read
      for (const c of group) {
        this.around(c, n => {
          if (!seen[n]) {
            seen[n] = 1;
            group.push(n);
          }
        });
      }
      if (group.length < CRUMB) {
        for (const c of group) {
          this.cells[c] = EMPTY;
        }
      }
    }
  }

  /** Calls back for the filled cells next to a cell, corners included. */
  private around(c: number, near: (cell: number) => void): void {
    const x = c % this.w;
    const z = Math.floor(c / this.w) % this.d;
    const y = Math.floor(c / this.w / this.d);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (this.has(x + dx, y + dy, z + dz)) {
            near(this.cell(x + dx, y + dy, z + dz));
          }
        }
      }
    }
  }

  /**
   * Cuts what sticks out of the head off its rows. A lump is as thick as it is high or long, whichever is less: the
   * side view does not tell how wide a bun is.
   */
  private takeLumps(top: number, bottom: number): void {
    const rows = this.body.slice(top, bottom).filter((r): r is Piece => r.x !== undefined && r.z !== undefined);
    if (rows.length === 0) {
      return;
    }
    const middle = (of: (p: Piece) => number) => rows.map(of).sort((a, b) => a - b)[rows.length >> 1] ?? 0;
    const x = { a: middle(r => r.x.a), b: middle(r => r.x.b) };
    const z = { a: middle(r => r.z.a), b: middle(r => r.z.b) };
    // a brim is wide in both directions, and no lump
    const slim = (r: Run, usual: Run) => size(r) <= size(usual) + LUMP;
    const sides: { out: (r: Piece) => number; cut: (r: Piece) => Run; axis: 'x' | 'z' }[] = [
      { axis: 'z', out: r => (slim(r.x, x) ? z.a - r.z.a : 0), cut: r => ({ a: r.z.a, b: z.a + 1 }) },
      { axis: 'x', out: r => (slim(r.z, z) ? x.a - r.x.a : 0), cut: r => ({ a: r.x.a, b: x.a + 1 }) },
      { axis: 'x', out: r => (slim(r.z, z) ? r.x.b - x.b : 0), cut: r => ({ a: x.b - 1, b: r.x.b }) },
    ];
    const at = (y: number): Piece | null => {
      const r = this.drawn[y];
      return y >= top && y < bottom && r?.x && r.z ? { x: r.x, z: r.z } : null;
    };
    for (const { out, cut, axis } of sides) {
      const sticks = runs(this.h, y => {
        const r = at(y);
        return r !== null && out(r) > LUMP;
      });
      for (const { a, b } of sticks) {
        const rowsOf = Array.from({ length: b - a + 1 }, (_, i) => at(a + i) as Piece);
        const thick = Math.max(3, Math.min(b - a + 1, Math.max(...rowsOf.map(out))));
        rowsOf.forEach((r, i) => {
          const y = a + i;
          const run = cut(r);
          const across = around(mid(axis === 'x' ? z : r.x), thick);
          this.lumps.set(y, [
            ...(this.lumps.get(y) ?? []),
            axis === 'x' ? { x: run, z: across } : { x: across, z: run },
          ]);
          const body = this.body[y] as Piece;
          const start = axis === 'z' || run.a === r.x.a;
          body[axis] = start ? { a: run.b - 1, b: body[axis].b } : { a: body[axis].a, b: run.a + 1 };
        });
      }
    }
  }

  /** Builds a thing from its own views: in each row, its runs from the front with those from the side. */
  private carry({ kind, views }: Prop, value: number): void {
    const back = kind === 'back';
    const front = fuller({ f: views.front, flip: false }, { f: views.back, flip: true });
    const side = fuller({ f: views.right, flip: false }, { f: views.left, flip: true });
    const xOf = (y: number) => runs(this.w, x => drawnAt(front, x, y));
    // what is on the back begins behind the middle: the straps before it are painted on the body
    const zOf = (y: number) => runs(this.d, z => (!back || z < this.d * (0.5 - BACK_FROM)) && drawnAt(side, z, y));
    let a = this.w;
    let b = 0;
    for (let y = 0; y < this.h; y++) {
      for (const r of xOf(y)) {
        a = Math.min(a, r.a);
        b = Math.max(b, r.b);
      }
    }
    const flat = back && b - a + 1 > this.w * WINGS;
    const spine = Math.min(...this.body.slice(this.h >> 1).map(r => r.z?.a ?? this.d));
    const cubes: [x: number, y: number, z: number][] = [];
    for (let y = 0; y < this.h; y++) {
      const zs = flat ? [{ a: spine - 1, b: spine }] : zOf(y);
      for (const p of pairs(
        xOf(y),
        zs,
        back,
        r => mean(front, r, y),
        r => mean(side, r, y),
      )) {
        each(p, back ? ROUNDNESS : BOX, FACING_BIAS, (x, z) => cubes.push([x, y, z]));
      }
    }
    if (back) {
      this.wear(cubes, value);
    } else {
      this.hold(cubes, value);
    }
  }

  /**
   * Things on the back go where nothing is yet. The body bulges more than it was drawn, so what lies on it (a cape)
   * gets a layer over the bulge.
   */
  private wear(cubes: readonly (readonly [number, number, number])[], value: number): void {
    const reach = new Map<number, number>();
    for (const [x, y, z] of cubes) {
      const c = this.cell(x, y, 0);
      reach.set(c, Math.max(reach.get(c) ?? 0, z));
    }
    for (const [x, y, z] of cubes) {
      this.put(x, y, z, value);
    }
    for (const [c, z] of reach) {
      const x = c % this.w;
      const y = Math.floor(c / this.w / this.d);
      const skin = Array.from({ length: this.d }, (_, k) => k).find(k => this.isBody(x, y, k));
      if (skin !== undefined && z >= skin - 1) {
        for (let k = 1; k <= LAYER; k++) {
          this.put(x, y, skin - k, value);
        }
      }
    }
  }

  /**
   * A thing in the hand is drawn over the body from the front, but its place in the side view can be inside the rounded
   * body: it moves forward until most of it shows.
   */
  private hold(cubes: readonly (readonly [number, number, number])[], value: number): void {
    const face = new Map<number, { x: number; y: number; z: number }>();
    for (const [x, y, z] of cubes) {
      const c = this.cell(x, y, 0);
      face.set(c, { x, y, z: Math.max(face.get(c)?.z ?? 0, z) });
    }
    const spots = [...face.values()].map(({ x, y, z }) => {
      let skin = this.d - 1;
      while (skin >= 0 && !this.isBody(x, y, skin)) {
        skin--;
      }
      // how far it is from showing by a cube
      return skin < 0 ? 0 : Math.max(0, skin + 1 - z);
    });
    spots.sort((a, b) => a - b);
    const push = Math.min(REACH, spots[Math.floor(spots.length * SHOWN)] ?? 0);
    this.moved[value - PROP] = push;
    for (const [x, y, z] of cubes) {
      if (z + push < this.d) {
        this.cells[this.cell(x, y, z + push)] = value;
      }
    }
  }

  private put(x: number, y: number, z: number, value: number): void {
    if (z >= 0 && !this.has(x, y, z)) {
      this.cells[this.cell(x, y, z)] = value;
    }
  }

  private isBody(x: number, y: number, z: number): boolean {
    const c = this.cells[this.cell(x, y, z)];
    return c === FACING || c === SIDE;
  }

  /** The figure's width in row y without its arms: what the front or the back view shows. */
  private xRuns(y: number): Run[] {
    const { front, back } = this.v;
    const drawn = (x: number) => opaque(front, x, y) || opaque(back, back.width - 1 - x, y);
    return runs(this.w, x => drawn(x) && !this.arms.some(a => a.covers(x, y)));
  }

  /**
   * The figure's depth in row y, z growing forward: the right view looks to +z, the left view to -z. A swinging arm
   * sticks out of the body there, and is left out.
   */
  private zRuns(y: number): Run[] {
    const { left, right } = this.v;
    const { chest } = this;
    const swings = chest ? this.arms.flatMap(a => a.piece(y)?.z ?? []) : [];
    const arm = (z: number) =>
      chest !== null && (z < chest.a - 1 || z > chest.b + 1) && swings.some(r => z >= r.a - SWING && z <= r.b + SWING);
    return runs(this.d, z => (opaque(right, z, y) || opaque(left, left.width - 1 - z, y)) && !arm(z));
  }

  private usualDepth(top: number, bottom: number): Run | null {
    if (this.arms.length === 0) {
      return null;
    }
    const lines = Array.from({ length: bottom - top + 1 }, (_, i) => top + i);
    const depths = lines
      .filter(y => this.arms.some(a => a.from <= y && y <= a.to))
      .flatMap(y => mainRun(this.zRuns(y), (this.d - 1) / 2) ?? []);
    const middle = (of: (r: Run) => number) => depths.map(of).sort((a, b) => a - b)[depths.length >> 1] ?? 0;
    return { a: middle(r => r.a), b: middle(r => r.b) };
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
    const drawn = this.drawn[y];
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
    const out: Piece[] = [{ x: this.smooth('x', y, x), z: this.smooth('z', y, z) }, ...(this.lumps.get(y) ?? [])];
    const { front, back, left, right } = this.v;
    for (const r of xs) {
      if (r.a !== drawn?.x?.a) {
        const similar = stride !== null && size(r) >= size(x) * 0.6;
        const c = mean({ f: front, flip: false }, r, y);
        // the tips of ears and horns belong to the middle of the head
        const at =
          y < this.neck
            ? mid(z)
            : locate(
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
      if (r.a !== drawn?.z?.a) {
        const c = mean({ f: right, flip: false }, r, y);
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
    if (stride === 0 || xs.length > 2) {
      return null;
    }
    const [back, front] = this.feet(zs);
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

  /** The depths of the leg behind and the one in front; empty if the side views do not show two. */
  private feet(zs: readonly Run[]): readonly Run[] {
    const [one] = zs;
    if (zs.length === 1 && one && this.chest && size(one) >= size(this.chest) * APART) {
      const m = Math.round(mid(one));
      return [
        { a: one.a, b: m },
        { a: m, b: one.b },
      ];
    }
    return zs.length === 2 ? zs : [];
  }

  private fill(
    y: number,
    piece: Piece,
    bias = this.arms.some(a => a.from <= y && y <= a.to) ? CHEST_BIAS : FACING_BIAS,
  ): void {
    each(piece, ROUNDNESS, bias, (x, z, facing) => {
      this.cells[this.cell(x, y, z)] = facing ? FACING : SIDE;
    });
  }

  private cell(x: number, y: number, z: number): number {
    return (y * this.d + z) * this.w + x;
  }

  public has(x: number, y: number, z: number): boolean {
    return (
      x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d && this.cells[this.cell(x, y, z)] !== EMPTY
    );
  }

  public paintedBySide(x: number, y: number, z: number): boolean {
    return this.cells[this.cell(x, y, z)] === SIDE;
  }

  public movedBy(prop: number): number {
    return this.moved[prop] ?? 0;
  }

  /** The number of the prop a cube belongs to, or -1 for the body. */
  public propAt(x: number, y: number, z: number): number {
    return (this.cells[this.cell(x, y, z)] ?? 0) - PROP;
  }
}
