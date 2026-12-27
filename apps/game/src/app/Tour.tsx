// The tour on the screen (firstSteps.ts, tour.ts): an offer to a new player, then one card for each step. It has the
// place of the line of keys (Hud.tsx), so there is one thing to read at a time.
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { distanceTo } from '../map/distance.ts';
import { KEYS, keyLabel } from '../player/keys.ts';
import { townOf } from '../playground/town.ts';
import { useFocus } from '../plot/focus.ts';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import type { IconName } from '../ui/icons.ts';
import { Kbd } from '../ui/Panel.tsx';
import { useTouch } from '../ui/touch.ts';
import { doneNow, nextStep, STEPS, type Step } from './firstSteps.ts';
import type { Game } from './load.ts';
import { useTour } from './tour.ts';
import { inputBlocked, useUi } from './ui.ts';

const LOOK_MS = 250;
/** Who walks this far without an answer to the offer does not need the tour (m). */
const IGNORED = 40;

const start = () => useTour.getState().start();
const end = () => useTour.getState().end();

export function Tour({ game }: { game: Game }) {
  const phase = useTour(s => s.phase);
  useEffect(() => {
    if (phase === 'over') {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || inputBlocked()) {
        return;
      }
      if (e.code === KEYS.skip) {
        end();
      } else if (e.code === KEYS.tour && phase === 'offer') {
        start();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);
  if (phase === 'over') {
    return null;
  }
  return phase === 'offer' ? <Offer game={game} /> : <Steps game={game} />;
}

/** Calls `look` now and then with how far the player has walked since the start. */
function useWalked(game: Game, look: (walked: number) => void): void {
  const { player } = game;
  const from = useRef({ x: player.x, z: player.z });
  useEffect(() => {
    const id = setInterval(() => look(Math.hypot(player.x - from.current.x, player.z - from.current.z)), LOOK_MS);
    return () => clearInterval(id);
  }, [player, look]);
}

const passBy = (walked: number) => {
  if (walked > IGNORED) {
    end();
  }
};

function Offer({ game }: { game: Game }) {
  const touch = useTouch();
  useWalked(game, passBy);
  return (
    <section className="tour" aria-label="Tour">
      <span className="tour__icon">
        <Icon name="flower" scale={3} />
      </span>
      <div className="tour__text">
        <h2 className="tour__title">New here?</h2>
        <p>Take a short tour: walk to the first town, visit a garden and find your own.</p>
        <div className="tour__buttons">
          <Button variant="primary" onClick={start}>
            {touch ? null : <Kbd>{keyLabel(KEYS.tour)}</Kbd>}
            Start the tour
          </Button>
          <Button onClick={end}>
            {touch ? null : <Kbd>{keyLabel(KEYS.skip)}</Kbd>}
            Skip
          </Button>
        </div>
      </div>
    </section>
  );
}

const SYMBOLS: Readonly<Record<Step, IconName>> = { walk: 'person', road: 'target', garden: 'house', map: 'map' };

function stateOf(s: Step, current: Step, done: ReadonlySet<Step>): string | undefined {
  if (s === current) {
    return 'now';
  }
  return done.has(s) ? 'done' : undefined;
}

function Steps({ game }: { game: Game }) {
  const { player } = game;
  const town = useMemo(() => townOf(game), [game]);
  const touch = useTouch();
  const done = useTour(s => s.done);
  const [, setDistance] = useState('');
  const look = useMemo(
    () => (walked: number) => {
      useTour.getState().finish(
        doneNow({
          walked,
          toTown: town && Math.hypot(player.x - town.x, player.z - town.z),
          atGarden: useFocus.getState().focus?.kind === 'plot',
        }),
      );
      // the distance in the text follows the player
      setDistance(town ? distanceTo(player, town) : '');
    },
    [player, town],
  );
  useWalked(game, look);
  // the map takes the place of this card, so it is told by the store
  useEffect(
    () =>
      useUi.subscribe(s => {
        if (s.windows.includes('map')) {
          useTour.getState().finish(['map']);
        }
      }),
    [],
  );
  const step = nextStep(done);
  if (step === null) {
    return null;
  }
  const texts: Record<Step, readonly [title: string, text: ReactNode]> = {
    walk: [
      'Look and walk',
      touch ? (
        'Walk with the stick, and drag anywhere else to look around.'
      ) : (
        <>
          Click into the game to look around. Walk with <Kbd>W</Kbd> <Kbd>A</Kbd> <Kbd>S</Kbd> <Kbd>D</Kbd>, run with{' '}
          <Kbd>Shift</Kbd>, jump with <Kbd>Space</Kbd>
        </>
      ),
    ],
    road: [
      `Go to ${town?.name ?? 'the town'}`,
      <>
        Follow the paved road behind the fountain{town ? `, ${distanceTo(player, town)}` : null}.{' '}
        {touch ? null : (
          <>
            It is quicker on the skateboard: <Kbd>{keyLabel(KEYS.board)}</Kbd>
          </>
        )}
      </>,
    ],
    garden: ['Visit a garden', 'Every garden belongs to somebody. Walk up to a gate to see whose it is.'],
    map: [
      'Open the map',
      <>
        {touch ? (
          <>
            Tap <Icon name="map" />
          </>
        ) : (
          <>
            Press <Kbd>{keyLabel(KEYS.map)}</Kbd>
          </>
        )}{' '}
        to see the whole world, travel anywhere and find your own garden.
      </>,
    ],
  };
  const [title, text] = texts[step];
  const number = STEPS.indexOf(step) + 1;
  return (
    <section className="tour" aria-label="Tour">
      <span key={`${step}-icon`} className="tour__icon">
        <Icon name={SYMBOLS[step]} scale={3} />
      </span>
      <div className="tour__text">
        <header className="tour__head">
          <ol className="tour__dots" aria-label={`Step ${number} of ${STEPS.length}`}>
            {STEPS.map(s => (
              <li key={s} data-state={stateOf(s, step, done)} />
            ))}
          </ol>
          <Button size="small" onClick={end}>
            {touch ? null : <Kbd>{keyLabel(KEYS.skip)}</Kbd>}
            Skip
          </Button>
        </header>
        <div key={step} className="tour__step" role="status">
          <h2 className="tour__title">{title}</h2>
          <p>{text}</p>
        </div>
      </div>
    </section>
  );
}
