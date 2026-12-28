import { cellToWorld, encodeElev, FORMAT_VERSION, type Manifest, WATER_LEVEL, writeMacro } from '@profile-garden/core';
import { expect, it, vi } from 'vitest';
import { landingAt } from '../src/map/landing.ts';
import type { Snapshot } from '../src/snapshot/snapshot.ts';

const WIDTH = 32;
const CELL_M = 72;

/** Land 40 m high, with deep water west of x = `shore`. One data chunk, at the origin, can have gardens. */
function land(shore: number): Snapshot {
  const n = WIDTH * WIDTH;
  const origin = (-WIDTH / 2) * CELL_M;
  const baseDm = Uint16Array.from({ length: n }, (_, i) =>
    encodeElev(origin + (i % WIDTH) * CELL_M < shore ? WATER_LEVEL - 20 : 40),
  );
  const flat = { width: WIDTH, height: WIDTH, cell: CELL_M, originX: origin, originZ: origin };
  const macro = writeMacro({
    ...flat,
    baseDm,
    dist: new Uint8Array(n),
    hill: new Uint8Array(n),
    mtn: new Uint8Array(n),
  });
  const chunks = { originX: 0, originZ: 0, width: 1, height: 1, present: btoa('\u0001') };
  return {
    url: 'https://map.test/',
    manifest: { seed: 5, chunks, landforms: [] } as unknown as Manifest,
    labels: { groups: [] },
    macro: macro.slice().buffer,
  };
}

const plots = [
  [0, 0, 'did:plc:aliceaaaaaaaaaaaaaaaaaaa'],
  [1, 1, 'did:plc:bobaaaaaaaaaaaaaaaaaaaaa'],
];
vi.stubGlobal('fetch', () =>
  Promise.resolve(
    Response.json({ v: FORMAT_VERSION, chunks: { '0_0': { plots, blocks: [[0, 0, 410, 0b00100001]] } } }),
  ),
);

const far = (a: { x: number; z: number } | null, b: { x: number; z: number }) => a && Math.hypot(a.x - b.x, a.z - b.z);

it('lands close to a point on open land', async () => {
  const at = { x: -300, z: -300 };
  expect(far(await landingAt(land(-9999), at.x, at.z), at)).toBeLessThan(15);
});

it('goes ashore from the water, and nowhere when there is no land near', async () => {
  const world = land(0);
  const spot = await landingAt(world, -120, -300);
  expect(spot?.x).toBeGreaterThan(-90);
  expect(await landingAt(world, -900, -300)).toBeNull();
});

it('stands beside the gardens and not in them', async () => {
  const at = cellToWorld(5, 1, 1, { x: 0, z: 0 });
  const spot = await landingAt(land(-9999), at.x, at.z);
  expect(far(spot, at)).toBeGreaterThan(8);
  expect(far(spot, at)).toBeLessThan(70);
});
