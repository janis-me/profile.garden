// Where the walkable world ends: a character wades into water up to its chest and swims on from there, and the open sea
// around the land ends shortly before the edge of the baked world.
import { WATER_LEVEL } from '@profile-garden/core';
import type { Snapshot } from '../snapshot/snapshot.ts';

/** The feet of a swimmer are this far below the water (m). */
const SWIM_DEPTH = 1.1;
/** The player stays this far inside the bounds of the world (m). */
const EDGE = 150;

/** The height the feet are at over ground of height `y`: on it, or swimming above it. */
export const footing = (y: number): number => Math.max(y, WATER_LEVEL - SWIM_DEPTH);

export type Area = Snapshot['manifest']['bounds'];

/** The part of the world the player can be in. */
export const playArea = ({ minX, minZ, maxX, maxZ }: Area): Area => ({
  minX: minX + EDGE,
  minZ: minZ + EDGE,
  maxX: maxX - EDGE,
  maxZ: maxZ - EDGE,
});
