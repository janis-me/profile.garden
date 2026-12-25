// Turns a plot record into the custom-plot input of worldgen (worldgen/src/custom.ts): styles to feature kinds and
// surfaces, rotations to direction vectors, and the items the grid rules allow (grid.ts) at their cell centres.
import { CELL, PLOT_UNITS, type PlotRecord } from '@profile-garden/core';
import { type CustomPlot, paintedVariant } from '@profile-garden/worldgen';
import { fenceStyle, groundStyle, variantAt } from './catalog.ts';
import { cellCentre, layout } from './grid.ts';

const UNITS_PER_M = PLOT_UNITS / CELL;

/** Variant of an unpainted picket fence: plain wood (placement.ts in assets). */
const WOOD = 1;

/** Facing direction in the plot frame of a rotation in degrees (clockwise from above, 0 faces the street). */
export function facing(rotation: number | undefined): [dx: number, dy: number] {
  const a = ((rotation ?? 0) * Math.PI) / 180;
  return [-Math.sin(a), -Math.cos(a)];
}

/** Hedges and walls take variant 0, the garden kind (variant 1 of a wall is a retaining wall). */
function borderVariant(painted: boolean, c: { r: number; g: number; b: number } | undefined): number {
  if (!painted) {
    return 0;
  }
  return c ? paintedVariant((c.r << 16) | (c.g << 8) | c.b) : WOOD;
}

export function toCustomPlot(record: PlotRecord): CustomPlot {
  const fence = fenceStyle(record.fence?.style);
  const props: number[] = [];
  for (const p of layout(record).placed) {
    const x = cellCentre(p.i);
    const y = cellCentre(p.j);
    const [dx, dy] = facing(p.rotation);
    const variant = variantAt(p.deco, x, y);
    if (!p.deco.rows) {
      props.push(p.deco.kind, x, y, dx, dy, p.deco.scale, variant);
      continue;
    }
    // a bed: each row from its start along the item's z axis, which is (-dy, dx) when it faces (dx, dy)
    for (const r of p.deco.rows) {
      const sx = x + (r.x * dx - r.z0 * dy) * UNITS_PER_M;
      const sy = y + (r.x * dy + r.z0 * dx) * UNITS_PER_M;
      const length = (r.z1 - r.z0) * UNITS_PER_M;
      props.push(p.deco.kind, sx, sy, -dy * length, dx * length, p.deco.scale, variant);
    }
  }
  return {
    ground: groundStyle(record.ground?.style).surface,
    border: fence.kind,
    borderHeight: fence.height,
    borderVariant: borderVariant(fence.painted, record.fence?.color),
    props,
  };
}
