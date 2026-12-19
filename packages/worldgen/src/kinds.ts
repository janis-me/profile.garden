// Registry of feature kinds: everything a layer can place in the world. Worldgen decides where (deterministic,
// golden-hashed); the game's asset registry decides how it looks and is typed to cover every kind.
//
// One instance is STRIDE floats: kind, x, y, z, ax, az, scale, variant.
// - point kinds: (ax, az) is a facing direction, scale a size factor
// - edge kinds (fence, hedge, wall): (x, z) is the start, (ax, az) the vector to the end, y the base height, scale
//   the height
// Physics shapes belong to the asset (PLACEMENTS in @profile-garden/assets).

export interface FeatureKind {
  readonly name: string;
  readonly edge?: true;
}

/** Indexed by the values of K. */
export const FEATURE_KINDS = [
  { name: 'conifer' },
  { name: 'broadleaf' },
  { name: 'bush' },
  { name: 'rock' },
  { name: 'boulder' },
  { name: 'fence', edge: true },
  { name: 'hedge', edge: true },
  { name: 'wall', edge: true },
  { name: 'sign' },
  { name: 'lamp' },
  { name: 'bench' },
  { name: 'fountain' },
  { name: 'pond' },
  { name: 'barn' },
  { name: 'shed' },
  { name: 'fruit_tree' },
  { name: 'flowers' },
  { name: 'flower_row', edge: true },
  { name: 'veg_row', edge: true },
  { name: 'table' },
  { name: 'birdbath' },
  { name: 'reeds' },
] as const satisfies readonly FeatureKind[];

export type FeatureKindName = (typeof FEATURE_KINDS)[number]['name'];

/** Index of each kind in FEATURE_KINDS (tests/kinds.test.ts checks that they agree). */
export const K = {
  CONIFER: 0,
  BROADLEAF: 1,
  BUSH: 2,
  ROCK: 3,
  BOULDER: 4,
  FENCE: 5,
  HEDGE: 6,
  WALL: 7,
  SIGN: 8,
  LAMP: 9,
  BENCH: 10,
  FOUNTAIN: 11,
  POND: 12,
  BARN: 13,
  SHED: 14,
  FRUIT_TREE: 15,
  FLOWERS: 16,
  FLOWER_ROW: 17,
  VEG_ROW: 18,
  TABLE: 19,
  BIRDBATH: 20,
  REEDS: 21,
} as const;

export const STRIDE = 8;

/** Variant counts of the flower and vegetable kinds (PLACEMENTS in @profile-garden/assets uses them too). */
export const FLOWER_COLOURS = 4;
export const VEGETABLE_KINDS = 3;
