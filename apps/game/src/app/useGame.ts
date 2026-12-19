import type { TemplateSet } from '@profile-garden/assets';
import { useEffect, useState } from 'react';
import type { UrlOptions } from '../settings.ts';
import { type Game, loadWorld, startStreaming, type WorldData } from './load.ts';

export type GameState =
  | { phase: 'loading'; message: string }
  | { phase: 'error'; message: string }
  | { phase: 'ready'; game: Game };

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Loads the world data, then starts streaming once the asset templates exist. Cleans up on unmount. */
export function useGame(options: UrlOptions, templates: TemplateSet | null): GameState {
  const [world, setWorld] = useState<WorldData | null>(null);
  const [state, setState] = useState<GameState>({ phase: 'loading', message: 'Starting' });

  useEffect(() => {
    let cancelled = false;
    loadWorld(options, m => !cancelled && setState({ phase: 'loading', message: m }))
      .then(w => !cancelled && setWorld(w))
      .catch((e: unknown) => !cancelled && setState({ phase: 'error', message: message(e) }));
    return () => {
      cancelled = true;
      setWorld(null);
    };
  }, [options]);

  useEffect(() => {
    if (!(world && templates)) {
      return;
    }
    let cancelled = false;
    let game: Game | null = null;
    setState({ phase: 'loading', message: 'Preparing the world' });
    startStreaming(world, options, templates)
      .then(streaming => {
        game = { ...world, ...streaming };
        if (cancelled) {
          streaming.dispose();
        } else {
          setState({ phase: 'ready', game });
        }
      })
      .catch((e: unknown) => !cancelled && setState({ phase: 'error', message: message(e) }));
    return () => {
      cancelled = true;
      game?.dispose();
    };
  }, [world, templates, options]);

  return state;
}
