// Whether the tour (firstSteps.ts) is offered, on its way or over. It is offered until the player took it, skipped it or
// walked away from it; the help can start it again.
import { create } from 'zustand';
import { usePrefs } from '../settings.ts';
import { nextStep, type Step } from './firstSteps.ts';
import { notify, useUi } from './ui.ts';

interface TourStore {
  phase: 'offer' | 'steps' | 'over';
  /** What was done stays done while windows and the map hide the tour. */
  done: ReadonlySet<Step>;
  start(): void;
  /** Ends it for good. */
  end(): void;
  /** Ends the tour with its last step. */
  finish(steps: readonly Step[]): void;
}

export const useTour = create<TourStore>()((set, get) => ({
  phase: usePrefs.getState().guided ? 'over' : 'offer',
  done: new Set(),
  start: () => {
    useUi.getState().closeWindows();
    set({ phase: 'steps', done: new Set() });
  },
  end: () => {
    usePrefs.getState().setGuided(true);
    set({ phase: 'over' });
  },
  finish: steps => {
    const { phase, done, end } = get();
    if (phase !== 'steps' || steps.every(s => done.has(s))) {
      return;
    }
    const all = new Set([...done, ...steps]);
    set({ done: all });
    if (nextStep(all) === null) {
      end();
      notify('That was the tour. You find it again in the help.');
    }
  },
}));
