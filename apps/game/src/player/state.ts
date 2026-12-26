import { type Pose, standing } from '../avatar/gait.ts';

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
  /** What the character does, for whoever draws or hears it. */
  readonly pose: Pose;
  /** A requested throw into the air (m/s upwards, a trampoline); the walker does it and clears it. */
  launch: number | null;
  /** A requested jump to a ground position; the active controller moves there and clears it. */
  teleport: { x: number; y: number; z: number; heading: number } | null;
  /** A requested turn of the standing character to a heading; the walker does it and clears it. */
  face: number | null;
}

/** The fly camera hovers this high above the ground at the start and after a teleport (m). */
export const FLY_HEIGHT = 30;

export const createPlayerState = (x: number, y: number, z: number): PlayerState => ({
  x,
  y,
  z,
  heading: 0,
  flying: false,
  pose: standing(),
  launch: null,
  teleport: null,
  face: null,
});

/** Whether keyboard input belongs to a text field rather than to movement. */
export const typing = (): boolean => {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
};
