// Layer "gardens": the layout of each plot's garden, a stand-in for player customization until plots get real content.
// Chosen per plot cell from a hash, so it needs no baked data. Layouts are written in plot-local metres: u across the
// plot (the gate is at u = CELL / 2) and v from the gate side (0) to the back (CELL). A layout's ground (paths, beds,
// patios) is painted by the plot terraces in city.ts; its props come from features/gardens.ts.
import { CELL, hash01, hash32 } from '@profile-garden/core';
import { clamp01, pickWeighted } from './math.ts';
import { SURF } from './surfaces.ts';

export const GARDEN = { COTTAGE: 0, KITCHEN: 1, ORCHARD: 2, PATIO: 3, ROCKERY: 4, MEADOW: 5 } as const;

/** A painted rectangle in plot-local metres: u0, v0, u1, v1, surface. */
type Rect = readonly [number, number, number, number, number];

interface GardenStyle {
  readonly name: string;
  readonly weight: number;
  readonly ground: readonly Rect[];
}

/** The path from the gate; every style except the meadow has one. */
const PATH_U0 = 7.3;
const PATH_U1 = 8.7;
/** Paths start outside the cell, so their rounded corners do not narrow the gate. */
const PATH_V0 = -1;

/** Indexed by the values of GARDEN. */
export const GARDEN_STYLES: readonly GardenStyle[] = [
  {
    name: 'cottage',
    weight: 3,
    ground: [
      [PATH_U0, PATH_V0, PATH_U1, 12, SURF.DIRT],
      [4.2, 2, 6.6, 9.6, SURF.PLOWED],
      [9.4, 2, 11.8, 9.6, SURF.PLOWED],
    ],
  },
  {
    name: 'kitchen',
    weight: 2,
    ground: [
      [PATH_U0, PATH_V0, PATH_U1, 13, SURF.DIRT],
      [2, 3, 6.5, 11.6, SURF.PLOWED],
      [9.5, 3, 14, 11.6, SURF.PLOWED],
    ],
  },
  { name: 'orchard', weight: 2, ground: [[PATH_U0, PATH_V0, PATH_U1, 4, SURF.DIRT]] },
  {
    name: 'patio',
    weight: 2,
    ground: [
      [PATH_U0, PATH_V0, PATH_U1, 9.5, SURF.DIRT],
      [4, 9.5, 12, 14.4, SURF.PAVED],
      [1.4, 3, 3, 14.4, SURF.PLOWED],
      [13, 3, 14.6, 14.4, SURF.PLOWED],
    ],
  },
  {
    name: 'rockery',
    weight: 1.5,
    ground: [
      [PATH_U0, PATH_V0, PATH_U1, 6, SURF.DIRT],
      [5.4, 6, 10.6, 11.2, SURF.DIRT],
    ],
  },
  { name: 'meadow', weight: 1.5, ground: [] },
];

const WEIGHTS = GARDEN_STYLES.map(s => s.weight);
const WEIGHT_SUM = WEIGHTS.reduce((a, w) => a + w, 0);
const SALT = 601;

export interface Garden {
  style: number;
  /** Whether the layout is mirrored across the path (u becomes CELL - u). */
  mirror: boolean;
  /** Hash for the layout's own choices (sizes, colours, gaps). */
  h: number;
}

export const newGarden = (): Garden => ({ style: 0, mirror: false, h: 0 });

/** The garden of the plot in cell (cx, cz). */
export function plotGarden(seed: number, cx: number, cz: number, out: Garden): Garden {
  const h = hash32(seed, cx, cz, SALT);
  out.style = pickWeighted(WEIGHTS, WEIGHT_SUM, hash01(h), GARDEN.MEADOW);
  out.mirror = (h & 16) !== 0;
  out.h = hash32(h, cx, cz, SALT + 1);
  return out;
}

const g = newGarden();

/** Corner radius of painted rectangles (m). */
const ROUND = 0.6;
/** How far the edge wobble moves an edge (m). */
const WOBBLE = 0.25;

/** Signed distance from (u, v) to a rectangle with rounded corners, negative inside. */
function rectDistance(u: number, v: number, [u0, v0, u1, v1]: Rect): number {
  const r = Math.min(ROUND, (u1 - u0) / 2, (v1 - v0) / 2);
  const qu = Math.abs(u - (u0 + u1) / 2) - (u1 - u0) / 2 + r;
  const qv = Math.abs(v - (v0 + v1) / 2) - (v1 - v0) / 2 + r;
  const ou = Math.max(qu, 0);
  const ov = Math.max(qv, 0);
  return Math.sqrt(ou * ou + ov * ov) + Math.min(Math.max(qu, qv), 0) - r;
}

/**
 * What the garden paints at offset (ex, ez) inside the plot's cell: writes the surface and its coverage to `out`
 * (SURF.NONE and 0 where it paints nothing). Edges are soft and wobble by `jitter` (noise.edges). `south`: the plot
 * fronts the street on its -z side.
 */
export function gardenMark(
  seed: number,
  cx: number,
  cz: number,
  south: boolean,
  ex: number,
  ez: number,
  jitter: number,
  out: { mark: number; markCover: number },
): void {
  plotGarden(seed, cx, cz, g);
  const u = g.mirror ? CELL - ex : ex;
  const v = south ? ez : CELL - ez;
  out.mark = SURF.NONE;
  out.markCover = 0;
  for (const rect of GARDEN_STYLES[g.style].ground) {
    // about 0.6 m from fully painted to bare
    const c = clamp01(0.5 - (rectDistance(u, v, rect) - jitter * WOBBLE) * 1.7);
    if (c > out.markCover) {
      out.mark = rect[4];
      out.markCover = c;
    }
  }
}
