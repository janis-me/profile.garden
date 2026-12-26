// The character the player chose: their own from rpg.actor, or one of the game's gardeners.
import { useEffect, useState } from 'react';
import type { PlotEditor } from '../plot/editor.ts';
import { useStore } from '../plot/store.ts';
import { usePrefs } from '../settings.ts';
import type { Figure, FigureStore } from './FigureStore.ts';
import { GARDENERS } from './gardeners.ts';

/** `own`: the figure is the account's character. */
export interface PlayerFigure {
  figure: Figure;
  own: boolean;
}

/** The account's character, or null while it loads, if it has none and when nobody is signed in. */
export function useOwnFigure(figures: FigureStore, did: string | null): Figure | null {
  const known = did === null ? null : (figures.ready(did) ?? null);
  const [figure, setFigure] = useState(known);
  useEffect(() => {
    let current = true;
    setFigure(did === null ? null : (figures.ready(did) ?? null));
    if (did !== null) {
      void figures.account(did).then(f => current && setFigure(f));
    }
    return () => {
      current = false;
    };
  }, [figures, did]);
  return figure;
}

export function useGardener(figures: FigureStore, id: string): Figure | null {
  const [figure, setFigure] = useState<Figure | null>(null);
  useEffect(() => {
    let current = true;
    void figures.gardener(id).then(f => current && setFigure(f));
    return () => {
      current = false;
    };
  }, [figures, id]);
  return figure;
}

export function usePlayerFigure(game: { figures: FigureStore; editor: PlotEditor }): PlayerFigure | null {
  const did = useStore(game.editor.store, s => s.account?.did ?? null);
  const choice = usePrefs(s => s.character);
  const own = useOwnFigure(game.figures, did);
  const gardener = useGardener(game.figures, choice ?? GARDENERS[0]?.id ?? '');
  if (choice === null && own) {
    return { figure: own, own: true };
  }
  return gardener && { figure: gardener, own: false };
}
