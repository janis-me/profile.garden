import { encodeElev, type Macro, WATER_LEVEL } from '@profile-garden/core';
import { describe, expect, it } from 'vitest';
import { createCtx, createWorld, newSample, sample } from '../src/index.ts';

/** Farm country (away from towns) at one height, with full hills, so lakes and dry land mix. */
function farmland(level: number): Macro {
  const n = 32 * 32;
  return {
    width: 32,
    height: 32,
    cell: 72,
    originX: -1152,
    originZ: -1152,
    baseDm: new Uint16Array(n).fill(encodeElev(level)),
    dist: new Uint8Array(n).fill(25),
    hill: new Uint8Array(n).fill(255),
    mtn: new Uint8Array(n),
  };
}

describe('fields', () => {
  it('are on dry land only', () => {
    const ctx = createCtx(createWorld(7, farmland(WATER_LEVEL), []), null);
    const s = newSample();
    let wet = 0;
    let farmed = 0;
    let farmedWet = 0;
    for (let z = -900; z < 900; z += 11) {
      for (let x = -900; x < 900; x += 11) {
        sample(ctx, x, z, s);
        if (s.h <= WATER_LEVEL) {
          wet++;
          farmedWet += s.farm + s.cover;
        } else if (s.farm > 0.5) {
          farmed++;
        }
      }
    }
    expect(farmedWet).toBe(0);
    expect(wet).toBeGreaterThan(100);
    expect(farmed).toBeGreaterThan(100);
  });
});
