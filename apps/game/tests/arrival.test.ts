import { describe, expect, it } from 'vitest';
import { blade, drop, FALL, REST } from '../src/avatar/arrival.ts';

describe('the arrival of the player', () => {
  it('falls faster and faster, and stays on the ground', () => {
    const heights = [0, 0.25, 0.5, 0.75, 1].map(k => drop(FALL * k).y);
    const steps = heights.slice(1).map((y, i) => (heights[i] ?? 0) - y);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(heights.at(-1)).toBe(0);
    expect(drop(1).y).toBe(0);
  });

  it('is squashed when it lands and has its own shape again at rest', () => {
    expect(drop(FALL + 0.07).stretch).toBeLessThan(0.8);
    expect(drop(REST).stretch).toBeCloseTo(1, 2);
    for (let s = 0; s < REST; s += 0.01) {
      expect(drop(s).stretch).toBeGreaterThan(0.6);
      expect(drop(s).stretch).toBeLessThan(1.3);
    }
  });

  it('throws up blades of grass only for a moment after the landing', () => {
    const count = 20;
    const all = (s: number) => Array.from({ length: count }, (_, i) => blade(i, count, s));
    expect(all(FALL).every(b => b.size === 0)).toBe(true);
    expect(all(FALL + 0.3).every(b => b.size > 0 && b.y > 0)).toBe(true);
    expect(all(REST).every(b => b.size === 0)).toBe(true);
  });
});
