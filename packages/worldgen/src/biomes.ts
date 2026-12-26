// Layer "terrain", climate part: multi-noise biome lookup. Each biome is a point in climate space (temperature,
// moisture, elevation). The nearest point wins and others blend in by how close they are to it:
// w_i = max(0, 1 - (d_i^2 - d_min^2) / BAND)^2, normalized. Continuous because d_min is.

export interface Biome {
  readonly name: string;
  readonly t: number;
  readonly m: number;
  readonly e: number;
  readonly tint: readonly [number, number, number];
  /** Ground mix before slope, streets and plots: grass, dirt, stone. */
  readonly ground: readonly [number, number, number];
  /** Scale of the hill relief. */
  readonly amp: number;
  /**
   * Scatter rules (a decoration table): tree probability per 7 m cell inside a forest patch, share of conifers, bush
   * probability per 4 m cell, rock probability per 9 m cell.
   */
  readonly veg: readonly [trees: number, conifer: number, bushes: number, rocks: number];
}

export const BIOMES: readonly Biome[] = [
  {
    name: 'meadow',
    t: 0.1,
    m: 0.1,
    e: 0.3,
    tint: [0.62, 0.78, 0.36],
    ground: [0.9, 0.1, 0],
    amp: 0.8,
    veg: [0.35, 0.1, 0.12, 0.04],
  },
  {
    name: 'forest',
    t: -0.1,
    m: 0.6,
    e: 0.35,
    tint: [0.36, 0.6, 0.3],
    ground: [0.75, 0.25, 0],
    amp: 1,
    veg: [0.9, 0.55, 0.25, 0.05],
  },
  {
    name: 'steppe',
    t: 0.6,
    m: -0.5,
    e: 0.3,
    tint: [0.85, 0.78, 0.45],
    ground: [0.5, 0.5, 0],
    amp: 0.6,
    veg: [0.08, 0, 0.18, 0.08],
  },
  {
    name: 'heath',
    t: -0.5,
    m: -0.2,
    e: 0.5,
    tint: [0.62, 0.55, 0.45],
    ground: [0.55, 0.35, 0.1],
    amp: 1.1,
    veg: [0.3, 0.8, 0.3, 0.12],
  },
  {
    name: 'highland',
    t: -0.3,
    m: 0.1,
    e: 1,
    tint: [0.7, 0.72, 0.6],
    ground: [0.35, 0.25, 0.4],
    amp: 1.4,
    veg: [0.45, 1, 0.1, 0.3],
  },
  {
    name: 'marsh',
    t: 0.3,
    m: 0.9,
    e: 0,
    tint: [0.45, 0.6, 0.35],
    ground: [0.6, 0.4, 0],
    amp: 0.4,
    veg: [0.2, 0.2, 0.45, 0.02],
  },
];

const BAND = 0.3;

export interface BiomeBlend {
  weights: Float64Array;
  tint: [number, number, number];
  ground: [number, number, number];
  amp: number;
  veg: [number, number, number, number];
}

export function newBlend(): BiomeBlend {
  return { weights: new Float64Array(BIOMES.length), tint: [0, 0, 0], ground: [0, 0, 0], amp: 0, veg: [0, 0, 0, 0] };
}

/** elevation01: 0 = low, 1 = high (from the macro base elevation). */
export function blendBiomes(t: number, m: number, elevation01: number, out: BiomeBlend): BiomeBlend {
  let dmin = Number.POSITIVE_INFINITY;
  for (let i = 0; i < BIOMES.length; i++) {
    const b = BIOMES[i];
    const dt = t - b.t;
    const dm = m - b.m;
    const de = (elevation01 - b.e) * 0.5;
    const d2 = dt * dt + dm * dm + de * de;
    out.weights[i] = d2;
    if (d2 < dmin) {
      dmin = d2;
    }
  }
  let sum = 0;
  for (let i = 0; i < BIOMES.length; i++) {
    const k = Math.max(0, 1 - (out.weights[i] - dmin) / BAND);
    out.weights[i] = k * k;
    sum += k * k;
  }
  out.tint.fill(0);
  out.ground.fill(0);
  out.amp = 0;
  out.veg.fill(0);
  for (let i = 0; i < BIOMES.length; i++) {
    const w = out.weights[i] / sum;
    out.weights[i] = w;
    if (w === 0) {
      continue;
    }
    const b = BIOMES[i];
    for (let c = 0; c < 3; c++) {
      out.tint[c] += b.tint[c] * w;
      out.ground[c] += b.ground[c] * w;
    }
    out.amp += b.amp * w;
    for (let c = 0; c < 4; c++) {
      out.veg[c] += b.veg[c] * w;
    }
  }
  return out;
}
