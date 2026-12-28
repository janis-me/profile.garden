// Two kinds of settings. Startup options come from the URL and are read once: which plot to open, plus developer
// switches. Player settings (view distance, graphics, debug) live in a store that survives reloads (localStorage) and
// apply while the game runs.
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { DeviceDefaults } from './app/device.ts';
import { PUBLISHED_MAP_PATH } from './snapshot/published.ts';

/**
 * Startup options from the URL.
 *
 * - `?plot=<handle or DID>`: start at that account's plot (the shareable link to a plot)
 * - `?debug`: show the frame statistics and the physics shapes (also on the menu's Debug page; F3 for the statistics)
 * - `?webgl`: force the WebGL2 backend
 * - `?appview=off`: no live profile requests (benchmarks)
 * - `?snapshot=<url>`: snapshot folder (default: the published map, and on the dev server `snapshot/` next to the page)
 */
export interface UrlOptions {
  plot: string | null;
  debug: boolean;
  forceWebGL: boolean;
  appview: boolean;
  snapshotUrl: string;
}

const PLOT_PARAM = 'plot';

export function readUrl(search: string, base: string): UrlOptions {
  const q = new URLSearchParams(search);
  return {
    plot: q.get(PLOT_PARAM),
    debug: q.has('debug'),
    forceWebGL: q.has('webgl'),
    appview: q.get('appview') !== 'off',
    snapshotUrl: new URL(q.get('snapshot') ?? (import.meta.env.DEV ? 'snapshot/' : PUBLISHED_MAP_PATH), base).href,
  };
}

/** The page URL pointing at a plot (or at no plot), keeping the developer switches. */
export function plotUrl(href: string, plot: string | null): URL {
  const url = new URL(href);
  if (plot === null) {
    url.searchParams.delete(PLOT_PARAM);
  } else {
    url.searchParams.set(PLOT_PARAM, plot);
  }
  return url;
}

export type Quality = 'high' | 'low';

export const VIEW_DISTANCE = { min: 150, max: 3000, step: 50, default: 760 } as const;

/** Developer views, each on its own: frame statistics (F3) and the physics shapes. */
interface DebugPrefs {
  stats: boolean;
  colliders: boolean;
}

export type DebugFlag = keyof DebugPrefs;

export interface Prefs {
  /** Meters to the farthest chunk; the fog closes in just before it. */
  viewDistance: number;
  /** `low`: no shadows, no ambient occlusion, no glow, no grass, cheaper anti-aliasing (for weak GPUs). */
  quality: Quality;
  /** A built-in gardener (avatar/gardeners.ts), or null for the account's own character where it has one. */
  character: string | null;
  /** Off silences everything at once; the volume stays as it was. */
  sound: boolean;
  /** Loudness of the sounds, 0 to 1. */
  volume: number;
  /** The tour was taken or skipped (app/tour.ts). */
  guided: boolean;
  debug: DebugPrefs;
}

interface PrefsStore extends Prefs {
  /** What the player set; only this is saved, so everything else can follow the device and later versions. */
  chosen: Partial<Prefs>;
  /** Uses the defaults for this device, except where the player chose something. */
  setDefaults(defaults: DeviceDefaults): void;
  setViewDistance(meters: number): void;
  setQuality(quality: Quality): void;
  setCharacter(character: string | null): void;
  setSound(on: boolean): void;
  setVolume(volume: number): void;
  setGuided(guided: boolean): void;
  setDebug(flag: DebugFlag, on: boolean): void;
}

const clampView = (m: number): number =>
  Number.isFinite(m) ? Math.min(VIEW_DISTANCE.max, Math.max(VIEW_DISTANCE.min, Math.round(m))) : VIEW_DISTANCE.default;

const clampVolume = (v: number): number => Math.min(1, Math.max(0, v));

const DEFAULT_PREFS: Prefs = {
  viewDistance: VIEW_DISTANCE.default,
  quality: 'high',
  character: null,
  sound: true,
  volume: 0.6,
  guided: false,
  debug: { stats: false, colliders: false },
};

const PREFS_KEY = 'profile-garden:settings';

const memory = new Map<string, string>();
const inMemory = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
};

/** localStorage, or a map for this page when it is missing or blocked (private windows, sandboxed frames, tests). */
function storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  try {
    const s = globalThis.localStorage;
    s.getItem(PREFS_KEY);
    return s;
  } catch {
    return inMemory;
  }
}

/** Player settings. The chosen ones are kept in localStorage; a stored value that is not valid falls back to the default. */
export const usePrefs = create<PrefsStore>()(
  persist(
    (set, get) => {
      const choose = (p: Partial<Prefs>) => set({ ...p, chosen: { ...get().chosen, ...p } });
      return {
        ...DEFAULT_PREFS,
        chosen: {},
        setDefaults: defaults => set({ ...defaults, ...get().chosen }),
        setViewDistance: m => choose({ viewDistance: clampView(m) }),
        setQuality: quality => choose({ quality }),
        setCharacter: character => choose({ character }),
        setSound: sound => choose({ sound }),
        setVolume: volume => choose({ volume: clampVolume(volume) }),
        setGuided: guided => choose({ guided }),
        setDebug: (flag, on) => choose({ debug: { ...get().debug, [flag]: on } }),
      };
    },
    {
      name: PREFS_KEY,
      version: 1,
      storage: createJSONStorage(storage),
      partialize: s => s.chosen,
      merge: (stored, current) => {
        const chosen = cleanPrefs(stored);
        return { ...current, ...chosen, chosen };
      },
    },
  ),
);

/** Only the fields of `stored` that are valid settings. */
export function cleanPrefs(stored: unknown): Partial<Prefs> {
  if (typeof stored !== 'object' || stored === null) {
    return {};
  }
  const s = stored as Record<string, unknown>;
  const out: Partial<Prefs> = {};
  if (typeof s.viewDistance === 'number') {
    out.viewDistance = clampView(s.viewDistance);
  }
  if (s.quality === 'high' || s.quality === 'low') {
    out.quality = s.quality;
  }
  if (typeof s.character === 'string') {
    out.character = s.character;
  }
  if (typeof s.sound === 'boolean') {
    out.sound = s.sound;
  }
  if (typeof s.volume === 'number' && Number.isFinite(s.volume)) {
    out.volume = clampVolume(s.volume);
  }
  if (typeof s.guided === 'boolean') {
    out.guided = s.guided;
  }
  if (typeof s.debug === 'object' && s.debug !== null) {
    const d = s.debug as Record<string, unknown>;
    out.debug = { stats: d.stats === true, colliders: d.colliders === true };
  }
  return out;
}
