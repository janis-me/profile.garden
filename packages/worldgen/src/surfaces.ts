// Ground surfaces that layers paint over the natural biome ground: weights of ground materials (ground.ts) and a tint
// (rgb and strength). Data-driven; the terrain shader does not change for a new surface.
import { groundWeights } from './ground.ts';

export interface Surface {
  readonly name: string;
  /** A weight per ground material, indexed like GROUND. */
  readonly w: Float64Array;
  readonly tint: readonly [r: number, g: number, b: number, strength: number];
}

export const SURF = {
  NONE: 0,
  LAWN: 1,
  PAVED: 2,
  DIRT: 3,
  MEADOW: 4,
  PASTURE: 5,
  CROP: 6,
  PLOWED: 7,
  WORN: 8,
  SHORE: 9,
  GRAVEL: 10,
  SAND: 11,
} as const;

export const SURFACES: readonly Surface[] = [
  { name: 'none', w: groundWeights({ grass: 1 }), tint: [0, 0, 0, 0] },
  { name: 'lawn', w: groundWeights({ grass: 0.92, dirt: 0.08 }), tint: [0.5, 0.85, 0.35, 0.15] },
  { name: 'paved', w: groundWeights({ cobble: 1 }), tint: [0, 0, 0, 0] },
  // tracks and footpaths
  { name: 'dirt', w: groundWeights({ gravel: 0.55, dirt: 0.45 }), tint: [0.75, 0.62, 0.45, 0.3] },
  { name: 'meadow', w: groundWeights({ grass: 0.85, dirt: 0.15 }), tint: [0.62, 0.8, 0.38, 0.5] },
  { name: 'pasture', w: groundWeights({ grass: 0.95, dirt: 0.05 }), tint: [0.45, 0.72, 0.3, 0.55] },
  { name: 'crop', w: groundWeights({ grass: 0.7, soil: 0.3 }), tint: [0.93, 0.8, 0.36, 0.85] },
  { name: 'plowed', w: groundWeights({ soil: 0.95, grass: 0.05 }), tint: [0.55, 0.4, 0.28, 0.6] },
  // desire paths: grass worn down to dirt where people cut across
  { name: 'worn', w: groundWeights({ dirt: 0.75, grass: 0.25 }), tint: [0.62, 0.52, 0.38, 0.35] },
  // pond shores: wet sand and mud
  { name: 'shore', w: groundWeights({ sand: 0.6, dirt: 0.4 }), tint: [0.7, 0.62, 0.48, 0.3] },
  // chosen by players for their plot (custom.ts)
  { name: 'gravel', w: groundWeights({ gravel: 1 }), tint: [0, 0, 0, 0] },
  { name: 'sand', w: groundWeights({ sand: 1 }), tint: [0, 0, 0, 0] },
];
