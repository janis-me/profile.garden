// Features of plot blocks (houses and homesteads): plot borders with a gate, name signs, retaining walls between
// terraces, each plot's garden (gardens.ts), the commons in empty house cells (commons.ts), and fruit trees in
// homestead gardens. They belong to the chunk that contains the cell centre.
import { AXIS_X, AXIS_Z, BLOCK_X, BLOCK_Z, blockStart, CELL, hash01, hash32 } from '@profile-garden/core';
import { cellHeight, homesteadPlowed, streetSurface } from '../city.ts';
import type { Ctx } from '../ctx.ts';
import { K } from '../kinds.ts';
import { LOT } from '../lots.ts';
import { commonsFeatures } from './commons.ts';
import type { Emitter } from './emitter.ts';
import { gardenFeatures } from './gardens.ts';

/** Maps a plot cell to its index in the chunk file; signs carry it as their variant so the game finds the DID. */
export type PlotRef = (cx: number, cz: number) => number;

/** Borders stand this far inside the cell. */
const INSET = 0.6;
/** Half the gate opening. */
const GATE = 1.5;
/** A retaining wall where a terrace and the street surface at its edge differ by more than this. */
const WALL_STEP = 0.45;
const GARDEN_TREES = [
  [4, 4],
  [12, 4],
  [4, 12],
  [12, 12],
] as const;

export function plotFeatures(
  ctx: Ctx,
  e: Emitter,
  bx: number,
  bz: number,
  mask: number,
  lot: number,
  plotRef: PlotRef,
) {
  for (let iz = 0; iz < BLOCK_Z; iz++) {
    for (let ix = 0; ix < BLOCK_X; ix++) {
      const x0 = blockStart(AXIS_X, bx) + ix * CELL;
      const z0 = blockStart(AXIS_Z, bz) + iz * CELL;
      const c = e.world(x0 + CELL / 2, z0 + CELL / 2);
      if (!e.owns(c.x, c.z)) {
        continue;
      }
      const y = cellHeight(ctx, bx, bz, ix, iz);
      const cx = bx * BLOCK_X + ix;
      const cz = bz * BLOCK_Z + iz;
      const isPlot = ((mask >> (ix + BLOCK_X * iz)) & 1) === 1;
      if (isPlot) {
        // only plots stand on terraces; empty cells follow the street surface (city.ts) and need no walls
        retainingWalls(ctx, e, x0, z0, y);
        plot(e, cx, cz, x0, z0, y, iz === 0, plotRef);
      } else if (lot === LOT.HOUSES) {
        commonsFeatures(ctx, e, bx, bz, mask, ix, iz, x0, z0, y);
      } else if (lot === LOT.HOMESTEAD && !homesteadPlowed(e.seed, cx, cz)) {
        garden(e, cx, cz, x0, z0, y);
      }
    }
  }
}

/** Border style of a plot: 40 % wooden fence, 30 % hedge, 30 % low stone wall. */
function border(h: number): [kind: number, height: number] {
  const style = (h >>> 24) % 10;
  if (style < 4) {
    return [K.FENCE, 1.1];
  }
  if (style < 7) {
    return [K.HEDGE, 0.9 + ((h >>> 3) & 3) * 0.15];
  }
  return [K.WALL, 0.45];
}

/**
 * Border, sign and decoration of a plot. The gate faces the street the plot fronts onto: the south row of a block
 * faces -z, the north row +z.
 */
function plot(e: Emitter, cx: number, cz: number, x0: number, z0: number, y: number, south: boolean, plotRef: PlotRef) {
  const h = hash32(e.seed, cx, cz, 3);
  const ax = x0 + INSET;
  const bx = x0 + CELL - INSET;
  const az = z0 + INSET;
  const bz = z0 + CELL - INSET;
  const gz = south ? az : bz;
  const oz = south ? bz : az;
  const [kind, height] = border(h);
  const variant = (h >>> 12) & 255;
  const mid = (ax + bx) / 2;
  e.edge(kind, ax, gz, mid - GATE, gz, y, height, variant, true);
  e.edge(kind, mid + GATE, gz, bx, gz, y, height, variant, true);
  e.edge(kind, ax, oz, bx, oz, y, height, variant, true);
  e.edge(kind, ax, az, ax, bz, y, height, variant, true);
  e.edge(kind, bx, az, bx, bz, y, height, variant, true);
  // sign next to the gate, facing out of the plot
  const out = south ? -1 : 1;
  e.point(K.SIGN, mid + 2.4, gz - out * 0.6, y, 0, out, 1, plotRef(cx, cz), true);
  gardenFeatures(e, cx, cz, x0, z0, y, south);
}

/** Fruit trees in a homestead garden cell. */
function garden(e: Emitter, cx: number, cz: number, x0: number, z0: number, y: number) {
  const h = hash32(e.seed, cx, cz, 3);
  for (const [ox, oz] of GARDEN_TREES) {
    if (hash01(hash32(h, ox, oz, 7)) < 0.8) {
      e.point(K.FRUIT_TREE, x0 + ox, z0 + oz, y, 1, 0, 0.8 + 0.3 * hash01(hash32(h, ox, oz, 8)), h & 255, true);
    }
  }
}

/** Retaining walls on the sides of a terraced cell where the street surface steps away from it. */
function retainingWalls(ctx: Ctx, e: Emitter, x0: number, z0: number, y: number) {
  const x1 = x0 + CELL;
  const z1 = z0 + CELL;
  const sides = [
    [x0, z0, x1, z0],
    [x1, z0, x1, z1],
    [x0, z1, x1, z1],
    [x0, z0, x0, z1],
  ] as const;
  for (const [ax, az, bx, bz] of sides) {
    const s = streetSurface(ctx, (ax + bx) / 2, (az + bz) / 2);
    const d = y - s;
    if (d > WALL_STEP || d < -WALL_STEP) {
      e.edge(K.WALL, ax, az, bx, bz, Math.min(y, s) - 0.15, Math.abs(d) + 0.2, 1, true);
    }
  }
}
