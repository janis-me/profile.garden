// Baked block heights: the pad height of every block in or near a town. Natural terrain at the block centre, relaxed
// so that no street between neighbouring block centres is steeper than MAX_SLOPE; the rest of the relief stays, so
// towns follow hills and plots step as terraces.
import { blockCenterX, blockCenterZ, type P2, toWorld, WATER_LEVEL } from '@profile-garden/core';
import { natural, newMacroSample, sampleMacro, type World } from '@profile-garden/worldgen';
import type { BlockGrid } from './layout.ts';

/** Steepest street between block centres. */
const MAX_SLOPE = 0.05;
/** Blocks within this macro distance of a dense block get a baked height (the town mask), occupied or not. */
const TOWN_MASK = 180;
const ABOVE_WATER = 1.5;
const MAX_PASSES = 300;

/** Baked height per block of the grid in meters; NaN for blocks without a row. */
export function blockHeights(world: World, blocks: BlockGrid): Float64Array {
  const { width: w, height: h } = blocks;
  const heights = new Float64Array(w * h).fill(Number.NaN);
  const c: P2 = { x: 0, z: 0 };
  const ms = newMacroSample();
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      toWorld(world.seed, blockCenterX(blocks.bx0 + i), blockCenterZ(blocks.bz0 + j), c);
      if (blocks.mask[k] === 0 && sampleMacro(world.macro, c.x, c.z, ms).dist >= TOWN_MASK) {
        continue;
      }
      heights[k] = Math.max(WATER_LEVEL + ABOVE_WATER, natural(world, c.x, c.z));
    }
  }
  relax(blocks, heights);
  return heights;
}

/** Moves pairs of neighbouring blocks towards each other until every step is within MAX_SLOPE. */
function relax(blocks: BlockGrid, heights: Float64Array): void {
  const { width: w, height: h, bx0, bz0 } = blocks;
  const stepX = Float64Array.from(
    { length: w },
    (_, i) => (blockCenterX(bx0 + i + 1) - blockCenterX(bx0 + i)) * MAX_SLOPE,
  );
  const stepZ = Float64Array.from(
    { length: h },
    (_, j) => (blockCenterZ(bz0 + j + 1) - blockCenterZ(bz0 + j)) * MAX_SLOPE,
  );
  const pair = (a: number, b: number, max: number): boolean => {
    const ha = heights[a];
    const hb = heights[b];
    // NaN (no row) fails the comparison and is skipped
    if (!(Math.abs(ha - hb) > max)) {
      return false;
    }
    const mid = (ha + hb) / 2;
    const half = (max / 2) * Math.sign(ha - hb);
    heights[a] = mid + half;
    heights[b] = mid - half;
    return true;
  };
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let moved = false;
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        if (i + 1 < w && pair(k, k + 1, stepX[i])) {
          moved = true;
        }
        if (j + 1 < h && pair(k, k + w, stepZ[j])) {
          moved = true;
        }
      }
    }
    if (!moved) {
      return;
    }
  }
}
