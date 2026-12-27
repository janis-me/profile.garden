// Registry of feature kinds: everything a layer can place in the world. Worldgen decides where (deterministic,
// golden-hashed); the game's asset registry decides how it looks and is typed to cover every kind.
//
// One instance is STRIDE floats: kind, x, y, z, ax, az, scale, variant.
// - point kinds: (ax, az) is a facing direction, scale a size factor
// - edge kinds (fence, hedge, wall): (x, z) is the start, (ax, az) the vector to the end, y the base height, scale
//   the height
// - plot_anchor: an invisible point on the gate post on the lattice +x side, where the game shows the plot's card;
//   scale is the height of the post above y (0 without a border), variant the plot's index in the chunk file
// Physics shapes belong to the asset (PLACEMENTS in @profile-garden/assets).

export interface FeatureKind {
  readonly name: string;
  readonly edge?: true;
  /** Draws nothing: a position the game uses (the plot anchor). */
  readonly marker?: true;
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
  { name: 'plot_anchor', marker: true },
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
  // placed by players only (custom.ts)
  { name: 'screen' },
  // of a skate park: the variant is one of RAMP, and it rises towards the side it faces
  { name: 'ramp' },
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
  PLOT_ANCHOR: 8,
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
  SCREEN: 22,
  RAMP: 23,
} as const;

export const STRIDE = 8;

/** Variants of the ramp kind (packages/assets ramps.ts has their shapes). */
export const RAMP = { KICKER: 0, TABLE: 1, QUARTER: 2, LEDGE: 3 } as const;

/** Variant counts of the flower and vegetable kinds (PLACEMENTS in @profile-garden/assets uses them too). */
export const FLOWER_COLOURS = 4;
export const VEGETABLE_KINDS = 3;

/** How high the borders of plots are (m): a character looks over all of them (avatar/size.ts in the game). */
export const BORDER_HEIGHT = { fence: 0.75, hedge: 0.85, wall: 0.45 } as const;
