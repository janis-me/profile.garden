import type { Did } from '@atcute/lexicons';
import { describe, expect, it } from 'vitest';
import { findPoint, type MapPoint, mapPoint } from '../src/anchors.ts';
import type { P2 } from '../src/world.ts';

const did = (i: number): Did => `did:plc:${String(i).padStart(24, 'a')}`;
/** Ten gardens in a row, 16 m apart. */
const row = Array.from({ length: 10 }, (_, i) => ({ did: did(i), x: 1000 + 16 * i, z: 500 }));
const point = mapPoint('one', { x: 1070.4, z: 520 }, row);

/** The gardens on the next map: moved as a whole, except the ones given (null: gone). */
const next =
  (by: P2, other: Readonly<Record<number, P2 | null>> = {}) =>
  (d: Did): Promise<P2 | null> => {
    const i = row.findIndex(r => r.did === d);
    const g = row[i];
    const o = other[i];
    return Promise.resolve(o === undefined && g ? { x: g.x + by.x, z: g.z + by.z } : (o ?? null));
  };

describe('mapPoint', () => {
  it('keeps whole metres and the nearest gardens in reach', () => {
    expect(point).toMatchObject({ map: 'one', x: 1070, z: 520 });
    expect(point.anchors).toHaveLength(8);
    expect(point.anchors?.[0]).toEqual({ did: did(4), dx: 6, dz: 20 });
    expect(mapPoint('one', { x: 9000, z: 9000 }, row).anchors).toEqual([]);
  });
});

describe('findPoint', () => {
  it('takes the coordinates as they are on the same map, without asking for the gardens', async () => {
    const ask = () => Promise.reject(new Error('must not be asked'));
    expect(await findPoint(point, 'one', ask)).toEqual({ x: 1070, z: 520, moved: false });
  });

  it('does not call it moved when a new map leaves the gardens in place', async () => {
    expect(await findPoint(point, 'two', next({ x: 0, z: 0 }))).toEqual({ x: 1070, z: 520, moved: false });
  });

  it('follows the gardens, whatever single ones do', async () => {
    const found = await findPoint(point, 'two', next({ x: 7000, z: -300 }, { 2: { x: 90, z: 90 }, 4: null, 5: null }));
    expect(found).toEqual({ x: 8070, z: 220, moved: true });
  });

  it('is lost when the gardens scattered, left, or never were there', async () => {
    const apart = Object.fromEntries(row.map((g, i) => [i, { x: g.x * i * 5, z: 0 }]));
    expect(await findPoint(point, 'two', next({ x: 0, z: 0 }, apart))).toBeNull();
    expect(await findPoint(point, 'two', () => Promise.resolve(null))).toBeNull();
    const alone: MapPoint = { ...point, anchors: point.anchors?.slice(0, 1) ?? [] };
    expect(await findPoint(alone, 'two', next({ x: 0, z: 0 }))).toBeNull();
    const { anchors: _anchors, ...bare } = point;
    expect(await findPoint(bare, 'two', next({ x: 0, z: 0 }))).toBeNull();
  });

  it('is lost when fewer than half of the gardens agree', async () => {
    const few = { 1: null, 2: null, 3: null, 4: null, 5: null };
    expect(await findPoint(point, 'two', next({ x: 10, z: 0 }, few))).toBeNull();
  });
});
