import { safeParse } from '@atcute/lexicons';
import { describe, expect, it } from 'vitest';
import { GardenProfilePlot } from '../src/index.ts';

const plot = (fields: Record<string, unknown> = {}) => ({ $type: 'garden.profile.plot', ...fields });
const decoration = (kind: string) => ({ $type: 'garden.profile.item.decoration', kind });
const parse = (data: unknown) => safeParse(GardenProfilePlot.mainSchema, data);

describe('garden.profile.plot', () => {
  it('accepts an empty record and a full one', () => {
    expect(parse(plot()).ok).toBe(true);
    const full = plot({
      fence: { style: 'picket', color: { r: 200, g: 162, b: 122 } },
      ground: { style: 'gravel' },
      items: [{ x: 120, y: 800, rotation: 90, item: decoration('bench') }],
      createdAt: '2026-12-19T12:00:00.000Z',
    });
    expect(parse(full).ok).toBe(true);
  });

  // evolution: newer clients may add fields, styles and item kinds; older clients must accept and keep them
  it('accepts unknown fields, styles and item kinds and returns the input unchanged', () => {
    const future = plot({
      roof: { tiles: 'red' },
      fence: { style: 'laser', glow: true },
      items: [{ item: { $type: 'garden.profile.item.postBoard' } }, { item: { $type: 'com.example.thing' } }],
    });
    const result = parse(future);
    expect(result.ok).toBe(true);
    expect(result.ok && result.value).toBe(future);
  });

  it.each([
    ['a missing record $type', {}],
    ['another record type', { $type: 'garden.profile.other' }],
    ['an item without $type', plot({ items: [{ item: { kind: 'bench' } }] })],
    ['a decoration without kind', plot({ items: [{ item: { $type: 'garden.profile.item.decoration' } }] })],
    ['a float position', plot({ items: [{ x: 1.5, item: decoration('bench') }] })],
    ['a position outside the plot', plot({ items: [{ x: 1001, item: decoration('bench') }] })],
    ['a colour channel over 255', plot({ fence: { color: { r: 256, g: 0, b: 0 } } })],
    ['more than 50 items', plot({ items: Array.from({ length: 51 }, () => ({ item: decoration('rock') })) })],
  ])('rejects %s', (_, data) => {
    expect(parse(data).ok).toBe(false);
  });
});
