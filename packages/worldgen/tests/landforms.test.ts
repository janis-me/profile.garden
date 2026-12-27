import { encodeElev, type Macro, RENDER_CHUNK, WATER_LEVEL } from '@profile-garden/core';
import { describe, expect, it } from 'vitest';
import {
  chunkFeatures,
  createCtx,
  createWorld,
  fromSpawn,
  height,
  K,
  newSample,
  PLAZA_RADIUS,
  ROAD_DIRECTION,
  ROAD_HALF,
  SKATE_GROUND,
  type Spawn,
  STRIDE,
  sample,
  spawnOf,
  spawnStart,
  toSpawn,
} from '../src/index.ts';

const ROAD = { x: 100 + 60, z: 50 + 80, town: 'L1-0' };
const landform = { kind: 'spawn' as const, x: 100, z: 50, radius: 50, road: ROAD };
const spawn = spawnOf([landform]) as Spawn;

/** Flat dry land without towns. */
function plain(): Macro {
  const n = 16 * 16;
  return {
    width: 16,
    height: 16,
    cell: 72,
    originX: -500,
    originZ: -500,
    baseDm: new Uint16Array(n).fill(encodeElev(60)),
    dist: new Uint8Array(n).fill(255),
    hill: new Uint8Array(n),
    mtn: new Uint8Array(n),
  };
}

/** Everything that stands within 120 m of the start, in its local frame. */
function props(): { kind: number; x: number; z: number }[] {
  const ctx = createCtx(createWorld(7, plain(), [landform]), null);
  const out: { kind: number; x: number; z: number }[] = [];
  const from = (v: number) => Math.floor((v - 120) / RENDER_CHUNK);
  const to = (v: number) => Math.floor((v + 120) / RENDER_CHUNK);
  for (let cz = from(spawn.z); cz <= to(spawn.z); cz++) {
    for (let cx = from(spawn.x); cx <= to(spawn.x); cx++) {
      const f = chunkFeatures(ctx, cx * RENDER_CHUNK, cz * RENDER_CHUNK, RENDER_CHUNK, () => -1);
      for (let i = 0; i < f.length; i += STRIDE) {
        out.push({ kind: f[i] ?? -1, ...toSpawn(spawn, f[i + 1] ?? 0, f[i + 3] ?? 0, { x: 0, z: 0 }) });
      }
    }
  }
  return out;
}

describe('the start', () => {
  it('is turned so that the road always leaves it at the same side', () => {
    expect(spawn.road).toBeCloseTo(100);
    const end = fromSpawn(spawn, { x: ROAD_DIRECTION.x * spawn.road, z: ROAD_DIRECTION.z * spawn.road });
    expect(end.x).toBeCloseTo(ROAD.x, 2);
    expect(end.z).toBeCloseTo(ROAD.z, 2);
    const back = toSpawn(spawn, end.x, end.z, { x: 0, z: 0 });
    expect(back.x).toBeCloseTo(ROAD_DIRECTION.x * 100, 2);
    const start = spawnStart(spawn);
    expect(Math.hypot(start.x - spawn.x, start.z - spawn.z)).toBeCloseTo(PLAZA_RADIUS + 5);
  });

  it('is not turned without a road', () => {
    const alone = spawnOf([{ ...landform, road: null }]) as Spawn;
    expect(alone.road).toBe(0);
    expect(alone.cos).toBeCloseTo(1, 4);
    expect(alone.sin).toBeCloseTo(0, 4);
  });

  it('paves the road to its end and the ground of the skate park', () => {
    const ctx = createCtx(createWorld(7, plain(), [landform]), null);
    const at = (x: number, z: number) => {
      const p = fromSpawn(spawn, { x, z });
      return { ...sample(ctx, p.x, p.z, newSample()) };
    };
    for (const d of [20, 45, 70, 98]) {
      expect(at(ROAD_DIRECTION.x * d, ROAD_DIRECTION.z * d).paved).toBeGreaterThan(0.9);
    }
    expect(at(ROAD_DIRECTION.x * 110, ROAD_DIRECTION.z * 110).paved).toBe(0);
    expect(at(SKATE_GROUND.x, SKATE_GROUND.z + 20).paved).toBe(1);
    expect(at(SKATE_GROUND.x, SKATE_GROUND.z + 30).paved).toBe(0);
  });

  it('keeps plants and benches off the road and the skate park', () => {
    const all = props();
    const ramps = all.filter(p => p.kind === K.RAMP);
    expect(ramps.length).toBeGreaterThan(8);
    for (const { x, z } of ramps) {
      expect(Math.abs(x - SKATE_GROUND.x)).toBeLessThan(SKATE_GROUND.halfX - 1.5);
      expect(Math.abs(z - SKATE_GROUND.z)).toBeLessThan(SKATE_GROUND.halfZ - 2);
    }
    const lamps = all.filter(p => p.kind === K.LAMP).length;
    expect(lamps).toBeGreaterThan(8);
    const beside = ({ x, z }: { x: number; z: number }) => Math.abs(x * ROAD_DIRECTION.z - z * ROAD_DIRECTION.x);
    const along = ({ x, z }: { x: number; z: number }) => x * ROAD_DIRECTION.x + z * ROAD_DIRECTION.z;
    const onRoad = all.filter(p => along(p) > 0 && along(p) < spawn.road && beside(p) < ROAD_HALF);
    expect(onRoad.filter(p => p.kind !== K.FOUNTAIN)).toEqual([]);
    const skaters: number[] = [K.RAMP, K.LAMP, K.BENCH];
    const { x: sx, z: sz, halfX, halfZ } = SKATE_GROUND;
    const inPark = all.filter(p => Math.abs(p.x - sx) < halfX && Math.abs(p.z - sz) < halfZ);
    expect(inPark.filter(p => !skaters.includes(p.kind))).toEqual([]);
    expect(height(createCtx(createWorld(7, plain(), [landform]), null), spawn.x, spawn.z)).toBeGreaterThan(WATER_LEVEL);
  });
});
