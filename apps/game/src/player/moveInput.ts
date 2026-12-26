// How the player wants to move, from the keyboard and from the touch controls (TouchControls.tsx) alike, for walking
// and for the free camera.
import { useKeyboardControls } from '@react-three/drei';
import { useButtonStore, useJoystickStore } from 'ecctrl/input';
import { useCallback } from 'react';
import { inputBlocked } from '../app/ui.ts';
import type { MoveKeys } from './keys.ts';

export interface Move {
  /** To the right and forward, each -1 to 1. */
  x: number;
  y: number;
  run: boolean;
  /** Up in the free camera. */
  jump: boolean;
  /** Down in the free camera. */
  sink: boolean;
}

/** Ids of the touch buttons in ecctrl's button store. */
export const TOUCH = { jump: 'jump', sink: 'sink' } as const;

/** Pushing the stick this far (of its full way) runs. */
const RUN_AT = 0.9;

const STILL: Move = { x: 0, y: 0, run: false, jump: false, sink: false };
const axis = (plus: boolean | undefined, minus: boolean | undefined) => (plus ? 1 : 0) - (minus ? 1 : 0);
const clamp = (v: number) => Math.min(1, Math.max(-1, v));

/** One movement out of the pressed keys, the stick and the touch buttons. */
export function combineMove(
  keys: Partial<MoveKeys>,
  stick: { x: number; y: number },
  buttons: Readonly<Record<string, boolean>>,
): Move {
  return {
    x: clamp(axis(keys.rightward, keys.leftward) + stick.x),
    y: clamp(axis(keys.forward, keys.backward) + stick.y),
    run: keys.run === true || Math.hypot(stick.x, stick.y) >= RUN_AT,
    jump: keys.jump === true || buttons[TOUCH.jump] === true,
    sink: keys.sink === true || buttons[TOUCH.sink] === true,
  };
}

/** Reads the movement of this frame; none while a window or a text field has the input. */
export function useMoveInput(): () => Move {
  const [, keys] = useKeyboardControls();
  return useCallback(() => {
    if (inputBlocked()) {
      return STILL;
    }
    const stick = useJoystickStore.getState().joysticks.default ?? STILL;
    return combineMove(keys() as MoveKeys, stick, useButtonStore.getState().buttons);
  }, [keys]);
}
