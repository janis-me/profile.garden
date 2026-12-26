// Reading the drawn views of a character row by row: where a row is drawn, and in which colours.
import type { Frame } from './sheet.ts';

export interface Run {
  a: number;
  b: number;
}

/** An axis-aligned rounded piece of a slice. */
export interface Piece {
  x: Run;
  z: Run;
}

export const opaque = (f: Frame, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < f.width && y < f.height && f.data[(y * f.width + x) * 4 + 3] === 255;

/** Runs of set cells in [0, n). */
export function runs(n: number, set: (i: number) => boolean): Run[] {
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

export const size = (r: Run): number => r.b - r.a + 1;

export const mid = (r: Run): number => (r.a + r.b) / 2;

export const around = (at: number, thick: number): Run => ({
  a: Math.round(at - (thick - 1) / 2),
  b: Math.round(at - (thick - 1) / 2) + thick - 1,
});

export const clip = (r: Run, n: number): Run => ({ a: Math.max(0, r.a), b: Math.min(n - 1, r.b) });

/** The body's run: the widest one, preferring those over the middle. */
export function mainRun(list: readonly Run[], centre: number): Run | undefined {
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

/** A view that may be looked at mirrored: the back view in the front view's columns, the left one in the right one's. */
export interface Look {
  f: Frame;
  flip: boolean;
}

export const column = ({ f, flip }: Look, i: number): number => (flip ? f.width - 1 - i : i);

export const drawnAt = (l: Look, i: number, y: number): boolean => opaque(l.f, column(l, i), y);

/** The one of two looks at the same thing that shows more of it. */
export function fuller(a: Look, b: Look): Look {
  const area = ({ f }: Look) => f.data.reduce((n, v, i) => (i % 4 === 3 && v === 255 ? n + 1 : n), 0);
  return area(b) > area(a) ? b : a;
}

export type Rgb = readonly [number, number, number];

export const distance = (a: Rgb | null, b: Rgb | null): number =>
  a && b ? (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 : 0;

export function mean(l: Look, r: Run, y: number): Rgb | null {
  const { f } = l;
  let n = 0;
  const s: [number, number, number] = [0, 0, 0];
  for (let k = r.a; k <= r.b; k++) {
    const x = column(l, k);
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
export function locate(
  views: readonly { f: Frame; flip: boolean }[],
  y: number,
  c: Rgb | null,
  fallback: number,
): number {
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
