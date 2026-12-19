import { describe, expect, it } from 'vitest';
import { CELL, cellAt, type P2, PLOT_UNITS, plotFront, plotToWorld, worldToPlot } from '../src/world.ts';

const SEED = 1234;
const dist = (a: P2, b: P2) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const at = (cx: number, cz: number, x: number, y: number) => plotToWorld(SEED, cx, cz, x, y, { x: 0, z: 0 });

// cz = 6 is a south-row plot (street at -z), cz = 7 a north-row plot (street at +z)
describe.each([
  ['south row', 5, 6],
  ['north row', -3, 7],
])('plot frame, %s', (_, cx, cz) => {
  it('round-trips frame coordinates through world space', () => {
    for (const [x, y] of [
      [0, 0],
      [1000, 0],
      [250, 900],
      [500, 500],
    ] as const) {
      const w = at(cx, cz, x, y);
      const back = worldToPlot(SEED, cx, cz, w.x, w.z, { x: 0, z: 0 });
      expect(back.x).toBeCloseTo(x, 1);
      expect(back.z).toBeCloseTo(y, 1);
    }
  });

  it('puts y = 0 on the street side and spans one cell', () => {
    const front = plotFront(SEED, cx, cz, { x: 0, z: 0 });
    expect(dist(at(cx, cz, 500, 0), front)).toBeLessThan(dist(at(cx, cz, 500, 1000), front));
    expect(dist(at(cx, cz, 0, 0), at(cx, cz, PLOT_UNITS, 0))).toBeCloseTo(CELL, 0);
  });

  it('has x to the right of a visitor who faces the plot from the street', () => {
    const front = plotFront(SEED, cx, cz, { x: 0, z: 0 });
    const centre = at(cx, cz, 500, 500);
    const right = at(cx, cz, 1000, 500);
    // 2D cross product of (front -> centre) and (centre -> right) in (x, z); with y up, a right turn gives > 0
    // (facing +z, a viewer's right is -x: 0 * 0 - 1 * -1 = 1)
    const cross = (centre.x - front.x) * (right.z - centre.z) - (centre.z - front.z) * (right.x - centre.x);
    expect(cross).toBeGreaterThan(0);
  });

  it('finds the cell from any point inside it', () => {
    for (const [x, y] of [
      [10, 10],
      [500, 500],
      [990, 990],
    ] as const) {
      const w = at(cx, cz, x, y);
      expect(cellAt(SEED, w.x, w.z)).toEqual({ cx, cz });
    }
  });
});

describe('cellAt', () => {
  it('returns null on the street in front of a plot', () => {
    const front = plotFront(SEED, 5, 6, { x: 0, z: 0 });
    expect(cellAt(SEED, front.x, front.z)).toBeNull();
  });
});
