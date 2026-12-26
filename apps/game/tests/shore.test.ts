import { WATER_LEVEL } from '@profile-garden/core';
import { describe, expect, it } from 'vitest';
import { footing, playArea } from '../src/player/shore.ts';

describe('shore', () => {
  it('stands on land and swims with the head above deep water', () => {
    expect(footing(WATER_LEVEL + 3)).toBe(WATER_LEVEL + 3);
    const swim = footing(WATER_LEVEL - 30);
    expect(swim).toBeLessThan(WATER_LEVEL);
    expect(swim + 1.6).toBeGreaterThan(WATER_LEVEL);
  });

  it('ends inside the world on every side', () => {
    const a = playArea({ minX: -1000, minZ: 0, maxX: 5000, maxZ: 4000 });
    expect(a.minX).toBeGreaterThan(-1000);
    expect(a.minZ).toBeGreaterThan(0);
    expect(a.maxX).toBeLessThan(5000);
    expect(a.maxZ).toBeLessThan(4000);
  });
});
