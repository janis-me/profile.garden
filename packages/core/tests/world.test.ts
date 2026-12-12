import { describe, expect, it } from 'vitest';
import {
  AXIS_X,
  AXIS_Z,
  BLOCK_X,
  BLOCK_Z,
  blockStart,
  CELL,
  CELL_PITCH_X,
  CELL_PITCH_Z,
  cellBit,
  cellStart,
  DATA_CHUNK,
  gapWidth,
  locate,
  MACRO_CELL,
  newLocated,
  type P2,
  RENDER_CHUNK,
  toLattice,
  toWorld,
  WARP_AMP,
} from '../src/world.ts';

describe('lattice', () => {
  it('keeps render chunks and macro cells whole divisors of data chunks', () => {
    expect(DATA_CHUNK % RENDER_CHUNK).toBe(0);
    expect(DATA_CHUNK % MACRO_CELL).toBe(0);
  });

  it('separates blocks by the gap of their street kind', () => {
    for (const axis of [AXIS_X, AXIS_Z]) {
      for (let b = -20; b < 20; b++) {
        expect(blockStart(axis, b + 1) - blockStart(axis, b)).toBe(axis.pad + gapWidth(axis, b));
      }
    }
  });

  it('has the mean cell pitch of doc 62 (17.75 m along x, 19.875 m along z)', () => {
    expect(CELL_PITCH_X).toBe(17.75);
    expect(CELL_PITCH_Z).toBe(19.875);
  });

  it('locates every cell start back to its block and offset', () => {
    const out = newLocated();
    for (const [axis, cells] of [
      [AXIS_X, BLOCK_X],
      [AXIS_Z, BLOCK_Z],
    ] as const) {
      for (let c = -50; c < 50; c++) {
        const b = Math.floor(c / cells);
        locate(axis, cellStart(axis, c) + 0.5, out);
        expect(out).toEqual({ block: b, off: (c - b * cells) * CELL + 0.5, inPad: true });
      }
      locate(axis, blockStart(axis, 3) + axis.pad + 0.5, out);
      expect(out.inPad).toBe(false);
      expect(out.block).toBe(3);
    }
  });

  it('gives each cell of a block its own mask bit', () => {
    const bits = new Set<number>();
    for (let cz = -2; cz < 0; cz++) {
      for (let cx = -4; cx < 0; cx++) {
        bits.add(cellBit(cx, cz));
      }
    }
    expect([...bits].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
});

describe('warp', () => {
  const seed = 20261209;

  it('displaces by at most WARP_AMP per axis', () => {
    const p: P2 = { x: 0, z: 0 };
    for (let i = 0; i < 500; i++) {
      const x = i * 37.3 - 9000;
      const z = i * 53.1 - 12000;
      toLattice(seed, x, z, p);
      expect(Math.abs(p.x - x)).toBeLessThanOrEqual(WARP_AMP);
      expect(Math.abs(p.z - z)).toBeLessThanOrEqual(WARP_AMP);
    }
  });

  it('inverts to below a millimetre', () => {
    const w: P2 = { x: 0, z: 0 };
    const p: P2 = { x: 0, z: 0 };
    for (let i = 0; i < 500; i++) {
      const px = i * 41.7 - 10000;
      const pz = i * 29.9 - 7000;
      toWorld(seed, px, pz, w);
      toLattice(seed, w.x, w.z, p);
      expect(Math.abs(p.x - px)).toBeLessThan(1e-3);
      expect(Math.abs(p.z - pz)).toBeLessThan(1e-3);
    }
  });
});
