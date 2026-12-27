// Media queries as state that components follow.
import { useSyncExternalStore } from 'react';

/** `matches` tells how it is at this moment, `useMatches` follows it. Without a browser nothing matches. */
export function media(text: string): { matches: () => boolean; useMatches: () => boolean } {
  const query = typeof matchMedia === 'function' ? matchMedia(text) : null;
  const subscribe = (changed: () => void) => {
    query?.addEventListener('change', changed);
    return () => query?.removeEventListener('change', changed);
  };
  const matches = () => query?.matches === true;
  return { matches, useMatches: () => useSyncExternalStore(subscribe, matches) };
}
