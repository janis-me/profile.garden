// Mouse look for the walking camera (pointer lock): the mouse turns the camera without dragging, the cursor is hidden
// and the controls on screen fade out (Hud.tsx). A click on the world or Enter starts it; Enter again frees the cursor
// and shows the controls, like an inventory screen. Esc (the browser's key for leaving pointer lock) ends it and
// opens the menu. After the menu or a text field took the cursor, mouse look comes back by itself: at once if the
// browser allows it (the menu was closed by a click), else on the next movement key. Touch keeps dragging to turn.
import type { CameraControlsImpl } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { type RefObject, useEffect } from 'react';
import { inputBlocked, look, releaseLook, useUi } from '../app/ui.ts';
import { typing } from './state.ts';

/** Keys that bring mouse look back when it should resume: the player starts to move. */
const RESUME_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

/**
 * Closing the menu locks the pointer again at once only if a click this recent closed it (ms). Closed by Esc, a lock
 * request would be granted and then ended by the browser's own handling of that Esc, which reads as a new Esc and
 * opens the menu again; mouse look then waits for the next movement key instead.
 */
const CLOSING_CLICK_MS = 1000;
/**
 * A lock the browser ends this soon after it was asked for or granted (ms) counts as refused, not as the player pressing
 * Esc: Chrome grants a lock asked for during an Esc press and then ends it.
 */
const REFUSED_MS = 300;

export function MouseLook({ controls }: { controls: RefObject<CameraControlsImpl | null> }) {
  const canvas = useThree(s => s.gl.domElement);

  useEffect(() => {
    const mouse = matchMedia('(pointer: fine)');
    let lastClick = Number.NEGATIVE_INFINITY;
    let lockedAt = Number.NEGATIVE_INFINITY;
    let locked = document.pointerLockElement !== null;
    // a release from before this mount is still on its way only if the pointer is still locked
    if (!locked) {
      look.releasing = false;
    }
    const onAnyDown = () => {
      lastClick = performance.now();
    };
    const lock = () => {
      if (mouse.matches && !document.pointerLockElement) {
        lockedAt = performance.now();
        controls.current?.lockPointer();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button === 0 && !inputBlocked()) {
        lock();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing()) {
        return;
      }
      const ui = useUi.getState();
      if (ui.menu || ui.dialog) {
        return;
      }
      if (e.code === 'Enter') {
        // Enter on a focused button or link presses it
        if (
          document.activeElement instanceof HTMLButtonElement ||
          document.activeElement instanceof HTMLAnchorElement
        ) {
          return;
        }
        e.preventDefault();
        if (document.pointerLockElement) {
          look.resume = false;
          releaseLook();
        } else {
          lock();
        }
      } else if (look.resume && RESUME_KEYS.has(e.code)) {
        lock();
      }
    };
    const onChange = () => {
      const on = document.pointerLockElement !== null;
      const was = locked;
      locked = on;
      const ui = useUi.getState();
      ui.setLooking(on);
      if (on) {
        look.resume = false;
        look.releasing = false;
        lockedAt = performance.now();
        return;
      }
      if (!was) {
        // no lock was seen: a lock that ended before this event was handled
        look.resume = true;
        look.releasing = false;
      } else if (look.releasing) {
        // the game ended it (Enter, menu, text field, new tab) and set `resume` itself
        look.releasing = false;
      } else if (performance.now() - lockedAt < REFUSED_MS) {
        look.resume = true;
      } else {
        // Esc: the menu opens, and closing it comes back here
        look.endedAt = performance.now();
        look.resume = true;
        ui.setMenu(true);
      }
    };
    // a refused lock (no recent click or key, or right after Esc) is tried again on the next movement key
    const onError = () => {
      look.resume = true;
    };
    const onFocus = (e: FocusEvent) => {
      const field = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (field && document.pointerLockElement) {
        look.resume = true;
        releaseLook();
      }
    };
    const offMenu = useUi.subscribe((s, prev) => {
      if (s.menu && !prev.menu && document.pointerLockElement) {
        look.resume = true;
        releaseLook();
      } else if (!s.menu && prev.menu && look.resume && performance.now() - lastClick < CLOSING_CLICK_MS) {
        lock();
      }
    });
    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerdown', onAnyDown, { capture: true });
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerlockchange', onChange);
    document.addEventListener('pointerlockerror', onError);
    document.addEventListener('focusin', onFocus);
    return () => {
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerdown', onAnyDown, { capture: true });
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerlockchange', onChange);
      document.removeEventListener('pointerlockerror', onError);
      document.removeEventListener('focusin', onFocus);
      offMenu();
      // edit mode replaces the walker; mouse look comes back with the next movement key after it
      if (document.pointerLockElement) {
        look.resume = true;
      }
      // the lock change may arrive after the listener is gone; `releasing` then waits for the next mount
      releaseLook();
      useUi.getState().setLooking(false);
    };
  }, [canvas, controls]);

  return null;
}
