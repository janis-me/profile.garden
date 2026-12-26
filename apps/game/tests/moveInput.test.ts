import { describe, expect, it } from 'vitest';
import { combineMove, TOUCH } from '../src/player/moveInput.ts';

const REST = { x: 0, y: 0 };

describe('combineMove', () => {
  it('reads the keys, and opposite keys cancel out', () => {
    expect(combineMove({ forward: true, rightward: true }, REST, {})).toMatchObject({ x: 1, y: 1, run: false });
    expect(combineMove({ forward: true, backward: true }, REST, {})).toMatchObject({ x: 0, y: 0 });
    expect(combineMove({ jump: true, sink: true, run: true }, REST, {})).toMatchObject({
      jump: true,
      sink: true,
      run: true,
    });
  });

  it('runs only when the stick is pushed all the way', () => {
    expect(combineMove({}, { x: 0.3, y: 0.4 }, {})).toMatchObject({ x: 0.3, y: 0.4, run: false });
    expect(combineMove({}, { x: 0.6, y: 0.8 }, {}).run).toBe(true);
  });

  it('adds the touch buttons, and never moves faster with stick and keys together', () => {
    expect(combineMove({ forward: true }, { x: 0, y: 1 }, { [TOUCH.jump]: true })).toMatchObject({ y: 1, jump: true });
  });
});
