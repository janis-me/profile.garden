import { describe, expect, it } from 'vitest';
import { doneNow, nextStep, STEPS } from '../src/app/firstSteps.ts';
import { useTour } from '../src/app/tour.ts';
import { usePrefs } from '../src/settings.ts';

describe('the first steps', () => {
  const start = { walked: 0, toTown: 90, atGarden: false };

  it('come one after the other', () => {
    expect(nextStep(new Set())).toBe('walk');
    expect(doneNow(start)).toEqual([]);
    expect(nextStep(new Set(doneNow({ ...start, walked: 8 })))).toBe('road');
    expect(nextStep(new Set(doneNow({ ...start, walked: 80, toTown: 10 })))).toBe('garden');
  });

  it('do not ask for what was done in another order', () => {
    const done = new Set([...doneNow({ walked: 9000, toTown: 9000, atGarden: true }), 'map' as const]);
    expect(nextStep(done)).toBeNull();
  });

  it('do not send somebody to the road who starts far from it', () => {
    expect(nextStep(new Set(doneNow({ walked: 8, toTown: 3000, atGarden: false })))).toBe('garden');
  });

  it('leave out the road on a map without one', () => {
    expect(nextStep(new Set(doneNow({ walked: 8, toTown: null, atGarden: false })))).toBe('garden');
  });
});

describe('the tour', () => {
  it('is offered once, and ends for good with its last step', () => {
    expect(useTour.getState().phase).toBe('offer');
    // nothing counts before it was started
    useTour.getState().finish(STEPS);
    expect(useTour.getState().phase).toBe('offer');
    useTour.getState().start();
    useTour.getState().finish(['map']);
    expect(useTour.getState().phase).toBe('steps');
    useTour.getState().finish(['walk', 'road', 'garden']);
    expect(useTour.getState().phase).toBe('over');
    expect(usePrefs.getState().guided).toBe(true);
  });

  it('starts again from the first step', () => {
    useTour.getState().start();
    expect(nextStep(useTour.getState().done)).toBe('walk');
    useTour.getState().end();
    expect(useTour.getState().phase).toBe('over');
  });
});
