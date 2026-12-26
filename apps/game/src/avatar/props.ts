// What a character carries: things in the hands and on the back. Drawn into the sheet they are flat patches on the
// body, and a solid made from the whole drawing grows a bulge there. The generator of rpg.actor keeps every such thing
// as a sheet of its own (core sprites.ts), complete in all four views, so it can be taken off the body and built as its
// own solid (voxel.ts): its front view gives its width in every row, its side view the depth.
import type { Frame, Views } from './sheet.ts';

type PropKind = 'hand' | 'back';

export interface Prop {
  kind: PropKind;
  views: Views;
}

/** Colours this close (per channel) are the same pixel; recoloured layers are rounded a little differently. */
const SAME = 10;
/** Less of a thing than this seen in the sheet means that the sheet was changed after the layers were saved. */
const SEEN = 0.3;
/** Behind the middle by this share of the frame begins what is worn on the back; straps before it stay on the body. */
export const BACK_FROM = 0.1;

const NAMES = ['front', 'left', 'right', 'back'] as const;

const at = (f: Frame, x: number, y: number): number => (y * f.width + x) * 4;
const filled = (f: Frame, i: number): boolean => f.data[i + 3] === 255;

function sameColour(a: Frame, b: Frame, i: number): boolean {
  return [0, 1, 2].every(c => Math.abs((a.data[i + c] ?? 0) - (b.data[i + c] ?? 0)) <= SAME);
}

/** How much of a thing shows in the views, 0 to 1. */
function seen(v: Views, p: Views): number {
  let all = 0;
  let shown = 0;
  for (const n of NAMES) {
    for (let i = 0; i < p[n].data.length; i += 4) {
      if (filled(p[n], i)) {
        all++;
        shown += filled(v[n], i) && sameColour(v[n], p[n], i) ? 1 : 0;
      }
    }
  }
  return all > 0 ? shown / all : 0;
}

/** Whether a pixel of a thing comes off the body: all of a held one, and what is behind the middle of a worn one. */
function comesOff(kind: PropKind, view: (typeof NAMES)[number], x: number, w: number): boolean {
  if (kind === 'hand' || view === 'front' || view === 'back') {
    return true;
  }
  const forward = view === 'right' ? x - w / 2 : w / 2 - x;
  return forward < -w * BACK_FROM;
}

/**
 * The views without the things, and those of the things that are really in them. What a thing covered is drawn as the
 * same spot on the other side of the body, which the other half of the view (or the other side view) shows.
 */
export function takeOff(v: Views, props: readonly Prop[]): { body: Views; props: Prop[] } {
  const real = props.filter(p => p.views.front.data.length === v.front.data.length && seen(v, p.views) >= SEEN);
  if (real.length === 0) {
    return { body: v, props: real };
  }
  const covered = Object.fromEntries(NAMES.map(n => [n, new Uint8Array(v[n].width * v[n].height)])) as Record<
    (typeof NAMES)[number],
    Uint8Array
  >;
  for (const { kind, views } of real) {
    for (const n of NAMES) {
      const f = views[n];
      for (let i = 0; i < covered[n].length; i++) {
        if (filled(f, i * 4) && sameColour(f, v[n], i * 4) && comesOff(kind, n, i % f.width, f.width)) {
          covered[n][i] = 1;
        }
      }
    }
  }
  const mirror = { front: 'front', back: 'back', left: 'right', right: 'left' } as const;
  const uncover = (n: (typeof NAMES)[number]): Frame => {
    const f = v[n];
    const other = v[mirror[n]];
    const data = new Uint8ClampedArray(f.data);
    for (let y = 0; y < f.height; y++) {
      for (let x = 0; x < f.width; x++) {
        const i = at(f, x, y);
        if (!covered[n][i / 4]) {
          continue;
        }
        const j = at(other, other.width - 1 - x, y);
        if (covered[mirror[n]][j / 4]) {
          const near = inside(f, covered[n], x, y);
          data.set(near === null ? CLEAR : f.data.subarray(near, near + 4), i);
        } else {
          data.set(other.data.subarray(j, j + 4), i);
        }
      }
    }
    return { width: f.width, height: f.height, data };
  };
  return {
    body: { front: uncover('front'), left: uncover('left'), right: uncover('right'), back: uncover('back') },
    props: real,
  };
}

const CLEAR = [0, 0, 0, 0];

/** The nearest pixel of the body in the row if the body goes on at both sides of x, else null. */
function inside(f: Frame, covered: Uint8Array, x: number, y: number): number | null {
  const find = (step: 1 | -1): number | null => {
    for (let k = x + step; k >= 0 && k < f.width; k += step) {
      const i = at(f, k, y);
      if (filled(f, i) && !covered[i / 4]) {
        return k;
      }
    }
    return null;
  };
  const a = find(-1);
  const b = find(1);
  return a === null || b === null ? null : at(f, x - a <= b - x ? a : b, y);
}
