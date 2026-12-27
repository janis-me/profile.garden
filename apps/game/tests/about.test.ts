import { expect, it } from 'vitest';
import { groupOf } from '../src/about/picture.ts';
import { type Interest, NEIGHBOURS, plotFor, VILLAGE } from '../src/about/village.ts';

const ALL: readonly Interest[] = NEIGHBOURS.map(n => n.id);
const choices = Array.from({ length: 2 ** ALL.length }, (_, mask) => new Set(ALL.filter((_i, i) => mask & (1 << i))));

it('has no plot in the village for somebody we know nothing about', () => {
  expect(plotFor(new Set())).toBeNull();
});

it('gives everybody else a free plot of their own', () => {
  const taken = NEIGHBOURS.flatMap(n => [n.sign, ...n.houses]).map(s => `${s.x} ${s.y}`);
  const spots = choices.map(plotFor).filter(spot => spot !== null);
  expect(spots).toHaveLength(choices.length - 1);
  for (const { x, y } of spots) {
    expect(taken).not.toContain(`${x} ${y}`);
    expect(x < VILLAGE.columns && y < VILLAGE.rows).toBe(true);
  }
  expect(new Set(spots.map(s => `${s.x} ${s.y}`)).size).toBe(spots.length);
});

it('finds the town and the region of a neighbourhood', () => {
  const group = (id: number, parent: number) => ({ id, parent, size: 1, name: '', about: [] });
  const groups: Parameters<typeof groupOf>[0] = {
    groups: [[group(0, -1), group(1, -1)], [group(0, 1)], [group(0, 0)]],
  };
  expect(groupOf(groups, 0, 1)?.id).toBe(0);
  expect(groupOf(groups, 0, 0)?.id).toBe(1);
});
