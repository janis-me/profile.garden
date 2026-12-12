import { describe, expect, it } from 'vitest';
import { encodeElev, type Macro, readMacro, writeMacro } from '../src/macro.ts';
import { chunkGridHas, decodeBitmap, didShard, didShardFile, encodeBitmap } from '../src/snapshot.ts';

describe('macro raster', () => {
  it('round-trips through the PGMR format', () => {
    const n = 6;
    const m: Macro = {
      width: 3,
      height: 2,
      cell: 72,
      originX: -288,
      originZ: 576,
      baseDm: Uint16Array.from({ length: n }, (_, i) => encodeElev(i * 3.5 - 4)),
      dist: Uint8Array.from({ length: n }, (_, i) => i * 40),
      hill: Uint8Array.from({ length: n }, (_, i) => 255 - i),
      mtn: Uint8Array.from({ length: n }, (_, i) => i),
    };
    const bytes = writeMacro(m);
    const back = readMacro(bytes.buffer.slice(0) as ArrayBuffer);
    expect({
      ...back,
      baseDm: [...back.baseDm],
      dist: [...back.dist],
      hill: [...back.hill],
      mtn: [...back.mtn],
    }).toEqual({ ...m, baseDm: [...m.baseDm], dist: [...m.dist], hill: [...m.hill], mtn: [...m.mtn] });
  });

  it('rejects a truncated file', () => {
    expect(() => readMacro(new ArrayBuffer(10))).toThrow('not a PGMR raster');
  });
});

describe('chunk bitmap', () => {
  it('finds exactly the chunks that were set', () => {
    const grid = { originX: -3, originZ: 2, width: 5, height: 4, present: '' };
    const bits = new Uint8Array(Math.ceil((grid.width * grid.height) / 8));
    const set = [
      [-3, 2],
      [1, 5],
      [0, 3],
    ];
    for (const [cx = 0, cz = 0] of set) {
      const bit = (cz - grid.originZ) * grid.width + (cx - grid.originX);
      bits[bit >> 3] = (bits[bit >> 3] ?? 0) | (1 << (bit & 7));
    }
    const decoded = decodeBitmap(encodeBitmap(bits));
    const found: number[][] = [];
    for (let cz = 0; cz < 8; cz++) {
      for (let cx = -5; cx < 3; cx++) {
        if (chunkGridHas(grid, decoded, cx, cz)) {
          found.push([cx, cz]);
        }
      }
    }
    expect(found).toEqual([
      [-3, 2],
      [0, 3],
      [1, 5],
    ]);
  });
});

describe('DID index', () => {
  it('spreads DIDs evenly over the shards', () => {
    const shards = 16;
    const counts = new Array<number>(shards).fill(0);
    for (let i = 0; i < 16000; i++) {
      const s = didShard(`did:plc:${i.toString(36).padStart(24, 'x')}`, shards);
      counts[s] = (counts[s] ?? 0) + 1;
    }
    expect(Math.min(...counts)).toBeGreaterThan(800);
    expect(Math.max(...counts)).toBeLessThan(1200);
  });

  it('names shard files by their hex number', () => {
    expect(didShardFile(0)).toBe('0000.json');
    expect(didShardFile(4095)).toBe('0fff.json');
  });
});
