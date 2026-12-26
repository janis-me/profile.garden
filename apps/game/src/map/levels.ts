// The zoom levels of the map's tiles. A map pixel is always at least MIN_PIXEL screen pixels wide, so the map looks drawn
// in the same big pixels as the UI.
import type { Size, View } from './view.ts';

export interface Level {
  /** Metres per map pixel. */
  readonly m: number;
  /** Map pixels per tile side. */
  readonly px: number;
  /** Drawn from the data chunk files, with every garden; the others need only the macro raster. */
  readonly detail: boolean;
}

/** Finest first. A tile of the finest level is one data chunk (288 m). */
export const LEVELS: readonly Level[] = [
  { m: 2, px: 144, detail: true },
  { m: 8, px: 72, detail: false },
  { m: 32, px: 72, detail: false },
  { m: 128, px: 72, detail: false },
];

const MIN_PIXEL = 2;

/** The finest level whose pixels are wide enough at a scale. */
export function levelFor(s: number): number {
  const i = LEVELS.findIndex(l => l.m / s >= MIN_PIXEL);
  return i < 0 ? LEVELS.length - 1 : i;
}

export interface TileId {
  level: number;
  tx: number;
  tz: number;
}

export const tileKey = (t: TileId): string => `${t.level}/${t.tx}/${t.tz}`;

export const tileSize = (l: Level): number => l.m * l.px;

/** The tiles of a level that a view shows, nearest to the middle first. */
export function visibleTiles(level: number, v: View, size: Size): TileId[] {
  const l = LEVELS[level];
  if (!l) {
    return [];
  }
  const side = tileSize(l);
  const hx = (size.w / 2) * v.s;
  const hz = (size.h / 2) * v.s;
  const out: (TileId & { d: number })[] = [];
  for (let tz = Math.floor((v.z - hz) / side); tz * side < v.z + hz; tz++) {
    for (let tx = Math.floor((v.x - hx) / side); tx * side < v.x + hx; tx++) {
      out.push({ level, tx, tz, d: Math.hypot((tx + 0.5) * side - v.x, (tz + 0.5) * side - v.z) });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}
