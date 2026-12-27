import { createNoise, spawnOf } from '@profile-garden/worldgen';
import { describe, expect, it } from 'vitest';
import type { Grid } from '../src/bake/raster.ts';
import { riverBanks } from '../src/bake/rivers.ts';

const CELL = 72;
const grid: Grid = { width: 80, height: 60, cell: CELL, originX: 0, originZ: 0 };
const cells = grid.width * grid.height;
const at = (i: number, j: number) => j * grid.width + i;

/** Two towns with a channel of open land between them (columns 36 to 44) that ends at the sea in the south. */
function world() {
  const toPlots = new Float64Array(cells);
  const sea = new Uint8Array(cells);
  for (let j = 0; j < grid.height; j++) {
    for (let i = 0; i < grid.width; i++) {
      toPlots[at(i, j)] = Math.max(0, Math.min(i - 35, 45 - i)) * CELL;
      if (j >= 55) {
        sea[at(i, j)] = 1;
        toPlots[at(i, j)] = 1000;
      }
    }
  }
  return { toPlots, sea };
}

describe('riverBanks', () => {
  it('runs through the gap between two towns down to the sea, clear of the plots', () => {
    const { toPlots, sea } = world();
    const banks = riverBanks(grid, toPlots, sea, createNoise(1), null);
    for (let j = 2; j < 55; j++) {
      const row = Array.from({ length: grid.width }, (_, i) => banks[at(i, j)] ?? 0);
      expect(Math.min(...row)).toBeLessThan(0);
    }
    const onPlots = banks.filter((_, k) => toPlots[k] === 0);
    expect(Math.min(...onPlots)).toBeGreaterThan(0);
  });

  it('gets wider on its way', () => {
    const { toPlots, sea } = world();
    const banks = riverBanks(grid, toPlots, sea, createNoise(1), null);
    const deepest = (j: number) => Math.min(...Array.from({ length: grid.width }, (_, i) => banks[at(i, j)] ?? 0));
    const mean = (from: number, to: number) => {
      let sum = 0;
      for (let j = from; j < to; j++) {
        sum += deepest(j);
      }
      return sum / (to - from);
    };
    expect(mean(44, 54)).toBeLessThan(mean(2, 12));
  });

  it('keeps away from the spawn green', () => {
    const { toPlots, sea } = world();
    const spawn = spawnOf([{ kind: 'spawn', x: 40.5 * CELL, z: 20.5 * CELL, radius: 110, road: null }]);
    const banks = riverBanks(grid, toPlots, sea, createNoise(1), spawn);
    expect(banks[at(40, 20)]).toBeGreaterThan(110);
  });

  it('makes no rivers without a sea', () => {
    const { toPlots } = world();
    const banks = riverBanks(grid, toPlots, new Uint8Array(cells), createNoise(1), null);
    expect(Math.min(...banks)).toBe(Number.POSITIVE_INFINITY);
  });
});
