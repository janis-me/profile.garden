// A minimal observable state holder for UI state that lives outside React (the plot editor), read in components
// through useSyncExternalStore.
import { useSyncExternalStore } from 'react';

export class Store<T extends object> {
  private state: T;
  private readonly listeners = new Set<() => void>();

  public constructor(initial: T) {
    this.state = initial;
  }

  public readonly get = (): T => this.state;

  public set(patch: Partial<T>): void {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) {
      l();
    }
  }

  public readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
}

/** A part of the store's state; `select` must return a value that stays identical while the state does not change. */
export function useStore<T extends object, U>(store: Store<T>, select: (s: T) => U): U {
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}
