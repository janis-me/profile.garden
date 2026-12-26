// The one picture all water is made of, computed once at the start. It repeats without a seam. Noise in the shader
// would look the same, but the sea fills the screen, and on a phone that made it the slowest place of the world.
import { random, soft, wrap } from './tileable.ts';

/** Pixels along one side; one is a pixel of the water. */
export const WATER_TEXTURE = 128;

/** Distance from the borders between scattered cells, 0 on a border: `cells` along one side of a repeating square. */
function borders(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells;
  const y = v * cells;
  let first = Number.POSITIVE_INFINITY;
  let second = Number.POSITIVE_INFINITY;
  for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++) {
    for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
      const cx = i + random(wrap(i, cells), wrap(j, cells), seed);
      const cy = j + random(wrap(i, cells), wrap(j, cells), seed + 1);
      const d = Math.hypot(cx - x, cy - y);
      if (d < first) {
        second = first;
        first = d;
      } else if (d < second) {
        second = d;
      }
    }
  }
  return second - first;
}

/** RGBA: two nets of cell borders, a large and a small one, soft patches, and a random number per pixel. */
export function waterPixels(): Uint8Array {
  const n = WATER_TEXTURE;
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n;
      const v = (y + 0.5) / n;
      // the lines of light are curved
      const bu = u + Math.sin(v * Math.PI * 8) * 0.012;
      const bv = v + Math.sin(u * Math.PI * 6) * 0.014;
      const values = [
        borders(bu, bv, 11, 1),
        borders(bu, bv, 17, 5),
        soft(u, v, 6, 9) * 0.7 + soft(u, v, 14, 10) * 0.3,
        random(x, y, 11),
      ];
      values.forEach((value, i) => {
        out[(y * n + x) * 4 + i] = Math.round(Math.min(1, value) * 255);
      });
    }
  }
  return out;
}
