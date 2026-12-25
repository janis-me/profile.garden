import { emptyPlot, type PlotRecord, parsePlot } from '@profile-garden/core';
import { K, paintOf, SURF } from '@profile-garden/worldgen';
import { describe, expect, it } from 'vitest';
import { facing, toCustomPlot } from '../src/plot/custom.ts';
import {
  addDecoration,
  forSaving,
  moveItem,
  removeItem,
  rotateItem,
  setFenceColour,
  setFenceStyle,
  setGround,
} from '../src/plot/draft.ts';
import { cellCentre, layout, MAX_ITEMS } from '../src/plot/grid.ts';

const deco = (kind: string) => ({ $type: 'garden.profile.item.decoration', kind });

/** A stored record with fields and items this version does not know. */
function stored(): PlotRecord {
  const record = parsePlot({
    $type: 'garden.profile.plot',
    fence: { style: 'picket', glitter: true },
    sky: 'pink',
    items: [
      { item: deco('bench'), x: 500, y: 800 },
      { item: { $type: 'com.example.gnome', hat: 'red' }, x: 100, y: 100 },
      { item: deco('teleporter'), x: 300, y: 300, rotation: 90 },
    ],
  });
  if (!record) {
    throw new Error('fixture must be valid');
  }
  return record;
}

describe('plot drafts', () => {
  it('keep unknown fields and items through edits, and stay valid', () => {
    let d = stored();
    d = setFenceStyle(d, 'hedge');
    d = setFenceColour(d, { r: 1, g: 2, b: 3 });
    d = setGround(d, 'gravel');
    d = addDecoration(d, 'lamp', 120, 130);
    d = moveItem(d, 0, 400, 400);
    d = rotateItem(d, 0, -15);
    d = removeItem(d, 2);
    const saved = forSaving(d, new Date('2026-12-19T12:00:00Z'));
    expect(parsePlot(saved)).toBe(saved);
    const raw = saved as unknown as Record<string, unknown>;
    expect(raw.sky).toBe('pink');
    expect(saved.fence).toMatchObject({ style: 'hedge', glitter: true, color: { r: 1, g: 2, b: 3 } });
    expect(saved.items?.[1]?.item).toEqual({ $type: 'com.example.gnome', hat: 'red' });
    expect(saved.items?.[0]).toMatchObject({ x: 400, y: 400, rotation: 345 });
    expect(saved.items?.map(i => (i.item as { kind?: string }).kind)).toEqual(['bench', undefined, 'lamp']);
    expect(saved.createdAt).toBe('2026-12-19T12:00:00.000Z');
  });

  it('copy only what they change', () => {
    const d = stored();
    const e = setGround(d, 'sand');
    expect(e.items).toBe(d.items);
    expect(e.fence).toBe(d.fence);
    const m = moveItem(d, 0, 10, 10);
    expect(m.items?.[1]).toBe(d.items?.[1]);
    expect(moveItem(d, 99, 10, 10)).toBe(d);
  });

  it('round and clamp positions to the plot frame', () => {
    const d = addDecoration(emptyPlot(), 'rock', -20.4, 999.6);
    expect(d.items?.[0]).toMatchObject({ x: 0, y: 1000 });
  });

  it('stop adding at the item limit', () => {
    let d = emptyPlot();
    for (let i = 0; i < MAX_ITEMS + 5; i++) {
      d = addDecoration(d, 'flowers', 500, 500);
    }
    expect(d.items).toHaveLength(MAX_ITEMS);
    expect(parsePlot(d)).not.toBeNull();
  });
});

