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
  /**
   * A panel is open over the game, which keeps running and walking (the plot card's list of profiles). The value goes
   * back out of it (B or Esc); null when no panel is open.
   */
  dialog: (() => void) | null;
  /** The mouse turns the camera (pointer lock): the cursor is hidden and the plot card is used by its keys. */
  looking: boolean;
  /** The menu's search field should take the keyboard when it shows ("/"); the field clears this. */
  searchFocus: boolean;
  setMenu(open: boolean): void;
  /** Opens the menu on its first page with the search field focused. */
  openSearch(): void;
  setSearchFocus(focus: boolean): void;
  setPage(page: MenuPage): void;
  setCamera(mode: CameraMode): void;
  setLooking(looking: boolean): void;
  setDialog(back: (() => void) | null): void;
}

export const useUi = create<UiStore>()(set => ({
  menu: false,
  page: 'game',
  camera: 'walk',
  looking: false,
  dialog: null,
  searchFocus: false,
  setMenu: menu => set({ menu }),
  openSearch: () => set({ menu: true, page: 'game', searchFocus: true }),
  setSearchFocus: searchFocus => set({ searchFocus }),
  setPage: page => set({ page }),
  setCamera: camera => set({ camera }),
  setLooking: looking => set({ looking }),
  setDialog: dialog => set({ dialog }),
}));

/** Whether keyboard input should not move the player: a text field has focus or the menu is open. */
export const inputBlocked = (): boolean => {
  const ui = useUi.getState();
  return typing() || ui.menu;
};

/**
 * Mouse look (pointer lock) bookkeeping, for player/MouseLook.tsx.
 * - `endedAt`: when the browser last ended it by itself (Esc ends pointer lock before the page sees the key, or right
 *   after it); the menu opens then, so the Esc handler must not close it again.
 * - `releasing`: the game is ending it on purpose (menu, text field, new tab), so the menu stays closed.
 * - `escUsedAt`: when a panel last used an Esc press to go back; the browser may end mouse look with the same press,
 *   before or after the page sees the key, and that must not open the menu as well.
 */
export const look: { endedAt: number; releasing: boolean; escUsedAt: number } = {
  endedAt: Number.NEGATIVE_INFINITY,
  releasing: false,
  escUsedAt: Number.NEGATIVE_INFINITY,
};

/** Ends mouse look on purpose (the menu, a new tab); it comes back with the next click or movement key. */
export function releaseLook(): void {
  if (document.pointerLockElement) {
    look.releasing = true;
    document.exitPointerLock();
  }
}
