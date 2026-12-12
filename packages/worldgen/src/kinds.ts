// Registry of feature kinds: everything a layer can place in the world. Worldgen decides where (deterministic,
// golden-hashed); the game's asset registry decides how it looks and is typed to cover every kind.
//
// One instance is STRIDE floats: kind, x, y, z, ax, az, scale, variant.
// - point kinds: (ax, az) is a facing direction, scale a size factor
// - edge kinds (fence, hedge, wall): (x, z) is the start, (ax, az) the vector to the end, y the base height, scale
//   the height
// collider: the physics shape for the chunks around the player.

export interface FeatureKind {
  readonly name: string;
  readonly edge?: true;
  readonly collider?: 'trunk' | 'ball';
}

/** Indexed by the values of K. */
export const FEATURE_KINDS = [
  { name: 'conifer', collider: 'trunk' },
  { name: 'broadleaf', collider: 'trunk' },
  { name: 'bush' },
  { name: 'rock' },
  { name: 'boulder', collider: 'ball' },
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
  { name: 'fruit_tree', collider: 'trunk' },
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
} as const;

export const STRIDE = 8;
