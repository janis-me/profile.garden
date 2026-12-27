// Layer "lots": what a block of the lattice is used for. Chosen per block from its own baked row (plot mask), the
// macro distance to the nearest dense block and a hash, so it is chunk-local and can change with the worldgen version
// without a rebake. Adding a lot kind is one row here plus, if it has props, one generator in features/lots.ts.
import { DENSE_BLOCK, hash01, hash32 } from '@profile-garden/core';
import { pickWeighted } from './math.ts';
import { SURF } from './surfaces.ts';

/**
 * How a block pad is shaped:
 * - terraces: one flat terrace per cell (plots and gardens), stepping with the street surface
 * - flat: one flat pad for the whole block (squares, ponds)
 * - follow: the smooth street surface (parks, allotments)
 * - natural: not part of the city
 */
export interface LotKind {
  readonly name: string;
  readonly ground: 'terraces' | 'flat' | 'follow' | 'natural';
  readonly surface: number;
  /** Weight among empty blocks inside a city (0: never chosen that way). */
  readonly weight: number;
}

export const LOT = {
  NONE: 0,
  HOUSES: 1,
  HOMESTEAD: 2,
  SQUARE: 3,
  PARK: 4,
  POND: 5,
  ALLOTMENTS: 6,
  GREEN: 7,
  SKATE_PARK: 8,
} as const;

export const LOT_KINDS: readonly LotKind[] = [
  { name: 'none', ground: 'natural', surface: SURF.NONE, weight: 0 },
  { name: 'houses', ground: 'terraces', surface: SURF.LAWN, weight: 0 },
  { name: 'homestead', ground: 'terraces', surface: SURF.LAWN, weight: 0 },
  { name: 'square', ground: 'flat', surface: SURF.PAVED, weight: 3 },
  { name: 'park', ground: 'follow', surface: SURF.MEADOW, weight: 4 },
  { name: 'pond', ground: 'flat', surface: SURF.LAWN, weight: 2 },
  { name: 'allotments', ground: 'follow', surface: SURF.PLOWED, weight: 1.5 },
  { name: 'green', ground: 'follow', surface: SURF.NONE, weight: 2 },
  { name: 'skate park', ground: 'flat', surface: SURF.PAVED, weight: 1.2 },
];

/** An empty block is inside a city when the macro distance to dense blocks is below this (m). */
const INSIDE = 20;
const WEIGHTS = LOT_KINDS.map(k => k.weight);
const WEIGHT_SUM = WEIGHTS.reduce((a, w) => a + w, 0);
const SALT = 301;

export function popcount8(mask: number): number {
  let c = 0;
  for (let i = 0; i < 8; i++) {
    c += (mask >> i) & 1;
  }
  return c;
}

/** Lot kind of a baked block row. mask: its plot cells; dist: macro distance (m) from the block centre. */
export function lotKind(seed: number, bx: number, bz: number, mask: number, dist: number): number {
  const plots = popcount8(mask);
  if (plots >= DENSE_BLOCK) {
    return LOT.HOUSES;
  }
  if (plots > 0) {
    return dist < INSIDE ? LOT.HOUSES : LOT.HOMESTEAD;
  }
  if (dist >= INSIDE) {
    return LOT.NONE;
  }
  return pickWeighted(WEIGHTS, WEIGHT_SUM, hash01(hash32(seed, bx, bz, SALT)), LOT.GREEN);
}

/** Lots whose cells are terraces with plots or gardens. */
export const isPlotLot = (lot: number): boolean => lot === LOT.HOUSES || lot === LOT.HOMESTEAD;
