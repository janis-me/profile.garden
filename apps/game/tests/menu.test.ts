import { describe, expect, it } from 'vitest';
import { numberKey, partOf, TURN_KEYS } from '../src/plot/menu.ts';

describe('a long list in parts', () => {
  const list = Array.from({ length: 19 }, (_, i) => i);

  it('has every row in exactly one part', () => {
    const { of } = partOf(list, 0, 8);
    expect(of).toBe(3);
    expect(Array.from({ length: of }, (_, at) => partOf(list, at, 8).items).flat()).toEqual(list);
  });

  it('is one part when it fits, also when it is empty', () => {
    expect(partOf(list.slice(0, 8), 0, 8)).toMatchObject({ at: 0, of: 1 });
    expect(partOf([], 0, 8)).toEqual({ items: [], at: 0, of: 1 });
  });

  it('shows the last part when there are fewer than before', () => {
    expect(partOf(list, 7, 8)).toEqual({ items: [16, 17, 18], at: 2, of: 3 });
  });

  it('gives no row a key that turns the pages', () => {
    const keys = list.map(numberKey);
    expect(keys).not.toContain(TURN_KEYS.previous);
    expect(keys).not.toContain(TURN_KEYS.next);
  });
});
