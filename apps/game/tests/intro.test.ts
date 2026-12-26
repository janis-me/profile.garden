import { describe, expect, it } from 'vitest';
import {
  advance,
  approachAt,
  arrivedAt,
  type Ready,
  riseAt,
  risenAt,
  START,
  type Stage,
  sightAt,
  stageAt,
} from '../src/app/intro.ts';

const FRAME = 1 / 60;
const ALL: Ready = { ground: true, player: true };

/** Runs the clock until it is done, or for a while; the stages it went through and the time it took (s). */
function run(ready: (time: number) => Ready, hurry = false, frame = FRAME) {
  const stages: Stage[] = [];
  let t = START;
  let time = 0;
  while (stageAt(t) !== 'done' && time < 10) {
    t = advance(t, frame, ready(time), hurry);
    time += frame;
    const stage = stageAt(t);
    if (stages.at(-1) !== stage) {
      stages.push(stage);
    }
  }
  return { stages, t, time };
}

describe('the timeline of the start', () => {
  it('goes through every stage once and takes less than a second and a half', () => {
    const { stages, time } = run(() => ALL);
    expect(stages).toEqual(['ground', 'things', 'player', 'done']);
    expect(time).toBeLessThan(1.5);
  });

  it('shows the sky until the ground is there', () => {
    const { stages, t } = run(() => ({ ground: false, player: true }));
    expect(stages).toEqual(['sky']);
    expect(t).toBe(START);
    expect(run(time => ({ ground: time > 2, player: true })).time).toBeGreaterThan(3);
  });

  it('waits for the character before the player arrives', () => {
    expect(run(() => ({ ground: true, player: false })).stages).toEqual(['ground', 'things']);
    expect(run(time => ({ ground: true, player: time > 3 })).stages.at(-1)).toBe('done');
  });

  it('passes quickly once the player wants to play, also while the character is missing for a while', () => {
    expect(run(() => ALL, true).time).toBeLessThan(0.3);
    expect(run(time => ({ ground: true, player: time > 1 }), true).time).toBeLessThan(1.3);
  });

  it('does not jump over a stage in a slow frame', () => {
    expect(run(() => ALL, false, 0.5).stages).toEqual(['ground', 'things', 'player', 'done']);
  });
});

describe('what the clock shows', () => {
  const times = Array.from({ length: 200 }, (_, i) => START + i * 0.01);
  const rises = (f: (t: number) => number) => times.every((t, i) => i === 0 || f(t) >= f(times[i - 1] ?? t));

  it('only ever opens and rises', () => {
    expect(rises(sightAt)).toBe(true);
    expect(rises(risenAt)).toBe(true);
    expect(rises(riseAt)).toBe(true);
    expect(rises(t => -approachAt(t))).toBe(true);
  });

  it('starts with nothing and ends with everything, also when it is skipped as a whole', () => {
    expect([sightAt(START), risenAt(START), riseAt(START), approachAt(START)]).toEqual([0, 0, 0, 1]);
    const end = Number.POSITIVE_INFINITY;
    expect(stageAt(end)).toBe('done');
    expect([sightAt(end), risenAt(end), riseAt(end), approachAt(end)]).toEqual([end, end, 1, 0]);
    expect(arrivedAt(end)).toBe(end);
  });
});
