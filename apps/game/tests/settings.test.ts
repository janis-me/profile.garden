import { describe, expect, it } from 'vitest';
import { cleanPrefs, plotUrl, readUrl, usePrefs, VIEW_DISTANCE } from '../src/settings.ts';
import { lodFor } from '../src/world/lod.ts';

describe('readUrl', () => {
  it('has defaults for an empty query', () => {
    expect(readUrl('', 'https://garden.test/play/')).toEqual({
      plot: null,
      debug: false,
      forceWebGL: false,
      appview: true,
      snapshotUrl: 'https://garden.test/play/snapshot/',
    });
  });

  it('reads every option', () => {
    expect(readUrl('?plot=alice.test&debug&webgl&appview=off&snapshot=/maps/v2/', 'https://garden.test/')).toEqual({
      plot: 'alice.test',
      debug: true,
      forceWebGL: true,
      appview: false,
      snapshotUrl: 'https://garden.test/maps/v2/',
    });
  });

  it('builds plot links that keep the other options', () => {
    expect(plotUrl('https://garden.test/?snapshot=x/&plot=bob.test', 'alice.test').href).toBe(
      'https://garden.test/?snapshot=x%2F&plot=alice.test',
    );
    expect(plotUrl('https://garden.test/?plot=bob.test', null).href).toBe('https://garden.test/');
  });
});

describe('player settings', () => {
  it('keeps only valid stored fields and clamps the view distance', () => {
    expect(cleanPrefs({ viewDistance: 99999, quality: 'ultra', debug: { stats: true, x: 1 }, extra: 1 })).toEqual({
      viewDistance: VIEW_DISTANCE.max,
      debug: { stats: true, colliders: false },
    });
    expect(cleanPrefs({ debug: true })).toEqual({});
    expect(cleanPrefs('garbage')).toEqual({});
    expect(cleanPrefs({ volume: 3 })).toEqual({ volume: 1 });
    expect(cleanPrefs({ volume: 'loud' })).toEqual({});
    expect(cleanPrefs({ sound: false, volume: 0.4 })).toEqual({ sound: false, volume: 0.4 });
    expect(cleanPrefs({ sound: 'off' })).toEqual({});
    expect(cleanPrefs({ viewDistance: 10, quality: 'low' })).toEqual({
      viewDistance: VIEW_DISTANCE.min,
      quality: 'low',
    });
  });

  it('switches one debug view without touching the others', () => {
    usePrefs.getState().setDebug('colliders', true);
    usePrefs.getState().setDebug('stats', false);
    expect(usePrefs.getState().debug).toEqual({ stats: false, colliders: true });
  });

  it('clamps view distances set at runtime', () => {
    usePrefs.getState().setViewDistance(Number.NaN);
    expect(usePrefs.getState().viewDistance).toBe(VIEW_DISTANCE.default);
    usePrefs.getState().setViewDistance(321.4);
    expect(usePrefs.getState().viewDistance).toBe(321);
  });
});

describe('lodFor', () => {
  it('uses full detail next to the player and less with distance', () => {
    expect([0, 2, 3, 5, 6, 10].map(d => lodFor(d, [2, 5]))).toEqual([0, 0, 1, 1, 2, 2]);
  });
});
