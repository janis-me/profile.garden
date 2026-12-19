// Menu keys: Esc opens and closes the menu, F3 shows or hides the frame statistics.
import { useEffect } from 'react';
import { typing } from '../player/state.ts';
import { usePrefs } from '../settings.ts';
import { look, useUi } from './ui.ts';

/** An Esc this soon after mouse look ended was the key that ended it (ms). */
const LOOK_ESC_MS = 300;

/** Opens and closes the menu with Esc and toggles the frame statistics with F3. */
export function useMenuKeys(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      const ui = useUi.getState();
      // an open dialog handles its own keys
      // a held key repeats: only the press itself opens or closes the menu
      if (ui.dialog || e.repeat) {
        return;
      }
      // Esc in the search field only leaves the field (Search blurs it, maybe before this runs)
      if (e.code === 'Escape' && !ui.menu && isField(e.target)) {
        return;
      }
      // with mouse look on, Esc belongs to the browser, which ends it; MouseLook opens the menu then
      if (e.code === 'Escape' && (document.pointerLockElement || performance.now() - look.endedAt < LOOK_ESC_MS)) {
        return;
      }
      // Esc closes the menu even from its slider; a focused search field handles Esc itself
      if (e.code === 'Escape' && (ui.menu || !typing())) {
        closeMenuOr(ui, !ui.menu);
        return;
      }
      if (typing()) {
        return;
      }
      if (e.code === 'F3') {
        e.preventDefault();
        const prefs = usePrefs.getState();
        prefs.setDebug('stats', !prefs.debug.stats);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}

function isField(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

/** Opens or closes the menu; closing gives the keyboard back to the game (a focused slider would keep it). */
export function closeMenuOr(ui: ReturnType<typeof useUi.getState>, open: boolean): void {
  if (!open && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  ui.setMenu(open);
}
