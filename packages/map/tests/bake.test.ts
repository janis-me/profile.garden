import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Chunk,
  cellToWorld,
  chunkGridHas,
  chunkSchema,
  DATA_CHUNK,
  decodeBitmap,
  didShard,
  didShardSchema,
  hash01,
  hash32,
  labelsSchema,
  manifestSchema,
  RENDER_CHUNK,
  readMacro,
  WATER_LEVEL,
} from '@profile-garden/core';
import {
  buildGrid,
  type ChunkTerrainData,
  chunkFeatures,
  createCtx,
  createWorld,
  K,
  LOT,
  natural,
  newSample,
  PLAZA_RADIUS,
  sample,
  spawnOf,
  type World,
} from '@profile-garden/worldgen';
import { beforeAll, describe, expect, it } from 'vitest';
import { bake, type Snapshot } from '../src/bake/index.ts';
import { type BakeInput, readExport } from '../src/bake/input.ts';

const SEED = 7;

/** Two towns of plots on the cell lattice, grouped by town (city) and half-town (neighbourhood), and a spawn between. */
function syntheticInput(): BakeInput {
  const cells: number[] = [];
  const dids: string[] = [];
  const membership: number[] = [];
  const towns = [
    { cx: 0, cz: 0, r: 22 },
    { cx: 95, cz: 40, r: 16 },
  ];
  towns.forEach((t, town) => {
    for (let dz = -t.r; dz <= t.r; dz++) {
      for (let dx = -t.r; dx <= t.r; dx++) {
        const d = Math.sqrt(dx * dx + dz * dz) / t.r;
        if (d > 1 || hash01(hash32(SEED, t.cx + dx, t.cz + dz, 1)) > 0.85 - 0.6 * d) {
          continue;
        }
        cells.push(t.cx + dx, t.cz + dz);
        dids.push(`did:plc:${String(dids.length).padStart(24, 'q')}`);
        membership.push(0, town, town * 2 + (dx < 0 ? 0 : 1));
      }
    }
  });
  const group = (level: number, n: number, parent: string | null) => ({
    id: `L${level}-${n}`,
    level,
    parent,
    size: 0,
    name: level === 1 ? `Town ${n}` : '',
    keywords: [],
    description: '',
    adult: level === 1 && n === 1,
  });
  return {
    accounts: dids.length,
    cells: Int32Array.from(cells),
    dids,
    membership: Int32Array.from(membership),
    groups: [
      group(0, 0, null),
      group(1, 0, 'L0-0'),
      group(1, 1, 'L0-0'),
      ...[0, 1, 2, 3].map(n => group(2, n, `L1-${n >> 1}`)),
    ],
    attribution: ['test data'],
    landforms: [{ kind: 'spawn', cell: [30, 10], radius_m: 50 }],
  };
}

let input: BakeInput;
let snap: Snapshot;
let world: World;

beforeAll(() => {
  input = syntheticInput();
  snap = bake(input, { seed: SEED, snapshotVersion: 'test', createdAt: '2026-12-11T00:00:00.000Z' });
  const bytes = snap.macro;
  world = createWorld(
    SEED,
    readMacro(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer),
    snap.manifest.landforms,
  );
});

