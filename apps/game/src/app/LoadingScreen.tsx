// The loading screen: the game's name and what it is doing, over the sky the canvas already draws. Once the world is
// there it takes part in the way into the game (intro.ts): the name moves up while the ground appears below it, and goes
// when the player arrives. There is no "join" step, and whoever starts to play sooner gets there sooner.
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { useIntro } from './intro.ts';
import type { GameState } from './useGame.ts';

/** Matches the fade in hud.css. */
const FADE_MS = 450;

const reload = () => location.reload();

/** Any key, click or tap means that the player wants to play. */
function useImpatience(): void {
  useEffect(() => {
    const { skip } = useIntro.getState();
    const onKey = (e: KeyboardEvent) => {
      // not the shortcuts of the browser
      if (!(e.ctrlKey || e.metaKey || e.altKey)) {
        skip();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', skip);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', skip);
    };
  }, []);
}

export function LoadingScreen({ state }: { state: GameState }) {
  const stage = useIntro(s => s.stage);
  const done = stage === 'done';
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!done) {
      setGone(false);
      return;
    }
    const id = setTimeout(() => setGone(true), FADE_MS);
    return () => clearTimeout(id);
  }, [done]);
  return gone ? null : <Title state={state} stage={stage} />;
}

function Title({ state, stage }: { state: GameState; stage: string }) {
  useImpatience();
  const retry = useCallback(reload, []);
  return (
    <div className="loading" data-stage={stage} aria-busy={stage === 'sky' && state.phase !== 'error'}>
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
            {state.phase === 'ready' ? 'Almost there' : state.message}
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
