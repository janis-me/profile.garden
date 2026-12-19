import { describe, expect, it } from 'vitest';
import { encodeControl, G, GROUND, groundWeights } from '../src/ground.ts';
import { SURFACES } from '../src/surfaces.ts';

const encode = (w: Float64Array): number[] => {
  const out = new Uint8Array(4);
  encodeControl(w, out, 0);
  return [...out];
};

describe('ground control texels', () => {
  it('keep the two strongest materials and the overlay share', () => {
    expect(encode(groundWeights({ grass: 0.6, dirt: 0.1, rock: 0.3 }))).toEqual([G.GRASS, G.ROCK, 85, 255]);
  });

  it('use the base twice when only one material is present', () => {
    expect(encode(groundWeights({ cobble: 1 }))).toEqual([G.COBBLE, G.COBBLE, 0, 255]);
  });

  it('break ties towards the lower index', () => {
    expect(encode(groundWeights({ sand: 0.5, dirt: 0.5 }))).toEqual([G.DIRT, G.SAND, 128, 255]);
  });

  it('give every surface one weight per material', () => {
    for (const s of SURFACES) {
      expect(s.w.length).toBe(GROUND.length);
    }
  });
});