describe('records to worldgen input', () => {
  it('maps styles, paint and known items; skips unknown ones', () => {
    const c = toCustomPlot(setFenceColour(setGround(stored(), 'gravel'), { r: 255, g: 0, b: 16 }));
    expect(c.ground).toBe(SURF.GRAVEL);
    expect(c.border).toBe(K.FENCE);
    expect(paintOf(c.borderVariant)).toBe(0xff0010);
    // only the bench: the gnome and the teleporter are unknown
    expect(c.props).toHaveLength(7);
    // snapped to the centre of its grid cell
    expect(c.props.slice(0, 3)).toEqual([K.BENCH, 525, 825]);
  });

  it('falls back to the default fence and lawn, and leaves hedges unpainted', () => {
    const odd = parsePlot({ $type: 'garden.profile.plot', fence: { style: 'laser' }, ground: { style: 'lava' } });
    if (!odd) {
      throw new Error('fixture must be valid');
    }
    const c = toCustomPlot(odd);
    expect(c.border).toBe(K.FENCE);
    expect(paintOf(c.borderVariant)).toBe(-1);
    expect(c.ground).toBe(SURF.LAWN);
    const hedge = toCustomPlot(setFenceColour(setFenceStyle(odd, 'hedge'), { r: 9, g: 9, b: 9 }));
    expect(hedge.border).toBe(K.HEDGE);
    expect(hedge.borderVariant).toBe(0);
    expect(toCustomPlot(setFenceStyle(odd, 'none')).border).toBe(-1);
  });

  it('turns a bed into three rows across the way it faces', () => {
    const bed = { $type: 'garden.profile.plot', items: [{ item: deco('bean-bed'), x: 525, y: 525 }] } as PlotRecord;
    const { props } = toCustomPlot(bed);
    expect(props.length / 7).toBe(3);
    const centre = cellCentre(10);
    for (let k = 0; k < 3; k++) {
      const [kind, x, y, dx, dy, scale, variant] = props.slice(k * 7, k * 7 + 7);
      expect([kind, scale, variant]).toEqual([K.VEG_ROW, 1, 2]);
      // facing the street (0, -1): the rows run along x, 2 m (125 units) long, and lie 0.8 m (50 units) apart in y
      expect(dx).toBeCloseTo(125);
      expect(dy).toBeCloseTo(0);
      expect((x ?? 0) + (dx ?? 0) / 2).toBeCloseTo(centre);
      expect(y).toBeCloseTo(centre + (k - 1) * -50);
    }
  });

  it('turns rotations clockwise from facing the street', () => {
    const near = (v: [number, number], w: [number, number]) => {
      expect(v[0]).toBeCloseTo(w[0]);
      expect(v[1]).toBeCloseTo(w[1]);
    };
    near(facing(undefined), [0, -1]);
    near(facing(90), [-1, 0]);
    near(facing(180), [0, 1]);
    near(facing(270), [1, 0]);
  });
});

describe('the plot grid', () => {
  const item = (kind: string, x: number, y: number) => ({ item: deco(kind), x, y });
  const record = (items: ReturnType<typeof item>[]): PlotRecord =>
    ({ $type: 'garden.profile.plot', items }) as PlotRecord;

  it('draws one item per cell; later items on a taken cell are skipped', () => {
    const { placed } = layout(record([item('rock', 510, 510), item('bush', 540, 540), item('bush', 600, 510)]));
    expect(placed.map(p => p.index)).toEqual([0, 2]);
  });

  it('keeps large items clear of each other and of the border ring', () => {
    const { placed } = layout(
      record([item('shed', 500, 500), item('rock', 560, 560), item('rock', 640, 500), item('fountain', 60, 60)]),
    );
    // the rock at (11, 11) is under the shed's 3 x 3 block; the fountain would reach the border ring
    expect(placed.map(p => p.index)).toEqual([0, 2]);
  });

  it('draws at most MAX_ITEMS items, whatever a record holds', () => {
    const many = Array.from({ length: 300 }, (_, k) =>
      item('flowers', cellCentre(1 + (k % 18)), cellCentre(1 + Math.floor(k / 18))),
    );
    expect(layout(record(many)).placed).toHaveLength(MAX_ITEMS);
    expect(toCustomPlot(record(many)).props.length / 7).toBe(MAX_ITEMS);
  });
});
