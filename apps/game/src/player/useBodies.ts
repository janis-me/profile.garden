import { type RefObject, useEffect, useRef } from 'react';

/**
 * Physics bodies that a component makes by hand, by key; null while there is no world to make them in. <Physics> frees
 * its world when its effects are cleaned up and creates a new one on the next access (in dev, StrictMode does that once
 * right after mounting). Bodies made before the effects ran, or kept across that, would belong to the freed world: the
 * new one would lack them, and removing their handles would hit other bodies. So they are forgotten on cleanup, and
 * Physics frees them with its world.
 */
export function useBodies<K, T>(): RefObject<Map<K, T> | null> {
  const bodies = useRef<Map<K, T> | null>(null);
  useEffect(() => {
    bodies.current = new Map();
    return () => {
      bodies.current = null;
    };
  }, []);
  return bodies;
}
