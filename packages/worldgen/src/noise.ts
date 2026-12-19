// The noise fields of a world. The only module that touches the vendored FastNoise Lite.
import FastNoiseLite, { DomainWarpType, FractalType, NoiseType } from './vendor/FastNoiseLite.ts';

export interface Noise {
  /** Domain warp of the terrain lookups, in place. */
  warp(p: { x: number; y: number }): void;
  hills(x: number, z: number): number;
  ridge(x: number, z: number): number;
  /** Large ridged landforms, only where the macro mountain channel allows them. */
  mountain(x: number, z: number): number;
  /** Where mountains are terraced into plateaus and cliffs. */
  terraces(x: number, z: number): number;
  temperature(x: number, z: number): number;
  moisture(x: number, z: number): number;
  /** Small dirt patches in grass. */
  patches(x: number, z: number): number;
  /** Metre-scale wobble of the edges of painted surfaces (paths, beds, street strips). */
  edges(x: number, z: number): number;
  /** Forest clustering for scatter, also the varied outer edge of farmland. */
  forest(x: number, z: number): number;
  /** Bake only: gentle variation of the base elevation. */
  macro(x: number, z: number): number;
  /** Bake only: lowland (lakes) against upland (mountains) in open land. */
  wet(x: number, z: number): number;
}

function field(seed: number, frequency: number, fractal: FractalType, octaves: number): FastNoiseLite {
  const n = new FastNoiseLite(seed | 0);
  n.SetNoiseType(NoiseType.OpenSimplex2);
  n.SetFrequency(frequency);
  n.SetFractalType(fractal);
  n.SetFractalOctaves(octaves);
  return n;
}

export function createNoise(seed: number): Noise {
  const warp = field(seed + 11, 1 / 900, FractalType.DomainWarpProgressive, 2);
  warp.SetDomainWarpType(DomainWarpType.OpenSimplex2);
  warp.SetDomainWarpAmp(90);
  const hills = field(seed + 1, 1 / 500, FractalType.FBm, 5);
  const ridge = field(seed + 2, 1 / 1400, FractalType.Ridged, 4);
  const mountain = field(seed + 7, 1 / 1100, FractalType.Ridged, 5);
  const terraces = field(seed + 8, 1 / 1600, FractalType.FBm, 2);
  const temperature = field(seed + 3, 1 / 5000, FractalType.FBm, 2);
  const moisture = field(seed + 4, 1 / 4000, FractalType.FBm, 2);
  const patches = field(seed + 5, 1 / 40, FractalType.FBm, 2);
  const edges = field(seed + 12, 1 / 6, FractalType.FBm, 2);
  const forest = field(seed + 9, 1 / 260, FractalType.FBm, 3);
  const macro = field(seed + 6, 1 / 3500, FractalType.FBm, 3);
  const wet = field(seed + 10, 1 / 1800, FractalType.FBm, 2);
  return {
    warp: p => warp.DomainWarp(p),
    hills: (x, z) => hills.GetNoise(x, z),
    ridge: (x, z) => ridge.GetNoise(x, z),
    mountain: (x, z) => mountain.GetNoise(x, z),
    terraces: (x, z) => terraces.GetNoise(x, z),
    temperature: (x, z) => temperature.GetNoise(x, z),
    moisture: (x, z) => moisture.GetNoise(x, z),
    patches: (x, z) => patches.GetNoise(x, z),
    edges: (x, z) => edges.GetNoise(x, z),
    forest: (x, z) => forest.GetNoise(x, z),
    macro: (x, z) => macro.GetNoise(x, z),
    wet: (x, z) => wet.GetNoise(x, z),
  };
}
