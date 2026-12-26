// The arms of a character, found in the outline of its front and back views. An arm hangs beside the body, and the
// drawing does not say where the one ends and the other begins: sliced with the body, a pair of arms makes it a wide
// flat disc, and a hand drawn a pixel away from the hip floats beside it. So each arm is cut off the body and built as
// one round limb from the shoulder to the hand.
import { distance, mainRun, mean, mid, opaque, type Piece, type Run, runs, size } from './rows.ts';
import type { Views } from './sheet.ts';

/** Where an arm ends, the outline steps in by at least this much (px) within STEP_ROWS rows. */
const STEP = 3;
const STEP_ROWS = 2;
/** Hands end above this share of the rows below the head; a lifted foot makes a step in the outline too. */
const LOWEST = 0.75;
/** An arm is at least this many rows long. */
const SHORTEST = 5;
/** An arm is at most this wide, as a share of the body between the arms; what is wider is a cloak or a skirt. */
const WIDEST = 0.6;
/** An arm reaches this far into the body where the drawing has no gap between them (px). */
const OVERLAP = 3;
/** Thinnest arm (px). */
const THIN = 4;
/** The hand is this many rows at the end of the arm, and its colour in the side view is at most this far off. */
const HAND = 4;
const HAND_COLOUR = 40 ** 2 * 3;

export interface Arm {
  /** The first and last row. */
  from: number;
  to: number;
  /** The arm in one of its rows; null where nothing is drawn. */
  piece(y: number): Piece | null;
  /** Whether a pixel of the front view is the arm's and not the body's. */
  covers(x: number, y: number): boolean;
}

const middle = (list: readonly number[]): number => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;

/** The arms between the rows `neck` and `bottom` of a figure: none, one or two. */
export function findArms(v: Views, neck: number, bottom: number): Arm[] {
  return [findArm(v, neck, bottom, false), findArm(v, neck, bottom, true)].filter(a => a !== null);
}

/** The arm at the low end of the rows, or with `flip` the one at the high end: x is then counted from there. */
function findArm(v: Views, neck: number, bottom: number, flip: boolean): Arm | null {
  const { front, back } = v;
  const w = front.width;
  const at = (x: number) => (flip ? w - 1 - x : x);
  const rows = Array.from({ length: front.height }, (_, y) =>
    runs(w, x => opaque(front, at(x), y) || opaque(back, w - 1 - at(x), y)),
  );
  const outer = (y: number) => rows[y]?.[0]?.a ?? w;
  const body = (y: number) => mainRun(rows[y] ?? [], (w - 1) / 2);

  // the hand is where the outline steps in the most
  let to = -1;
  let most = STEP - 1;
  for (let y = neck + SHORTEST; y <= neck + (bottom - neck) * LOWEST; y++) {
    const step = outer(y + STEP_ROWS) - outer(y);
    if (step > most) {
      most = step;
      to = y;
    }
  }
  if (to < 0) {
    return null;
  }
  // and goes on to its last row outside of the body below it
  const below = outer(to + STEP_ROWS);
  while (to < bottom && outer(to + 1) < below - 1) {
    to++;
  }
  // the body's side: next to the gap where there is one, else that of the body below the hand
  const gaps: number[] = [];
  for (let y = neck; y <= to; y++) {
    const b = body(y);
    if (b && b.a > outer(y)) {
      gaps.push(b.a);
    }
  }
  const side = gaps.length > 0 ? middle(gaps) : below;
  let from = to;
  while (from > neck && outer(from - 1) < side - 1) {
    from--;
  }
  const lines = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const width = middle(lines.map(y => side - outer(y)));
  const opposite = Math.max(...lines.map(y => rows[y]?.at(-1)?.b ?? 0));
  if (lines.length < SHORTEST || width < 2 || width > (opposite - side - width) * WIDEST) {
    return null;
  }

  const drawn = (y: number): Run | null => {
    const r = y >= from && y <= to ? rows[y]?.[0] : undefined;
    if (!r || r.a >= side) {
      return null;
    }
    return r.b < side ? r : { a: r.a, b: side - 1 + OVERLAP };
  };
  const shoulder = depthAt(v, from);
  const hand = handDepth(v, flip, lines.slice(-HAND), drawn) ?? depthAt(v, to);
  const thick = Math.max(THIN, width + 1);
  return {
    from,
    to,
    piece(y) {
      const r = drawn(y);
      if (!r) {
        return null;
      }
      const z = shoulder + ((hand - shoulder) * (y - from)) / Math.max(1, to - from);
      // the end of the arm is round
      const round = y === to && lines.length > THIN ? thick - 2 : thick;
      return {
        x: flip ? { a: at(r.b), b: at(r.a) } : r,
        z: { a: z - (round - 1) / 2, b: z + (round - 1) / 2 },
      };
    },
    covers: (x, y) => y >= from && y <= to && at(x) < side,
  };
}

/** The middle of the figure's side views in a row. */
function depthAt({ left, right }: Views, y: number): number {
  const d = left.width;
  const r = mainRun(
    runs(d, z => opaque(right, z, y) || opaque(left, d - 1 - z, y)),
    (d - 1) / 2,
  );
  return r ? mid(r) : (d - 1) / 2;
}

/** How far forward the hand is: the middle of its colour in the view of its side. Null if that does not show it. */
function handDepth(
  { front, left, right }: Views,
  flip: boolean,
  lines: readonly number[],
  drawn: (y: number) => Run | null,
): number | null {
  // the arm at the low end of the front view is the character's right one
  const view = flip ? left : right;
  const found: number[] = [];
  for (const y of lines) {
    const r = drawn(y);
    // without the outline
    const inner = r && size(r) >= 4 ? { a: r.a + 1, b: Math.min(r.b, r.a + size(r) - 2) } : r;
    const colour = inner ? mean({ f: front, flip }, inner, y) : null;
    const alike = runs(view.width, z => {
      const x = flip ? view.width - 1 - z : z;
      const c = mean({ f: view, flip: false }, { a: x, b: x }, y);
      return c !== null && colour !== null && distance(c, colour) < HAND_COLOUR;
    });
    // in a stride the tip of the other hand shows too
    const [largest] = alike.sort((p, q) => size(q) - size(p));
    if (largest) {
      found.push(mid(largest));
    }
  }
  return found.length >= HAND / 2 ? middle(found) : null;
}
