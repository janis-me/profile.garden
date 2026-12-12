// Ground surfaces that layers paint over the natural biome ground: weights of the four texture layers (grass, dirt,
// stone, path) and a tint (rgb and strength). Data-driven; the terrain shader does not change for a new surface.

export interface Surface {
  readonly name: string;
  readonly w: readonly [grass: number, dirt: number, stone: number, path: number];
  readonly tint: readonly [r: number, g: number, b: number, strength: number];
}

export const SURF = { NONE: 0, LAWN: 1, PAVED: 2, DIRT: 3, MEADOW: 4, PASTURE: 5, CROP: 6, PLOWED: 7 } as const;

export const SURFACES: readonly Surface[] = [
  { name: 'none', w: [1, 0, 0, 0], tint: [0, 0, 0, 0] },
  { name: 'lawn', w: [0.92, 0.08, 0, 0], tint: [0.5, 0.85, 0.35, 0.15] },
  { name: 'paved', w: [0, 0, 0, 1], tint: [0, 0, 0, 0] },
  { name: 'dirt', w: [0.1, 0.9, 0, 0], tint: [0.75, 0.62, 0.45, 0.3] },
  { name: 'meadow', w: [0.85, 0.15, 0, 0], tint: [0.62, 0.8, 0.38, 0.5] },
  { name: 'pasture', w: [0.95, 0.05, 0, 0], tint: [0.45, 0.72, 0.3, 0.55] },
  { name: 'crop', w: [0.75, 0.25, 0, 0], tint: [0.93, 0.8, 0.36, 0.85] },
  { name: 'plowed', w: [0.05, 0.95, 0, 0], tint: [0.55, 0.4, 0.28, 0.6] },
];
