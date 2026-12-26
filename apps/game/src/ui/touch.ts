// Whether the main pointer is a finger: then the game shows its touch controls, and no key hints.
import { useSyncExternalStore } from 'react';

const query = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;

const subscribe = (changed: () => void) => {
  query?.addEventListener('change', changed);
  return () => query?.removeEventListener('change', changed);
};

/** At this moment; `useTouch` follows it. */
export const isTouch = (): boolean => query?.matches === true;

/** Follows the device: a tablet with a mouse plugged in switches while the game runs. */
export const useTouch = (): boolean => useSyncExternalStore(subscribe, isTouch);
