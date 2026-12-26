import { describe, expect, it } from 'vitest';
import { COMMONS, commonsHeight, commonsOf, commonsWater, newCommons } from '../src/commons.ts';

/** Plot mask with plots in the given cells (bit ix + 4 * iz). */
const plots = (...cells: number[]) => cells.reduce((m, c) => m | (1 << c), 0);

describe('commons', () => {
  it('joins neighbouring empty cells of a block', () => {
    // plots in cells 0, 5 and 6: empty cells 1, 2, 3, 7 connect; 4 is alone
    const mask = plots(0, 5, 6);
    const c = commonsOf(1, 0, 0, mask, 1, 0, newCommons());
    expect(c.cells).toBe(plots(1, 2, 3, 7));
    expect(c.size).toBe(4);
    expect([c.ix0, c.iz0, c.ix1, c.iz1]).toEqual([1, 0, 3, 1]);
    expect(commonsOf(1, 0, 0, mask, 0, 1, newCommons()).cells).toBe(plots(4));
  });

  it('gives every cell of a commons the same kind and centre', () => {
    const mask = plots(0, 5, 6);
    const a = commonsOf(3, 7, 9, mask, 1, 0, newCommons());
    const b = commonsOf(3, 7, 9, mask, 3, 1, newCommons());
    expect([b.kind, b.centre, b.h]).toEqual([a.kind, a.centre, a.h]);
    expect((a.cells >> a.centre) & 1).toBe(1);
  });

  it('uses every kind, and digs a basin only in the pond cell and follows the street surface elsewhere', () => {
    const seen = new Set<number>();
    /** Height at the middle and at the corner of each pond cell, with terrace 10 and street surface 10 or 10.2. */
    const depths: [number, number][] = [];
    const c = newCommons();
    // a single empty cell (1) and a large commons (cells 1 to 7); community gardens need more than one cell
    for (let k = 0; k < 800; k++) {
      commonsOf(5, k >> 1, 0, k & 1 ? plots(0) : plots(0, 2, 5, 7), 1, 0, c);
      seen.add(c.kind);
      const ix = c.centre % 4;
      const iz = (c.centre - ix) / 4;
      if (c.kind === COMMONS.POND) {
        depths.push([commonsHeight(c, ix, iz, 8, 8, 0, 10, 10), commonsHeight(c, ix, iz, 0.5, 0.5, 0, 10, 10.2)]);
      }
    }
    expect(seen.size).toBe(Object.keys(COMMONS).length);
    expect(depths.length).toBeGreaterThan(0);
    expect(depths.every(([middle, corner]) => middle < 9 && corner === 10.2)).toBe(true);
  });

  it('fills the basin of a pond with level water, and nothing else', () => {
    const none = Number.NEGATIVE_INFINITY;
    /** Water in the middle, off the middle, at the corner and in the next cell, and the depth of the middle. */
    const ponds: number[][] = [];
    const others = new Set<number>();
    const c = newCommons();
    for (let k = 0; k < 100; k++) {
      commonsOf(5, k, 0, plots(0), 1, 0, c);
      const ix = c.centre % 4;
      const iz = (c.centre - ix) / 4;
      const water = (ex: number, ez: number) => commonsWater(c, ix, iz, ex, ez, 0, 10);
      if (c.kind === COMMONS.POND) {
        const depth = water(8, 8) - commonsHeight(c, ix, iz, 8, 8, 0, 10, 10);
        ponds.push([water(8, 8), water(6, 9), water(0.5, 0.5), commonsWater(c, ix + 1, iz, 8, 8, 0, 10), depth]);
      } else {
        others.add(water(8, 8));
      }
    }
    expect(ponds.length).toBeGreaterThan(0);
    expect(ponds.map(p => p.slice(0, 4))).toEqual(ponds.map(() => [9.65, 9.65, none, none]));
    expect(Math.min(...ponds.map(p => p[4] ?? 0))).toBeGreaterThan(1);
    expect([...others]).toEqual([none]);
  });
});
