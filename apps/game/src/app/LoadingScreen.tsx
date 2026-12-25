// The loading screen: the game's name and what it is doing, over the sky the canvas already draws. It fades out as soon
// as the world is ready (the nearest chunks stream in behind it within a few frames); there is no "join" step.
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import type { GameState } from './useGame.ts';

/** Matches the fade in hud.css. */
const FADE_MS = 250;

const reload = () => location.reload();

export function LoadingScreen({ state }: { state: GameState }) {
  const done = state.phase === 'ready';
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!done) {
      setGone(false);
      return;
    }
    const id = setTimeout(() => setGone(true), FADE_MS);
    return () => clearTimeout(id);
  }, [done]);
  const retry = useCallback(reload, []);

  if (gone) {
    return null;
  }
  const status = state.phase === 'ready' ? 'Ready' : state.message;
  return (
    <div className="loading" data-done={done || undefined} aria-busy={!done}>
      <h1 className="loading__title">profile.garden</h1>
      {state.phase === 'error' ? (
        <>
          <p className="loading__status" role="alert">
            Could not start: {state.message}
          </p>
          <Button variant="primary" onClick={retry}>
            Try again
          </Button>
        </>
      ) : (
        <>
          <p className="loading__status" role="status">
            {status}
          </p>
          <div className="loading__row" aria-hidden="true">
            <Icon name="leaf" scale={3} />
            <Icon name="flower" scale={3} />
            <Icon name="leaf" scale={3} />
            <Icon name="flower" scale={3} />
            <Icon name="leaf" scale={3} />
          </div>
        </>
      )}
    </div>
  );
}