describe('bake', () => {
  it('writes files that match the snapshot schema', () => {
    expect(() => manifestSchema.parse(snap.manifest)).not.toThrow();
    expect(() => labelsSchema.parse(snap.labels)).not.toThrow();
    for (const chunk of snap.chunks.values()) {
      chunkSchema.parse(chunk);
    }
    for (const shard of snap.shards) {
      didShardSchema.parse(shard);
    }
  });

  it('keeps which places are for adults', () => {
    expect(snap.labels.groups.filter(g => g.adult).map(g => g.id)).toEqual(['L1-1']);
  });

  it('puts every plot in exactly one chunk listed in the manifest', () => {
    const bitmap = decodeBitmap(snap.manifest.chunks.present);
    let plots = 0;
    for (const [key, chunk] of snap.chunks) {
      const [cx = 0, cz = 0] = key.split('_').map(Number);
      expect(chunkGridHas(snap.manifest.chunks, bitmap, cx, cz)).toBe(true);
      plots += chunk.plots.length;
    }
    expect(plots).toBe(input.accounts);
  });

  it('finds every plot through the DID index', () => {
    input.dids.forEach((did, i) => {
      const shard = snap.shards[didShard(did, snap.manifest.didShards)];
      expect(shard?.plots.find(p => p[0] === did)).toEqual([did, input.cells[i * 2], input.cells[i * 2 + 1]]);
    });
  });

  it('labels every group on one of its own plots', () => {
    const groups = snap.labels.groups;
    expect(groups.map(g => [g.id, g.size])).toEqual(
      input.groups.map(g => [g.id, g.level === 0 ? input.accounts : expect.any(Number)]),
    );
  });

  it('starts the player on the spawn green', () => {
    const [green] = snap.manifest.landforms;
    expect(green?.kind).toBe('spawn');
    const { x, z } = snap.manifest.spawn;
    const gx = green?.x ?? 0;
    const gz = green?.z ?? 0;
    expect(Math.hypot(x - gx, z - gz)).toBeLessThan(PLAZA_RADIUS + 6);
  });

  it('leads a road from the green to a street of the town, over no block', () => {
    const spawn = spawnOf(snap.manifest.landforms);
    const end = snap.manifest.landforms[0]?.road;
    if (!(spawn && end)) {
      throw new Error('no road');
    }
    expect(spawn.road).toBeGreaterThan(spawn.radius);
    const ctx = createCtx(world, { blocks: [...snap.chunks.values()].flatMap(c => c.blocks) });
    const s = newSample();
    for (let t = 0; t <= 1; t += 0.02) {
      const [x, z] = [spawn.x + (end.x - spawn.x) * t, spawn.z + (end.z - spawn.z) * t];
      sample(ctx, x, z, s);
      expect([s.lot, s.paved > 0.5]).toEqual([LOT.NONE, true]);
    }
    expect(s.city).toBe(1);
  });

  it('puts a fountain in the middle of the spawn plaza', () => {
    const [green] = snap.manifest.landforms;
    const x = green?.x ?? 0;
    const z = green?.z ?? 0;
    const x0 = Math.floor(x / RENDER_CHUNK) * RENDER_CHUNK;
    const z0 = Math.floor(z / RENDER_CHUNK) * RENDER_CHUNK;
    const ctx = createCtx(
      world,
      snap.chunks.get(`${Math.floor(x / DATA_CHUNK)}_${Math.floor(z / DATA_CHUNK)}`) ?? null,
    );
    const f = chunkFeatures(ctx, x0, z0, RENDER_CHUNK, () => 0);
    const kinds = Array.from({ length: f.length / 8 }, (_, i) => f[i * 8]);
    expect(kinds).toContain(K.FOUNTAIN);
    expect(kinds).toContain(K.BENCH);
  });

  it('surrounds the land with a sea that no plot is near', () => {
    const { minX, minZ, maxX, maxZ } = snap.manifest.bounds;
    const ground = (x: number, z: number) => natural(world, x, z);
    for (let t = 0; t <= 1; t += 0.05) {
      const x = minX + (maxX - minX) * t;
      const z = minZ + (maxZ - minZ) * t;
      for (const [ex, ez] of [
        [x, minZ],
        [x, maxZ],
        [minX, z],
        [maxX, z],
      ] as const) {
        expect(ground(ex, ez)).toBeLessThan(WATER_LEVEL - 5);
      }
    }
    const p = { x: 0, z: 0 };
    for (let i = 0; i < input.accounts; i++) {
      cellToWorld(SEED, input.cells[i * 2] ?? 0, input.cells[i * 2 + 1] ?? 0, p);
      const block = Math.max(...[-150, 0, 150].map(d => ground(p.x + d, p.z)));
      expect(block).toBeGreaterThan(WATER_LEVEL);
    }
  });

  it('starts the player in front of the largest city without a planned spawn', () => {
    const plain = bake({ ...input, landforms: [] }, { seed: SEED, snapshotVersion: 'test' });
    const largest = plain.labels.groups.filter(g => g.level === 1).sort((a, b) => b.size - a.size)[0];
    const { x, z } = plain.manifest.spawn;
    expect(plain.manifest.landforms).toEqual([]);
    expect(Math.hypot(x - (largest?.x ?? 0), z - (largest?.z ?? 0))).toBeLessThan(15);
  });
});

