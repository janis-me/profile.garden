// The screens (garden.profile.item.screen) of a plot record: where they stand and which app they show.
import type { PlotRecord } from '@profile-garden/core';
import { SCREEN } from '../plot/catalog.ts';
import { cellCentre, layout } from '../plot/grid.ts';

export interface PlotScreen {
  /** Index in the record's items. */
  index: number;
  /** In the plot frame. */
  x: number;
  y: number;
  /** Degrees, clockwise from facing the street. */
  rotation: number;
  /** Id of the app whose things it shows; ids this version does not know come through as they are. */
  source: string | null;
}

export const sourceOf = (item: unknown): string | null => {
  const { source } = (item ?? {}) as { source?: unknown };
  return typeof source === 'string' ? source : null;
};

/** The screens that are drawn, by the rules of the plot grid. */
export const screensOf = (record: PlotRecord): PlotScreen[] =>
  layout(record)
    .placed.filter(p => p.deco.id === SCREEN)
    .map(p => ({
      index: p.index,
      x: cellCentre(p.i),
      y: cellCentre(p.j),
      rotation: p.rotation,
      source: sourceOf(record.items?.[p.index]?.item),
    }));
