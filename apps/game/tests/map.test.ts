import { FORMAT_VERSION, type GroupLabel, type Manifest } from '@profile-garden/core';
import { describe, expect, it, vi } from 'vitest';
import { MapControl } from '../src/map/control.ts';
import { groundScale, mapOpacity } from '../src/map/flight.ts';
import { LEVELS, levelFor, tileSize, visibleTiles } from '../src/map/levels.ts';
import { placeNames } from '../src/map/names.ts';
import { findPlaces, nearestPlace, placesOf } from '../src/map/places.ts';
import { clampView, flightPath, MIN_SCALE, toScreen, toWorldPoint, zoomAround } from '../src/map/view.ts';
import { anyPlot } from '../src/snapshot/snapshot.ts';

const size = { w: 800, h: 600 };
const bounds = { minX: 0, minZ: 0, maxX: 40_000, maxZ: 40_000 };
const group = (id: string, level: GroupLabel['level'], over: Partial<GroupLabel> = {}): GroupLabel => ({
  id,
  level,
  parent: null,
  name: '',
  keywords: [],
  description: '',
  adult: false,
  size: 10,
  x: 0,
  z: 0,
  ...over,
});

describe('map view', () => {
  it('maps the screen to the world and back', () => {
    const v = { x: 100, z: 200, s: 2 };
    expect(toScreen(v, size, 100, 200)).toEqual([400, 300]);
    const p = toWorldPoint(v, size, 10, 20);
    expect(toScreen(v, size, p.x, p.z)).toEqual([10, 20]);
  });

  it('keeps the point under the pointer while zooming', () => {
    const v = { x: 100, z: 200, s: 2 };
    const before = toWorldPoint(v, size, 700, 50);
    const after = toWorldPoint(zoomAround(v, size, 700, 50, 0.7), size, 700, 50);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.z).toBeCloseTo(before.z);
  });

  it('stays in the world, between a plot and the whole of it', () => {
    expect(clampView({ x: -5, z: 1e9, s: 0 }, bounds, size)).toEqual({ x: 0, z: 40_000, s: MIN_SCALE });
    expect(clampView({ x: 0, z: 0, s: 1e9 }, bounds, size).s).toBeCloseTo((40_000 / 600) * 1.04);
  });

  it('flies from one view to the other, zooming out on a long way', () => {
    const a = { x: 1000, z: 1000, s: 1 };
    const b = { x: 30_000, z: 9000, s: 0.5 };
    const path = flightPath(a, b, size.w);
    for (const [t, v] of [
      [0, a],
      [1, b],
    ] as const) {
      const at = path.at(t);
      expect(at.x).toBeCloseTo(v.x, 3);
      expect(at.z).toBeCloseTo(v.z, 3);
      expect(at.s).toBeCloseTo(v.s, 5);
    }
    expect(path.at(0.5).s).toBeGreaterThan(5);
  });

  it('only zooms when both views have the same middle', () => {
    const at = flightPath({ x: 5, z: 5, s: 1 }, { x: 5, z: 5, s: 4 }, size.w).at(0.5);
    expect(at).toMatchObject({ x: 5, z: 5 });
    expect(at.s).toBeCloseTo(2);
  });
});

describe('map control', () => {
  it('arrives at the end of a flight, and tells when a drag ends it early', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const c = new MapControl(bounds, { x: 1000, z: 1000, s: 1 });
    c.size = size;
    const first = c.flyTo({ x: 5000, z: 5000, s: 2 });
    for (let i = 0; i < 200; i++) {
      c.step(0.05);
    }
    expect(await first).toBe(true);
    expect(c.view).toEqual({ x: 5000, z: 5000, s: 2 });
    const second = c.flyTo({ x: 9000, z: 9000, s: 2 });
    c.step(0.05);
    c.drag(10, 0, 0.016);
    expect(await second).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('map tiles', () => {
  it('uses the finest level whose pixels are at least two screen pixels wide', () => {
    expect([0.4, 1, 1.01, 4, 5, 16, 17, 90].map(levelFor)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it('covers the view, the middle first', () => {
    const v = { x: 1000, z: 1000, s: 1 };
    const tiles = visibleTiles(0, v, size);
    const side = tileSize(LEVELS[0] ?? { m: 1, px: 1, detail: false });
    expect(tiles[0]).toMatchObject({ tx: Math.floor(1000 / side), tz: Math.floor(1000 / side) });
    expect(new Set(tiles.map(t => t.tx)).size * new Set(tiles.map(t => t.tz)).size).toBe(tiles.length);
    expect(Math.min(...tiles.map(t => t.tx)) * side).toBeLessThanOrEqual(600);
    expect((Math.max(...tiles.map(t => t.tx)) + 1) * side).toBeGreaterThanOrEqual(1400);
  });
});

describe('places', () => {
  it('names groups without a name, the same way every time and never twice', () => {
    const groups = Array.from({ length: 591 }, (_, i) => group(`L2-${i}`, 2));
    const names = placeNames(groups);
    expect(placeNames(groups)).toEqual(names);
    expect(new Set(names).size).toBe(591);
    expect(placeNames([group('a', 1, { name: 'Artists' })])).toEqual(['Artists']);
  });

  it('finds places by name and keyword, and the nearest one', () => {
    const places = placesOf({
      groups: [
        group('a', 1, { name: 'New Fern', x: 100 }),
        group('b', 1, { name: 'Fernton', size: 5, x: 900, keywords: ['music'] }),
        group('c', 0, { name: 'Vale' }),
      ],
    });
    expect(places.map(p => p.name)).toEqual(['Vale', 'New Fern', 'Fernton']);
    expect(findPlaces(places, 'fern', 5).map(p => p.name)).toEqual(['Fernton', 'New Fern']);
    expect(findPlaces(places, 'MUSIC', 5).map(p => p.id)).toEqual(['b']);
    expect(findPlaces(places, ' ', 5)).toEqual([]);
    expect(nearestPlace(places, 1, 700, 0)?.id).toBe('b');
  });

  it('lists a town once when its only neighbourhood has the same name', () => {
    const places = placesOf({ groups: [group('n', 2, { name: 'Devtown' }), group('t', 1, { name: 'Devtown' })] });
    expect(findPlaces(places, 'dev', 5).map(p => p.id)).toEqual(['t']);
  });
});

describe('the way up', () => {
  it('fades the map in only near the top', () => {
    expect([0, 0.5, 1].map(mapOpacity)).toEqual([0, 0, 1]);
  });

  it('knows the scale of the ground from above', () => {
    // 90 degrees at 100 m shows 200 m
    expect(groundScale(100, 90, 1000)).toBeCloseTo(0.2);
  });
});

describe('anyPlot', () => {
  it('picks a row of a shard', async () => {
    const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
    const snapshot = { url: 'https://garden.test/s/', manifest: { didShards: 4 } as Manifest };
    const fetchFn = vi.fn(async () => Response.json({ v: FORMAT_VERSION, plots: [[did, 7, 8]] }));
    expect(await anyPlot(snapshot, () => 0.6, fetchFn as unknown as typeof fetch)).toEqual({ did, cx: 7, cz: 8 });
    expect(fetchFn).toHaveBeenCalledWith('https://garden.test/s/dids/0002.json');
  });
});
