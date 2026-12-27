// Paints the land of the picture, one pixel for each of its cells: the groups in their colours with a darker line
// between them, open country around the towns, and the sea.
import { colourOf, groupOf, type Level, NO_LAND, type Picture, type Rgb } from './picture.ts';

const COUNTRY: Rgb = [178, 205, 128];
const BEACH: Rgb = [240, 222, 168];
const SHALLOWS: Rgb = [134, 200, 214];
const SEA: Rgb = [104, 178, 203];
const PAPER: Rgb = [251, 241, 213];
/** The country reaches this many cells beyond the last garden, as in the game, where the sea begins after 420 m. */
const SHORE = 3;

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** How many cells each one is from the nearest garden, up to `most`. */
function away({ land, columns, rows }: Picture, most: number): Uint8Array {
  const d = Uint8Array.from(land, hood => (hood === NO_LAND ? most : 0));
  for (let step = 1; step < most; step++) {
    for (let i = 0; i < d.length; i++) {
      if (d[i] !== most) {
        continue;
      }
      const x = i % columns;
      const y = (i - x) / columns;
      const near =
        (x > 0 && d[i - 1] === step - 1) ||
        (x < columns - 1 && d[i + 1] === step - 1) ||
        (y > 0 && d[i - columns] === step - 1) ||
        (y < rows - 1 && d[i + columns] === step - 1);
      if (near) {
        d[i] = step;
      }
    }
  }
  return d;
}

function ground(distance: number): Rgb {
  if (distance < SHORE) {
    return COUNTRY;
  }
  if (distance === SHORE) {
    return BEACH;
  }
  return distance === SHORE + 1 ? SHALLOWS : SEA;
}

/** `chosen` is the number of a group at `level`; everything else fades. */
export function drawMap(c: CanvasRenderingContext2D, picture: Picture, level: Level, chosen: number | null): void {
  const { land, columns, rows, groups } = picture;
  const image = c.createImageData(columns, rows);
  const pixels = new Uint32Array(image.data.buffer);
  const pack = ([r, g, b]: Rgb) => (255 << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r);
  const ids = groups[2].map((_, hood) => groupOf(picture, hood, level)?.id ?? -1);
  const fills = groups[2].map((_, hood) => {
    const colour = colourOf(picture, hood, level);
    const faded = chosen !== null && ids[hood] !== chosen;
    return pack(faded ? mix(colour, PAPER, 0.72) : colour);
  });
  const edges = groups[2].map((_, hood) => {
    const colour = mix(colourOf(picture, hood, level), [59, 35, 20], 0.32);
    const faded = chosen !== null && ids[hood] !== chosen;
    return pack(faded ? mix(colour, PAPER, 0.72) : colour);
  });
  const distances = away(picture, SHORE + 3);
  const idAt = (i: number) => ids[land[i] ?? NO_LAND];
  for (let i = 0; i < land.length; i++) {
    const hood = land[i] ?? NO_LAND;
    if (hood === NO_LAND) {
      pixels[i] = pack(ground(distances[i] ?? 0));
      continue;
    }
    const right = (i + 1) % columns === 0 ? undefined : idAt(i + 1);
    const below = idAt(i + columns);
    const own = ids[hood];
    const edge = (right !== undefined && right !== own) || (below !== undefined && below !== own);
    pixels[i] = (edge ? edges[hood] : fills[hood]) ?? 0;
  }
  c.putImageData(image, 0, 0);
}
