/**
 * Settings from the URL, read once at startup. The game has no settings UI yet.
 *
 * - `?walk`: start as a walking character instead of the free-fly camera
 * - `?at=<handle or DID>`: start at that account's plot
 * - `?webgl`: force the WebGL2 backend
 * - `?appview=off`: no live profile requests (benchmarks)
 * - `?view=<meters>`: view distance
 * - `?snapshot=<url>`: snapshot folder (default: `snapshot/` next to the page)
 * - `?quality=low`: no shadows and no ambient occlusion, cheaper anti-aliasing (for weak GPUs)
 */
export interface Settings {
  mode: 'fly' | 'walk';
  at: string | null;
  forceWebGL: boolean;
  appview: boolean;
  viewDistance: number;
  snapshotUrl: string;
  quality: 'high' | 'low';
}

const DEFAULT_VIEW_DISTANCE = 760;
const MIN_VIEW_DISTANCE = 150;
const MAX_VIEW_DISTANCE = 1500;

export function readSettings(search: string, base: string): Settings {
  const q = new URLSearchParams(search);
  const view = Number(q.get('view') ?? DEFAULT_VIEW_DISTANCE);
  return {
    mode: q.has('walk') ? 'walk' : 'fly',
    at: q.get('at'),
    forceWebGL: q.has('webgl'),
    appview: q.get('appview') !== 'off',
    viewDistance: Number.isFinite(view)
      ? Math.min(MAX_VIEW_DISTANCE, Math.max(MIN_VIEW_DISTANCE, view))
      : DEFAULT_VIEW_DISTANCE,
    snapshotUrl: new URL(q.get('snapshot') ?? 'snapshot/', base).href,
    quality: q.get('quality') === 'low' ? 'low' : 'high',
  };
}
