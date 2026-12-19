import { CELL } from '@profile-garden/core';
import { describe, expect, it } from 'vitest';
import { GARDEN, GARDEN_STYLES, gardenMark, newGarden, plotGarden } from '../src/gardens.ts';
import { SURF } from '../src/surfaces.ts';

describe('plot gardens', () => {
  it('uses every style, roughly by weight', () => {
    const counts = GARDEN_STYLES.map(() => 0);
    const g = newGarden();
    for (let cz = 0; cz < 100; cz++) {
      for (let cx = 0; cx < 100; cx++) {
        counts[plotGarden(7, cx, cz, g).style]++;
      }
    }
    const total = GARDEN_STYLES.reduce((a, s) => a + s.weight, 0);
    for (const [i, s] of GARDEN_STYLES.entries()) {
      expect(counts[i] / 10000).toBeCloseTo(s.weight / total, 1);
    }
  });

  it('paints the path from the gate on the street side', () => {
    const g = newGarden();
    let cx = 0;
    while (plotGarden(7, cx, 0, g).style !== GARDEN.COTTAGE) {
      cx++;
    }
    const mark = (south: boolean, ez: number, jitter = 0) => {
      const out = { mark: 0, markCover: 0 };
      gardenMark(7, cx, 0, south, CELL / 2, ez, jitter, out);
      return out;
    };
    // south plots front -z, so the gate is at ez = 0; north plots front +z
    expect(mark(true, 0.5)).toEqual({ mark: SURF.DIRT, markCover: 1 });
    expect(mark(false, CELL - 0.5)).toEqual({ mark: SURF.DIRT, markCover: 1 });
    expect(mark(true, CELL - 0.5)).toEqual({ mark: SURF.NONE, markCover: 0 });
  });

  it('softens and wobbles the edges of painted ground', () => {
    const g = newGarden();
    let cx = 0;
    while (plotGarden(7, cx, 0, g).style !== GARDEN.COTTAGE || g.mirror) {
      cx++;
    }
    // the cottage path runs from u = 7.3 to 8.7; its edge is half covered, and the wobble moves it
    const at = (u: number, jitter: number) => {
      const out = { mark: 0, markCover: 0 };
      gardenMark(7, cx, 0, true, u, 5, jitter, out);
      return out.markCover;
    };
    expect(at(7.3, 0)).toBeCloseTo(0.5);
    expect(at(7.3, 1)).toBeGreaterThan(0.5);
    expect(at(7.3, -1)).toBeLessThan(0.5);
  });
});
