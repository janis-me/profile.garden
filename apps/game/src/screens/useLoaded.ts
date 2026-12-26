import { useCallback, useEffect, useState } from 'react';

export type Loaded<T> = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; value: T };

/** What `load` answers, and a way to ask again. `load` must stay the same function while the question does. */
export function useLoaded<T>(load: () => Promise<T>): [Loaded<T>, retry: () => void] {
  const [asked, setAsked] = useState(0);
  const [answer, setAnswer] = useState<Loaded<T>>({ state: 'loading' });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `asked` counts the retries
  useEffect(() => {
    let current = true;
    setAnswer({ state: 'loading' });
    load().then(
      value => current && setAnswer({ state: 'ready', value }),
      (e: unknown) => {
        console.warn('screen not loaded', e);
        if (current) {
          setAnswer({ state: 'failed' });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [load, asked]);
  return [answer, useCallback(() => setAsked(n => n + 1), [])];
}
