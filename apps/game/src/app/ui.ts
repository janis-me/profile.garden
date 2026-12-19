// Screen state that lives only for this page: the menu and its page, dialogs, the camera mode and mouse look.
import { create } from 'zustand';
import { typing } from '../player/state.ts';

type CameraMode = 'walk' | 'fly';
export type MenuPage = 'game' | 'graphics' | 'controls' | 'debug';

interface UiStore {
  menu: boolean;
  /** The menu opens on the page it was closed on. */
  page: MenuPage;
  /** Walking is the game; the free camera is a debug tool for now. */
  camera: CameraMode;
  /** A panel has the keys, like the menu, but the game keeps running (the plot card's list of profiles). */
  dialog: boolean;
  /**
   * The mouse turns the camera (pointer lock): the cursor is hidden, the controls on screen fade out and the plot card
   * is used by its keys. Enter frees the cursor and shows the controls again.
   */
  looking: boolean;
  setMenu(open: boolean): void;
  setPage(page: MenuPage): void;
  setCamera(mode: CameraMode): void;
  setLooking(looking: boolean): void;
  setDialog(open: boolean): void;
}

export const useUi = create<UiStore>()(set => ({
  menu: false,
  page: 'game',
  camera: 'walk',
  looking: false,
  dialog: false,
  setMenu: menu => set({ menu }),
  setPage: page => set({ page }),
  setCamera: camera => set({ camera }),
  setLooking: looking => set({ looking }),
  setDialog: dialog => set({ dialog }),
}));

/** Whether keyboard input should not move the player: a text field has focus, or the menu or a dialog is open. */
export const inputBlocked = (): boolean => {
  const ui = useUi.getState();
  return typing() || ui.menu || ui.dialog;
};

/**
 * Mouse look (pointer lock) bookkeeping, for player/MouseLook.tsx.
 * - `endedAt`: when the browser last ended it by itself (Esc ends pointer lock before the page sees the key, or right
 *   after it); the menu opens then, so the Esc handler must not close it again.
 * - `releasing`: the game is ending it on purpose (menu, text field, Enter), so the menu stays closed.
 * - `resume`: mouse look should come back as soon as the browser allows it (it needs a click or a key press): at the
 *   start, and after the menu or a text field took the cursor. Enter, which frees the cursor on request, clears it.
 */
export const look: { endedAt: number; releasing: boolean; resume: boolean } = {
  endedAt: Number.NEGATIVE_INFINITY,
  releasing: false,
  resume: true,
};

/** Ends mouse look on purpose, so the cursor can be used. */
export function releaseLook(): void {
  if (document.pointerLockElement) {
    look.releasing = true;
    document.exitPointerLock();
  }
}

/** Frees the cursor for a moment (a new tab, for example); mouse look comes back with the next movement key. */
export function pauseLook(): void {
  if (document.pointerLockElement) {
    look.resume = true;
    releaseLook();
  }
}
