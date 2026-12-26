// The colours of a character's views, made fit for a solid figure.
import { mainRun, opaque, type Run, runs, size } from './rows.ts';
import type { Frame } from './sheet.ts';
import { HEAD } from './solid.ts';

const FACE = 0.55;

/** Colours further apart than this (sum over the channels) are not the same skin or hair. */
const UNLIKE = 90;

/** An eye with its brow has at most this many pixels; what is larger, or goes on behind the face, is hair or a mask. */
const EYE = 26;

/**
 * Colours of a view with the drawn outline taken off: sprites have a dark rim where their flat picture ends, which on a
 * solid figure would run down the middle of its cheeks. Rim pixels take most of the colour next to them, and empty
 * pixels the nearest one in their row, so a face just outside the drawing still finds a colour.
 */
export function paint(f: Frame): Uint8ClampedArray {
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
 * three. In the front half of the head's rows, small spots unlike the most common colour there take that colour.
 */
export function withoutEye(f: Frame, painted: Uint8ClampedArray, facesRight: boolean): Uint8ClampedArray {
  const { width: w, height: h } = f;
  const out = new Uint8ClampedArray(painted);
  const rows = Array.from({ length: h }, (_, y) => runs(w, x => opaque(f, x, y)));
  const top = rows.findIndex(r => r.length > 0);
  const bottom = rows.findLastIndex(r => r.length > 0);
  const dist = (i: number, j: number) =>
    [0, 1, 2].reduce((sum, c) => sum + Math.abs((painted[i + c] ?? 0) - (painted[j + c] ?? 0)), 0);
  /** Pixels unlike the rest of the face, with the pixel (its first byte) whose colour they would take. */
  const unlike = new Map<number, number>();
  /** Those at the back edge of the face, where the hair begins. */
  const edge = new Set<number>();
  for (let y = top; y < top + (bottom - top) * HEAD; y++) {
    const r = mainRun(rows[y] ?? [], (w - 1) / 2);
    if (!r || size(r) < 8) {
      continue;
    }
    const half = Math.ceil(size(r) * FACE);
    const [a, b] = facesRight ? [r.b - half + 1, r.b] : [r.a, r.a + half - 1];
    const common = commonColour(painted, w, { a, b }, Math.max(top, y - 2), Math.min(bottom, y + 2));
    for (let x = a; x <= b; x++) {
      if (dist((y * w + x) * 4, common) > UNLIKE) {
        unlike.set(y * w + x, common);
        if (x === (facesRight ? a : b)) {
          edge.add(y * w + x);
        }
      }
    }
  }
  const eyes = spots(unlike, w).filter(spot => spot.length <= EYE && !spot.some(p => edge.has(p)));
  for (const p of eyes.flat()) {
    const common = unlike.get(p) ?? 0;
    out.set(painted.subarray(common, common + 3), p * 4);
  }
  return out;
}

/** The first byte of a pixel with the most common colour of columns `r` in the rows from `top` to `bottom`. */
function commonColour(data: Uint8ClampedArray, w: number, r: Run, top: number, bottom: number): number {
  const count = new Map<string, { n: number; at: number }>();
  for (let y = top; y <= bottom; y++) {
    for (let x = r.a; x <= r.b; x++) {
      const at = (y * w + x) * 4;
      const key = `${data[at]},${data[at + 1]},${data[at + 2]}`;
      const c = count.get(key) ?? { n: 0, at };
      c.n++;
      count.set(key, c);
    }
  }
  return [...count.values()].reduce((m, c) => (c.n > m.n ? c : m)).at;
}

/** Groups of pixels that touch each other. */
function spots(pixels: ReadonlyMap<number, unknown>, w: number): number[][] {
  const seen = new Set<number>();
  const out: number[][] = [];
  for (const start of pixels.keys()) {
    if (seen.has(start)) {
      continue;
    }
    seen.add(start);
    const spot = [start];
    // grows while it is read
    for (const p of spot) {
      for (const near of [p - 1, p + 1, p - w, p + w]) {
        if (pixels.has(near) && !seen.has(near)) {
          seen.add(near);
          spot.push(near);
        }
      }
    }
    out.push(spot);
  }
  return out;
}
