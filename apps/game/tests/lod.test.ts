import { FAR_TILE, FAR_TILE_CHUNKS, type Lod } from '@profile-garden/assets';
import { RENDER_CHUNK } from '@profile-garden/core';
import { describe, expect, it } from 'vitest';
import { VIEW_DISTANCE } from '../src/settings.ts';
import { GroundControl } from '../src/world/ground/control.ts';
import {
  chunkKey,
  chunksOfTile,
  FAR_TILES_FROM,
  lodFor,
  type Piece,
  piecesAround,
  RINGS,
  tileOfChunk,
} from '../src/world/lod.ts';

/** Focus points at different places in a far tile, also west and north of the origin. */
const PLACES = [
  [0, 0],
  [36, 100],
  [-1000.5, 287],
  [20_000, -31_111],
] as const;

const chunksOf = (p: Piece) => (p.lod === FAR_TILE ? chunksOfTile(p.cx, p.cz) : [p.key]);

describe('lodFor', () => {
  it('uses full detail next to the player and less with distance', () => {
    expect([0, 2, 3, 5, 6, 10].map(d => lodFor(d, [2, 5]))).toEqual([0, 0, 1, 1, 2, 2]);
  });
});

describe('piecesAround', () => {
  it('has only single chunks at the default view distance', () => {
    const pieces = piecesAround(10, 20, VIEW_DISTANCE.default, RINGS.high);
    expect(pieces.some(p => p.lod === FAR_TILE)).toBe(false);
    expect(pieces[0]).toMatchObject({ key: '0,0', lod: 0, d2: 0 });
  });

  it.each(PLACES)('covers the longest view around %d, %d once, without holes', (x, z) => {
    const pieces = piecesAround(x, z, VIEW_DISTANCE.max, RINGS.high);
    const covered = pieces.flatMap(chunksOf);
    expect(new Set(covered).size).toBe(covered.length);
    const all = new Set(covered);
    for (let a = 0; a < 360; a += 5) {
      for (let r = 0; r < VIEW_DISTANCE.max; r += RENDER_CHUNK / 2) {
        const at = (v: number, d: number) => Math.floor((v + d * r) / RENDER_CHUNK);
        expect(all.has(chunkKey(at(x, Math.cos(a)), at(z, Math.sin(a))))).toBe(true);
      }
    }
  });

  it('keeps far tiles away from the player and starts with what is near', () => {
    const pieces = piecesAround(36, 100, VIEW_DISTANCE.max, RINGS.high);
    const d = pieces.map(p => p.d2);
    expect(d).toEqual([...d].sort((a, b) => a - b));
    expect(Math.min(...pieces.filter(p => p.lod === FAR_TILE).map(p => p.d2))).toBeGreaterThanOrEqual(
      FAR_TILES_FROM ** 2,
    );
  });

  it('finds the far tile of a chunk', () => {
    expect(chunksOfTile(-4, 8)).toHaveLength(FAR_TILE_CHUNKS ** 2);
    for (const k of chunksOfTile(-4, 8)) {
      const [cx = 0, cz = 0] = k.split(',').map(Number);
      expect(tileOfChunk(cx, cz)).toBe('tile -4,8');
    }
  });
});

describe('GroundControl', () => {
  it('has room for the longest view distance, with some to spare for chunks that are being replaced', () => {
    const control = new GroundControl();
    for (const [x, z] of PLACES) {
      const pieces = piecesAround(x, z, VIEW_DISTANCE.max, RINGS.high);
      const count = (...lods: Lod[]) => pieces.filter(p => lods.includes(p.lod)).length;
      expect(count(0, 1) * 2).toBeLessThanOrEqual(control.free(0));
      expect(count(2) * 1.2).toBeLessThan(control.free(2));
      expect(count(FAR_TILE) * 1.2).toBeLessThan(control.free(FAR_TILE));
    }
  });
});
