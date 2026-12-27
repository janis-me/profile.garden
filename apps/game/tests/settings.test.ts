import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanPrefs, plotUrl, readUrl, usePrefs, VIEW_DISTANCE } from '../src/settings.ts';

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
    expect(cleanPrefs({ guided: true })).toEqual({ guided: true });
    expect(cleanPrefs({ guided: 1 })).toEqual({});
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

  describe('saved ones', () => {
    const KEY = 'profile-garden:settings';
    const saved = new Map<string, string>();
    /** The store as a page has it that opens with these settings saved. */
    const open = async (state?: unknown) => {
      if (state) {
        saved.set(KEY, JSON.stringify({ version: 1, state }));
      }
      vi.resetModules();
      return (await import('../src/settings.ts')).usePrefs;
    };
    const stored = (): unknown => JSON.parse(saved.get(KEY) ?? '{}').state;

    beforeEach(() => {
      saved.clear();
      vi.stubGlobal('localStorage', {
        getItem: (k: string) => saved.get(k) ?? null,
        setItem: (k: string, v: string) => saved.set(k, v),
        removeItem: (k: string) => saved.delete(k),
      });
      return () => vi.unstubAllGlobals();
    });

    it('are only what the player chose, not the defaults of the device', async () => {
      const prefs = await open();
      prefs.getState().setDefaults({ quality: 'low', viewDistance: 500 });
      prefs.getState().setVolume(0.2);
      expect(prefs.getState()).toMatchObject({ quality: 'low', viewDistance: 500, volume: 0.2 });
      expect(stored()).toEqual({ volume: 0.2 });
      // the same player on a better device
      const next = await open();
      next.getState().setDefaults({ quality: 'high', viewDistance: 760 });
      expect(next.getState()).toMatchObject({ quality: 'high', viewDistance: 760, volume: 0.2 });
    });

    it('win over the defaults of the device, also those of older versions', async () => {
      const old = { viewDistance: 900, quality: 'high', character: null, volume: 0.6, debug: { stats: false } };
      const prefs = await open(old);
      prefs.getState().setDefaults({ quality: 'low', viewDistance: 500 });
      expect(prefs.getState()).toMatchObject({ quality: 'high', viewDistance: 900 });
      prefs.getState().setQuality('low');
      expect(stored()).toMatchObject({ quality: 'low', viewDistance: 900 });
    });
  });

  it('clamps view distances set at runtime', () => {
    usePrefs.getState().setViewDistance(Number.NaN);
    expect(usePrefs.getState().viewDistance).toBe(VIEW_DISTANCE.default);
    usePrefs.getState().setViewDistance(321.4);
    expect(usePrefs.getState().viewDistance).toBe(321);
  });
});
