// The keys that open and close windows: Esc goes back, or opens the hub from the game; B goes back; M, P and C open their
// window directly and close it again; / opens the map at its search field. F3 shows or hides the frame statistics.
import { useEffect } from 'react';
import { useFlight } from '../map/flight.ts';
import { KEYS } from '../player/keys.ts';
import { typing } from '../player/state.ts';
import { usePrefs } from '../settings.ts';
import { look, useUi } from './ui.ts';
import type { WindowId } from './windowStack.ts';

/** An Esc this soon after mouse look ended was the key that ended it (ms). */
const LOOK_ESC_MS = 300;

export const WINDOW_KEYS: Partial<Record<WindowId, { code: string; label: string }>> = {
  hub: { code: 'Escape', label: 'Esc' },
  map: { code: KEYS.map, label: 'M' },
  photo: { code: KEYS.photo, label: 'P' },
  character: { code: 'KeyC', label: 'C' },
};

const BY_CODE = new Map(Object.entries(WINDOW_KEYS).map(([id, k]) => [k.code, id as WindowId]));

function onEscape(): void {
  // with mouse look on, Esc belongs to the browser, which ends it; MouseLook opens the hub then
  if (document.pointerLockElement || performance.now() - look.endedAt < LOOK_ESC_MS) {
    return;
  }
  const ui = useUi.getState();
  if (ui.windows.length > 0) {
    // also from a search field or a slider of the window
    ui.back();
  } else if (!typing()) {
    ui.openWindow('hub');
  }
}

export function useWindowKeys(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      // a held key repeats, and only the press itself counts
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (e.code === 'Escape') {
        onEscape();
        return;
      }
      if (typing()) {
        return;
      }
      if (e.code === 'F3') {
        e.preventDefault();
        const prefs = usePrefs.getState();
        prefs.setDebug('stats', !prefs.debug.stats);
        return;
      }
      if (e.code === KEYS.back && useUi.getState().windows.length > 0) {
        useUi.getState().back();
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        useFlight.getState().setSearch(true);
        useUi.getState().selectWindow('map');
        return;
      }
      const id = BY_CODE.get(e.code);
      if (id) {
        e.preventDefault();
        useUi.getState().toggleWindow(id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
