// Features of plot blocks (houses and homesteads): plot borders with a gate, plot anchors, retaining walls between
// terraces, each plot's garden (gardens.ts), the commons in empty house cells (commons.ts), and fruit trees in
// homestead gardens. They belong to the chunk that contains the cell centre.
import {
  AXIS_X,
  AXIS_Z,
  BLOCK_X,
  BLOCK_Z,
  blockStart,
  CELL,
  hash01,
  hash32,
  PLOT_UNITS,
  plotAxes,
} from '@profile-garden/core';
import { cellHeight, homesteadPlowed, streetSurface } from '../city.ts';
import type { Ctx } from '../ctx.ts';
import { CUSTOM_STRIDE, type CustomPlot, cellKey } from '../custom.ts';
import { BORDER_HEIGHT, FEATURE_KINDS, K } from '../kinds.ts';
import { LOT } from '../lots.ts';
import { commonsFeatures } from './commons.ts';
import type { Emitter } from './emitter.ts';
import { gardenFeatures } from './gardens.ts';

/** Maps a plot cell to its index in the chunk file; plot anchors carry it as their variant so the game finds the DID. */
export type PlotRef = (cx: number, cz: number) => number;

/** Borders stand this far inside the cell. */
export const PLOT_INSET = 0.6;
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
        plot(e, cx, cz, x0, z0, y, iz === 0, plotRef, ctx.custom.get(cellKey(cx, cz)));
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
    return [K.FENCE, BORDER_HEIGHT.fence];
  }
  if (style < 7) {
    return [K.HEDGE, BORDER_HEIGHT.hedge + (((h >>> 3) & 3) - 1) * 0.12];
  }
  return [K.WALL, BORDER_HEIGHT.wall];
}

/**
 * Border, anchor and garden of a plot: the generated ones, or what the player chose (custom.ts). The gate faces the
 * street the plot fronts onto: the south row of a block faces -z, the north row +z.
 */
function plot(
  e: Emitter,
  cx: number,
  cz: number,
  x0: number,
  z0: number,
  y: number,
  south: boolean,
  plotRef: PlotRef,
  custom: CustomPlot | undefined,
) {
  const h = hash32(e.seed, cx, cz, 3);
  const ax = x0 + PLOT_INSET;
  const bx = x0 + CELL - PLOT_INSET;
  const az = z0 + PLOT_INSET;
  const bz = z0 + CELL - PLOT_INSET;
  const gz = south ? az : bz;
  const oz = south ? bz : az;
  const [kind, height] = custom ? [custom.border, custom.borderHeight] : border(h);
  const variant = custom ? custom.borderVariant : (h >>> 12) & 255;
  const mid = (ax + bx) / 2;
  if (kind >= 0) {
    e.edge(kind, ax, gz, mid - GATE, gz, y, height, variant, true);
    e.edge(kind, mid + GATE, gz, bx, gz, y, height, variant, true);
    e.edge(kind, ax, oz, bx, oz, y, height, variant, true);
    e.edge(kind, ax, az, ax, bz, y, height, variant, true);
    e.edge(kind, bx, az, bx, bz, y, height, variant, true);
  }
  // the plot's anchor on the gate post on the lattice +x side, facing out of the plot
  const out = south ? -1 : 1;
  e.point(K.PLOT_ANCHOR, mid + GATE, gz, y, 0, out, kind >= 0 ? height : 0, plotRef(cx, cz), true);
  if (custom) {
    customProps(e, cx, cz, y, custom);
  } else {
    gardenFeatures(e, cx, cz, x0, z0, y, south);
  }
}

/** Feature kinds drawn along a line (rows, borders). */
const EDGE_KINDS = new Set(FEATURE_KINDS.flatMap((f, i) => ('edge' in f ? [i] : [])));

/** The props a player placed, mapped from the plot frame into the lattice. */
function customProps(e: Emitter, cx: number, cz: number, y: number, custom: CustomPlot) {
  const a = plotAxes(cx, cz);
  const s = CELL / PLOT_UNITS;
  const p = custom.props;
  for (let k = 0; k + CUSTOM_STRIDE <= p.length; k += CUSTOM_STRIDE) {
    const px = a.ox + a.xx * p[k + 1] * s;
    const pz = a.oz + a.yz * p[k + 2] * s;
    const dx = a.xx * p[k + 3];
    const dz = a.yz * p[k + 4];
    if (EDGE_KINDS.has(p[k])) {
      e.edge(p[k], px, pz, px + dx * s, pz + dz * s, y, p[k + 5], p[k + 6], true);
    } else {
      e.point(p[k], px, pz, y, dx, dz, p[k + 5], p[k + 6], true);
    }
  }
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
