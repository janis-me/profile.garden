// Features of one render chunk: everything placed on the ground, as one instance list (layout in kinds.ts).
// Generators run in layer order and each reads only (seed, macro, chunk data) and earlier layers:
//   plots (borders, plot anchors, retaining walls) -> lots (squares, ponds, parks, allotments) -> street furniture
//   -> fields (hedgerows, walls, orchards, farms) -> the spawn green -> scatter.
// Ownership: plot and cell features belong to the chunk that contains the warped cell centre, all others to the chunk
// that contains their own (start) point. Every input of a feature lies in the chunk file's ring (CHUNK_RING), so
// neighbouring chunks agree.
import { AXIS_X, AXIS_Z, locate, newLocated, PAD_X, PAD_Z, WARP_AMP } from '@profile-garden/core';
import { blockRow, type Ctx } from '../ctx.ts';
import { isPlotLot, LOT } from '../lots.ts';
import { RuleGrid } from '../rulegrid.ts';
import { Emitter } from './emitter.ts';
import { fieldFeatures } from './fields.ts';
import { lotFeatures } from './lots.ts';
import { type PlotRef, plotFeatures } from './plots.ts';
import { scatter } from './scatter.ts';
import { spawnFeatures } from './spawn.ts';
import { streetFurniture } from './streets.ts';

export type { PlotRef } from './plots.ts';
export { PLOT_INSET } from './plots.ts';

/** Lattice margin around a chunk that covers every feature whose world position can fall inside it. */
const MARGIN = WARP_AMP * 1.5 + 1;
const loc = newLocated();

export function chunkFeatures(ctx: Ctx, x0: number, z0: number, size: number, plotRef: PlotRef): Float32Array {
  const e = new Emitter(ctx.world.seed, x0, z0, size);
  const rules = new RuleGrid(ctx, x0, z0, size);
  const bx0 = locate(AXIS_X, x0 - MARGIN - PAD_X, loc).block;
  const bx1 = locate(AXIS_X, x0 + size + MARGIN, loc).block;
  const bz0 = locate(AXIS_Z, z0 - MARGIN - PAD_Z, loc).block;
  const bz1 = locate(AXIS_Z, z0 + size + MARGIN, loc).block;
  for (let bz = bz0; bz <= bz1; bz++) {
    for (let bx = bx0; bx <= bx1; bx++) {
      const row = blockRow(ctx, bx, bz);
      if (row && isPlotLot(row.lot)) {
        plotFeatures(ctx, e, bx, bz, row.mask, row.lot, plotRef);
      } else if (row && row.lot !== LOT.NONE) {
        lotFeatures(ctx, e, bx, bz, row.lot);
      }
      streetFurniture(ctx, e, bx, bz);
    }
  }
  fieldFeatures(e, rules, x0 - MARGIN, z0 - MARGIN, x0 + size + MARGIN, z0 + size + MARGIN);
  spawnFeatures(ctx, e, rules);
  scatter(ctx, rules, x0, z0, size, e.out);
  return new Float32Array(e.out);
}
