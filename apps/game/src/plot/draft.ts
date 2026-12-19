// Edits of a plot record in progress. Each edit returns a new record and copies only the path it changes, so unknown
// fields and unknown items survive and the undo history shares structure.
import { PLOT_UNITS, type PlotRecord } from '@profile-garden/core';
import { DECORATION_TYPE } from './catalog.ts';
import { MAX_ITEMS } from './grid.ts';

export type Draft = PlotRecord;
type Item = NonNullable<Draft['items']>[number];

const units = (v: number): number => Math.round(Math.min(PLOT_UNITS, Math.max(0, v)));

export const setFenceStyle = (d: Draft, style: string): Draft => ({ ...d, fence: { ...d.fence, style } });

export const setFenceColour = (d: Draft, color: { r: number; g: number; b: number }): Draft => ({
  ...d,
  fence: { ...d.fence, color: { r: color.r, g: color.g, b: color.b } },
});

export const setGround = (d: Draft, style: string): Draft => ({ ...d, ground: { ...d.ground, style } });

/** Adds a decoration; returns the draft unchanged when the plot is full. Grid rules are the editor's job. */
export function addDecoration(d: Draft, kind: string, x: number, y: number, rotation = 0): Draft {
  const items = d.items ?? [];
  if (items.length >= MAX_ITEMS) {
    return d;
  }
  const item: Item = { item: { $type: DECORATION_TYPE, kind }, x: units(x), y: units(y), rotation };
  return { ...d, items: [...items, item] };
}

function updateItem(d: Draft, i: number, f: (item: Item) => Item): Draft {
  const items = d.items ?? [];
  const old = items[i];
  if (!old) {
    return d;
  }
  return { ...d, items: items.map((it, k) => (k === i ? f(old) : it)) };
}

export const moveItem = (d: Draft, i: number, x: number, y: number): Draft =>
  updateItem(d, i, it => ({ ...it, x: units(x), y: units(y) }));

/** Turns an item by `degrees`, clockwise seen from above. */
export const rotateItem = (d: Draft, i: number, degrees: number): Draft =>
  updateItem(d, i, it => ({ ...it, rotation: ((Math.round((it.rotation ?? 0) + degrees) % 360) + 360) % 360 }));

export function removeItem(d: Draft, i: number): Draft {
  const items = d.items ?? [];
  return i >= 0 && i < items.length ? { ...d, items: items.filter((_, k) => k !== i) } : d;
}

/** The draft as it is saved: timestamps set, everything else as edited. */
export function forSaving(d: Draft, now: Date): Draft {
  const t = now.toISOString();
  return { ...d, createdAt: d.createdAt ?? t, updatedAt: t } as Draft;
}
