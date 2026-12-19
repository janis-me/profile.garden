// The plot grid: items stand on the centres of 0.8 m cells (50 plot units, a 20 x 20 grid), one item per cell, or
// a 3 x 3 block for large items. The outer ring of cells touches the border and is not used. The same rules decide
// what the editor allows and what the game draws from any record, so a record written by another client (overlapping,
// too many or off-grid items) renders the same everywhere: items snap to their cell, and an item that overlaps an
// earlier one is not drawn.
import { PLOT_UNITS, type PlotRecord } from '@profile-garden/core';
import { type Decoration, decorationById, itemKind } from './catalog.ts';

export const GRID_UNITS = 50;
export const GRID = PLOT_UNITS / GRID_UNITS;
/** At most this many items are drawn per plot, whatever the record holds (the lexicon allows no more). */
export const MAX_ITEMS = 50;

/** Grid cell of a plot-frame coordinate, clamped to the usable cells. */
export const gridCell = (v: number): number => Math.min(GRID - 2, Math.max(1, Math.floor(v / GRID_UNITS)));
/** Plot-frame coordinate of a cell centre (an integer, as the lexicon needs). */
export const cellCentre = (i: number): number => i * GRID_UNITS + GRID_UNITS / 2;

const key = (i: number, j: number): number => i * GRID + j;

export interface Placed {
  /** Index in the record's items. */
  index: number;
  deco: Decoration;
  i: number;
  j: number;
  rotation: number;
}

/** Which cells are taken, by which item. */
export class Occupancy {
  private readonly cells = new Map<number, number>();

  /** Whether a footprint of radius r at (i, j) is inside the usable cells and free, ignoring item `except`. */
  public fits(i: number, j: number, r: number, except = -1): boolean {
    if (i - r < 1 || j - r < 1 || i + r > GRID - 2 || j + r > GRID - 2) {
      return false;
    }
    for (let a = i - r; a <= i + r; a++) {
      for (let b = j - r; b <= j + r; b++) {
        const k = key(a, b);
        const owner = this.cells.get(k);
        if (owner !== undefined && owner !== except) {
          return false;
        }
      }
    }
    return true;
  }

  public take(i: number, j: number, r: number, index: number): void {
    for (let a = i - r; a <= i + r; a++) {
      for (let b = j - r; b <= j + r; b++) {
        this.cells.set(key(a, b), index);
      }
    }
  }

  /** The item covering a cell, or null. */
  public at(i: number, j: number): number | null {
    return this.cells.get(key(i, j)) ?? null;
  }
}

/**
 * The items of a record that are drawn: known kinds, snapped to their cell, in record order; an item that does not
 * fit (overlap, past MAX_ITEMS) is skipped.
 */
export function layout(record: PlotRecord): { placed: Placed[]; occupancy: Occupancy } {
  const occupancy = new Occupancy();
  const placed: Placed[] = [];
  for (const [index, p] of (record.items ?? []).entries()) {
    if (placed.length >= MAX_ITEMS) {
      break;
    }
    const deco = decorationById.get(itemKind(p.item) ?? '');
    if (!deco) {
      continue;
    }
    const i = gridCell(p.x ?? PLOT_UNITS / 2);
    const j = gridCell(p.y ?? PLOT_UNITS / 2);
    if (occupancy.fits(i, j, deco.footprint)) {
      occupancy.take(i, j, deco.footprint, index);
      placed.push({ index, deco, i, j, rotation: p.rotation ?? 0 });
    }
  }
  return { placed, occupancy };
}
