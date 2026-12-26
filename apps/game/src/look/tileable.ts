// Noise for pictures that repeat without a seam. They are computed once at the start, for everything that would fill the
// screen with noise in the shader (water, clouds): on a phone that is what costs the most.

/** A fixed random number from 0 to 1 for a lattice point. */
export function random(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const wrap = (i: number, n: number): number => ((i % n) + n) % n;

/** Soft noise that repeats, 0 to 1. */
export function soft(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells;
  const y = v * cells;
  const ease = (t: number) => t * t * (3 - 2 * t);
  const at = (i: number, j: number) => random(wrap(Math.floor(x) + i, cells), wrap(Math.floor(y) + j, cells), seed);
  const fx = ease(x - Math.floor(x));
  const fy = ease(y - Math.floor(y));
  return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
}

/** Clouds: `octaves` layers of soft noise, each twice as fine and half as strong, 0 to 1. One byte per pixel. */
export function cloudPixels(size: number, cells: number, octaves: number): Uint8Array {
  const out = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      let all = 0;
      for (let o = 0; o < octaves; o++) {
        sum += soft((x + 0.5) / size, (y + 0.5) / size, cells << o, 21 + o) / 2 ** o;
        all += 1 / 2 ** o;
      }
      out[y * size + x] = Math.round((sum / all) * 255);
    }
  }
  return out;
}

/** Soft noise in a cube, 0 to 1: `cells` along each side. One byte per point. */
export function volumePixels(size: number, cells: number): Uint8Array {
  const out = new Uint8Array(size ** 3);
  const layer = size / cells;
  for (let z = 0; z < size; z++) {
    // between two flat pictures, like `soft` between its corners
    const at = Math.floor(z / layer);
    const f = z / layer - at;
    const k = f * f * (3 - 2 * f);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const below = soft(x / size, y / size, cells, 40 + at);
        const above = soft(x / size, y / size, cells, 40 + wrap(at + 1, cells));
        out[(z * size + y) * size + x] = Math.round((below * (1 - k) + above * k) * 255);
      }
    }
  }
  return out;
}
