// Mouse look for the walking camera (pointer lock): the mouse turns the camera without dragging and the cursor is
// hidden. A click on the world or a movement key starts it. Esc (the browser's key for leaving pointer lock) ends it
// and opens the hub, or goes back out of the plot card's list when that is open. After a window, a text field or a new
// tab took the cursor, mouse look comes back by itself: at once if the browser allows it (the window was closed by a
// click), else on the next movement key. Touch keeps dragging to turn.
import type { CameraControlsImpl } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { type RefObject, useEffect } from 'react';
import { inputBlocked, look, releaseLook, useUi } from '../app/ui.ts';
import { typing } from './state.ts';

/** Keys that bring mouse look back: the player starts to move. */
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
 * Closing the windows locks the pointer again at once only if a click this recent closed them (ms). Closed by Esc, a lock
 * request would be granted and then ended by the browser's own handling of that Esc, which reads as a new Esc and
 * opens the hub again; mouse look then waits for the next movement key instead.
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
      // a focused button would take Space and Enter; Tab must not focus one while the cursor is hidden
      if (e.code === 'Tab' && document.pointerLockElement) {
        e.preventDefault();
        return;
      }
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing()) {
        return;
      }
      const ui = useUi.getState();
      if (ui.windows.length === 0 && RESUME_KEYS.has(e.code)) {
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
        look.releasing = false;
        lockedAt = performance.now();
        // a button clicked before keeps the focus, and Space (jump) would press it
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        return;
      }
      if (!was) {
        // no lock was seen: a lock that ended before this event was handled
        look.releasing = false;
      } else if (look.releasing) {
        // the game ended it (a window, a text field, a new tab)
        look.releasing = false;
      } else if (performance.now() - lockedAt >= REFUSED_MS && performance.now() - look.escUsedAt >= REFUSED_MS) {
        // Esc: it goes back out of an open panel (if the panel did not see the key), else the hub opens
        look.endedAt = performance.now();
        if (ui.dialog) {
          ui.dialog();
        } else {
          ui.openWindow('hub');
        }
      }
    };
    const onFocus = (e: FocusEvent) => {
      const field = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (field && document.pointerLockElement) {
        releaseLook();
      }
    };
    const offWindows = useUi.subscribe((s, prev) => {
      const open = s.windows.length > 0;
      if (open && document.pointerLockElement) {
        releaseLook();
      } else if (!open && prev.windows.length > 0 && performance.now() - lastClick < CLOSING_CLICK_MS) {
        lock();
      }
    });
    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerdown', onAnyDown, { capture: true });
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerlockchange', onChange);
    document.addEventListener('focusin', onFocus);
    return () => {
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerdown', onAnyDown, { capture: true });
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerlockchange', onChange);
      document.removeEventListener('focusin', onFocus);
      offWindows();
      // edit mode replaces the walker; mouse look comes back with the next movement key after it. The lock change may
      // arrive after the listener is gone; `releasing` then waits for the next mount
      releaseLook();
      useUi.getState().setLooking(false);
    };
  }, [canvas, controls]);

  return null;
}
