// Generates the tileable ground texture layers (grass, dirt, stone, path) at load time, so the game ships no texture
// files. Visual only, so any math is allowed. Periodic value noise and periodic Worley noise keep the layers tileable.
import * as Comlink from 'comlink';
import { LAYER_SIZE, LAYERS } from './groundTextures.ts';

type Rgb = [number, number, number];

function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const wrap = (a: number, p: number): number => ((a % p) + p) % p;

/** Value noise with an integer period p in lattice cells. */
function valueNoise(x: number, y: number, p: number, s: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(wrap(xi, p), wrap(yi, p), s);
  const b = hash(wrap(xi + 1, p), wrap(yi, p), s);
  const c = hash(wrap(xi, p), wrap(yi + 1, p), s);
  const d = hash(wrap(xi + 1, p), wrap(yi + 1, p), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(u: number, v: number, period: number, octaves: number, s: number): number {
  let sum = 0;
  let amp = 0.5;
  let p = period;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(u * p, v * p, p, s + o);
    amp *= 0.5;
    p *= 2;
  }
  return sum;
}

/** Periodic Worley noise: distance to the nearest and second nearest point, and the nearest cell's id. */
function worley(u: number, v: number, p: number, s: number, jitter: number): [f1: number, f2: number, id: number] {
  const x = u * p;
  const y = v * p;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = wrap(xi + i, p);
      const cy = wrap(yi + j, p);
      const px = xi + i + 0.5 + (hash(cx, cy, s) - 0.5) * jitter;
      const py = yi + j + 0.5 + (hash(cx, cy, s + 1) - 0.5) * jitter;
      const d = Math.hypot(px - x, py - y);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = hash(cx, cy, s + 2);
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return [f1, f2, id];
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const GENERATORS: Record<(typeof LAYERS)[number], (u: number, v: number) => Rgb> = {
  grass(u, v) {
    const n = fbm(u, v, 8, 5, 1);
    const blades = hash(Math.floor(u * 256), Math.floor(v * 256), 9);
    const c = mix([0.42, 0.55, 0.3], [0.66, 0.78, 0.45], n);
    return mix(c, [0.78, 0.86, 0.55], blades > 0.93 ? 0.5 : 0);
  },
  dirt(u, v) {
    const n = fbm(u, v, 6, 5, 20);
    const [f1, , id] = worley(u, v, 24, 30, 1);
    const pebble = f1 < 0.22 && id > 0.6 ? 0.35 : 0;
    return mix(mix([0.38, 0.28, 0.18], [0.56, 0.43, 0.29], n), [0.62, 0.58, 0.52], pebble);
  },
  stone(u, v) {
    const n = fbm(u, v, 4, 6, 40);
    const [f1, f2] = worley(u, v, 5, 50, 1);
    const crack = Math.min(1, (f2 - f1) * 6);
    const c = mix([0.42, 0.42, 0.44], [0.66, 0.65, 0.63], n);
    return mix([0.22, 0.22, 0.23], c, 0.35 + 0.65 * crack);
  },
  path(u, v) {
    // cobbles of 0.5 m on a 4 m tile: 8 x 8 cells
    const [f1, f2, id] = worley(u, v, 8, 60, 0.6);
    const edge = Math.min(1, (f2 - f1) * 7);
    const n = fbm(u, v, 16, 3, 70);
    const cobble = mix([0.55, 0.5, 0.42], [0.74, 0.69, 0.6], id * 0.6 + n * 0.4);
    return mix([0.35, 0.31, 0.26], cobble, edge);
  },
};

const api = {
  /** RGBA bytes of all layers, layer after layer. */
  generate(): Uint8Array {
    const s = LAYER_SIZE;
    const data = new Uint8Array(s * s * 4 * LAYERS.length);
    LAYERS.forEach((name, l) => {
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const c = GENERATORS[name]((x + 0.5) / s, (y + 0.5) / s);
          const o = ((l * s + y) * s + x) * 4;
          data[o] = Math.round(Math.min(1, c[0]) * 255);
          data[o + 1] = Math.round(Math.min(1, c[1]) * 255);
          data[o + 2] = Math.round(Math.min(1, c[2]) * 255);
          data[o + 3] = 255;
        }
      }
    });
    return Comlink.transfer(data, [data.buffer]);
  },
};

export type GroundTextureApi = typeof api;
Comlink.expose(api);
