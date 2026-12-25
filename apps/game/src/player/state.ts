/**
 * The local player's state, written by the active controller every frame and read by streaming, the plot card and the HUD.
 * Remote players will use the same shape (positions from the backend), so nothing else needs to change for them.
 */
export interface PlayerState {
  x: number;
  y: number;
  z: number;
  /** Facing angle around the y axis, radians; 0 looks along -z. */
  heading: number;
  /** The free camera is in use: the position is the camera's, up in the air. */
  flying: boolean;
  /** A requested jump to a ground position; the active controller moves there and clears it. */
  teleport: { x: number; y: number; z: number; heading: number } | null;
}

/** The fly camera hovers this high above the ground at the start and after a teleport (m). */
export const FLY_HEIGHT = 30;

export const createPlayerState = (x: number, y: number, z: number): PlayerState => ({
  x,
  y,
  z,
  heading: 0,
  flying: false,
  teleport: null,
});

/** Whether keyboard input belongs to a text field rather than to movement. */
export const typing = (): boolean => {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
};
