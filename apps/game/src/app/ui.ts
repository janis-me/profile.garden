// Screen state that lives only for this page: the open windows, notices, the camera mode and mouse look.
import { create } from 'zustand';
import { typing } from '../player/state.ts';
import { besideHub, pushWindow, toggleWindow, type WindowId, type WindowStack } from './windowStack.ts';

type CameraMode = 'walk' | 'fly';

interface UiStore {
  /** The windows over the game, the top one last (windowStack.ts). */
  windows: WindowStack;
  /** Walking is the game; the free camera looks at the world from anywhere. */
  camera: CameraMode;
  /** Walking looks out of the character's eyes instead of from behind it. */
  firstPerson: boolean;
  /** The character is on the skateboard. */
  riding: boolean;
  /**
   * A panel is open over the game, which keeps running and walking (the plot card's list of profiles). The value goes
   * back out of it (B or Esc); null when no panel is open.
   */
  dialog: (() => void) | null;
  /** The mouse turns the camera (pointer lock): the cursor is hidden and the plot card is used by its keys. */
  looking: boolean;
  /** The map or the photo mode moves the camera (MapCamera.tsx, PhotoCamera.tsx): the player stands still and does not steer it. */
  cameraTaken: boolean;
  /** A message at the top of the screen; `n` restarts its timer when the same text comes again. */
  notice: { text: string; n: number } | null;
  /** Opens a window on top of the open ones. */
  openWindow(id: WindowId): void;
  /** Shows a window beside the hub. */
  selectWindow(id: WindowId): void;
  toggleWindow(id: WindowId): void;
  /** Closes the top window. */
  back(): void;
  closeWindows(): void;
  setCamera(mode: CameraMode): void;
  setFirstPerson(on: boolean): void;
  setRiding(riding: boolean): void;
  setLooking(looking: boolean): void;
  setCameraTaken(taken: boolean): void;
  setDialog(back: (() => void) | null): void;
  notify(text: string): void;
}

export const useUi = create<UiStore>()((set, get) => {
  /** A focused control of a closed window would keep the keyboard. */
  const show = (windows: WindowStack) => {
    if (windows.length < get().windows.length && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    set({ windows });
  };
  return {
    windows: [],
    camera: 'walk',
    firstPerson: false,
    riding: false,
    looking: false,
    dialog: null,
    cameraTaken: false,
    notice: null,
    openWindow: id => show(pushWindow(get().windows, id)),
    selectWindow: id => show(besideHub(id)),
    toggleWindow: id => show(toggleWindow(get().windows, id)),
    back: () => show(get().windows.slice(0, -1)),
    closeWindows: () => show([]),
    setCamera: camera => set({ camera }),
    setFirstPerson: firstPerson => set({ firstPerson }),
    setRiding: riding => set({ riding }),
    setLooking: looking => set({ looking }),
    setCameraTaken: cameraTaken => set({ cameraTaken }),
    setDialog: dialog => set({ dialog }),
    notify: text => set(s => ({ notice: { text, n: (s.notice?.n ?? 0) + 1 } })),
  };
});

/** Shows a message at the top of the screen for a while. */
export const notify = (text: string): void => useUi.getState().notify(text);

/** Whether input should not move the player: a text field has focus, a window is open or the map has the camera. */
export function inputBlocked(): boolean {
  const { windows, cameraTaken } = useUi.getState();
  return cameraTaken || windows.length > 0 || typing();
}

/**
 * Mouse look (pointer lock) bookkeeping, for player/MouseLook.tsx.
 * - `endedAt`: when the browser last ended it by itself (Esc ends pointer lock before the page sees the key, or right
 *   after it); the hub opens then, so the Esc handler must not close it again.
 * - `releasing`: the game is ending it on purpose (a window, text field, new tab), so the hub stays closed.
 * - `escUsedAt`: when a panel last used an Esc press to go back; the browser may end mouse look with the same press,
 *   before or after the page sees the key, and that must not open the hub as well.
 */
export const look: { endedAt: number; releasing: boolean; escUsedAt: number } = {
  endedAt: Number.NEGATIVE_INFINITY,
  releasing: false,
  escUsedAt: Number.NEGATIVE_INFINITY,
};

/** Ends mouse look on purpose (a window, a new tab); it comes back with the next click or movement key. */
export function releaseLook(): void {
  if (document.pointerLockElement) {
    look.releasing = true;
    document.exitPointerLock();
  }
}
