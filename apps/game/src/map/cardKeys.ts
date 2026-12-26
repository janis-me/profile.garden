import { useEffect } from 'react';
import { typing } from '../player/state.ts';
import { useFlight } from './flight.ts';

/** Whether keys are for something else than the card on the map. */
export const mapBusy = (): boolean => typing() || useFlight.getState().phase !== 'open';

/** Keys of the card at the bottom of the map, by `KeyboardEvent.code`. They come before the keys of the map itself. */
export function useCardKeys(actions: Readonly<Record<string, () => void>>): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = actions[e.code];
      if (!action || e.repeat || e.ctrlKey || e.metaKey || e.altKey || mapBusy()) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      action();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [actions]);
}
