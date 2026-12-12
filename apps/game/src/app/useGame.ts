import type { TemplateSet } from '@profile-garden/assets';
import { useEffect, useState } from 'react';
import type { Settings } from '../settings.ts';
import { type Game, loadWorld, startStreaming, type WorldData } from './load.ts';

export type GameState =
  | { phase: 'loading'; message: string }
  | { phase: 'error'; message: string }
  | { phase: 'ready'; game: Game };

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Loads the world data, then starts streaming once the asset templates exist. Cleans up on unmount. */
export function useGame(settings: Settings, templates: TemplateSet | null): GameState {
  const [world, setWorld] = useState<WorldData | null>(null);
  const [state, setState] = useState<GameState>({ phase: 'loading', message: 'starting' });

  useEffect(() => {
    let cancelled = false;
    let loaded: WorldData | null = null;
    loadWorld(settings, m => !cancelled && setState({ phase: 'loading', message: m }))
      .then(w => {
        loaded = w;
        if (!cancelled) {
          setWorld(w);
        }
      })
      .catch((e: unknown) => !cancelled && setState({ phase: 'error', message: message(e) }));
    return () => {
      cancelled = true;
      loaded?.signs.dispose();
    };
  }, [settings]);

  useEffect(() => {
    if (!(world && templates)) {
      return;
    }
    let cancelled = false;
    let game: Game | null = null;
    setState({ phase: 'loading', message: 'preparing the world' });
    startStreaming(world, settings, templates)
      .then(manager => {
        game = { ...world, manager };
        if (cancelled) {
          manager.dispose();
        } else {
          setState({ phase: 'ready', game });
        }
      })
      .catch((e: unknown) => !cancelled && setState({ phase: 'error', message: message(e) }));
    return () => {
      cancelled = true;
      game?.manager.dispose();
    };
  }, [world, templates, settings]);

  return state;
}