describe('chunk locality', () => {
  const file = (dcx: number, dcz: number): ChunkTerrainData | null => snap.chunks.get(`${dcx}_${dcz}`) ?? null;
  const own = (x0: number, z0: number) =>
    createCtx(world, file(Math.floor(x0 / DATA_CHUNK), Math.floor(z0 / DATA_CHUNK)));
  const per = DATA_CHUNK / RENDER_CHUNK;

  it('gives identical border heights on both sides of every data chunk border', () => {
    const { originX, originZ, width, height } = snap.manifest.chunks;
    let pairs = 0;
    const mismatches: string[] = [];
    const segs = 18;
    const grid = (cx: number, cz: number) =>
      buildGrid(own(cx * RENDER_CHUNK, cz * RENDER_CHUNK), cx * RENDER_CHUNK, cz * RENDER_CHUNK, RENDER_CHUNK, segs);
    const n = segs + 1;
    for (let dz = 0; dz < height; dz++) {
      for (let dx = 0; dx < width - 1; dx++) {
        for (let k = 0; k < per; k++) {
          const cx = (originX + dx) * per + per - 1;
          const cz = (originZ + dz) * per + k;
          const a = grid(cx, cz);
          const b = grid(cx + 1, cz);
          pairs++;
          for (let j = 0; j < n; j++) {
            if (a.heights[j * n + segs] !== b.heights[j * n]) {
              mismatches.push(`${cx},${cz} east`);
              break;
            }
          }
        }
      }
    }
    expect(pairs).toBeGreaterThan(100);
    expect(mismatches).toEqual([]);
  });

  it('builds the same features from a chunk file as from all files merged', () => {
    const merged: ChunkTerrainData = { blocks: [] };
    const seenBlocks = new Set<string>();
    for (const c of snap.chunks.values() as Iterable<Chunk>) {
      for (const b of c.blocks) {
        if (!seenBlocks.has(`${b[0]},${b[1]}`)) {
          seenBlocks.add(`${b[0]},${b[1]}`);
          merged.blocks.push(b);
        }
      }
    }
    const ref = (x: number, z: number) => x * 7 + z;
    let chunks = 0;
    let instances = 0;
    const differ: string[] = [];
    for (const key of snap.chunks.keys()) {
      const [dcx = 0, dcz = 0] = key.split('_').map(Number);
      // one render chunk per data chunk, in a corner, where the ring matters most
      const x0 = dcx * DATA_CHUNK;
      const z0 = dcz * DATA_CHUNK;
      const a = chunkFeatures(own(x0, z0), x0, z0, RENDER_CHUNK, ref);
      const b = chunkFeatures(createCtx(world, merged), x0, z0, RENDER_CHUNK, ref);
      chunks++;
      instances += a.length / 8;
      if (a.length !== b.length || a.some((v, i) => v !== b[i])) {
        differ.push(key);
      }
    }
    expect(chunks).toBeGreaterThan(20);
    expect(instances).toBeGreaterThan(1000);
    expect(differ).toEqual([]);
  });
});

describe('readExport', () => {
  const exportWith = (placement: object) => {
    const dir = mkdtempSync(join(tmpdir(), 'export-'));
    writeFileSync(join(dir, 'export.json'), JSON.stringify({ accounts: 0, attribution: [], placement }));
    return dir;
  };

  it('rejects a placement made with another cell pitch', () => {
    expect(() => readExport(exportWith({ cell_pitch: [18, 18], block: [4, 2] }))).toThrow('rerun placement');
  });

  it('rejects a placement made with another block shape', () => {
    expect(() => readExport(exportWith({ cell_pitch: [17.75, 19.875], block: [2, 2] }))).toThrow('rerun placement');
  });
});
