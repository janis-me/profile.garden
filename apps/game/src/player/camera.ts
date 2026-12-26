// The one camera of the game: a CameraControls (drei) that GameCamera.tsx mounts and every mode drives (walking, the
// free camera, the plot editor, the map, the photo mode). A mode sets its rig, the limits and what the pointer does; since the controls
// stay the same, changing the mode glides from one view to the next instead of cutting.
import { CameraControlsImpl } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import type * as THREE from 'three/webgpu';

const { ACTION } = CameraControlsImpl;

export interface CameraRig {
  /** Distance to the target (m). */
  distance: readonly [min: number, max: number];
  /** Angle from straight above (rad). */
  polar: readonly [min: number, max: number];
  /** The wheel (or a pinch) changes the distance. */
  zoom: boolean;
  /** The right button (or two fingers) moves the target. */
  pan: boolean;
}

/** The target of a first-person view lies this far in front of the eye. */
export const EYE = 0.01;

export const RIGS = {
  /** Behind the character; a little below eye level the ground would hide it. */
  follow: { distance: [2, 12], polar: [0.1, 1.65], zoom: true, pan: false },
  eyes: { distance: [EYE, EYE], polar: [0.05, Math.PI - 0.05], zoom: false, pan: false },
  /** The way up to the map: the camera is moved, not steered. */
  map: { distance: [EYE, 1000], polar: [0, Math.PI], zoom: false, pan: false },
  /** Around the character for a picture; photo/limits.ts keeps it out of the ground. */
  photo: { distance: [1, 14], polar: [0.1, 2.8], zoom: true, pan: true },
  plot: { distance: [5, 40], polar: [0.15, 1.25], zoom: true, pan: true },
} as const satisfies Record<string, CameraRig>;

/** How slowly the camera follows (s): in a mode, and right after a glide to another view started. */
export const REST_SMOOTH = 0.1;
const GLIDE_SMOOTH = 0.45;

export const useCamera = (): CameraControlsImpl | null => useThree(s => s.controls) as CameraControlsImpl | null;

export function applyRig(c: CameraControlsImpl, rig: CameraRig): void {
  [c.minDistance, c.maxDistance] = rig.distance;
  [c.minPolarAngle, c.maxPolarAngle] = rig.polar;
  c.mouseButtons.left = ACTION.ROTATE;
  c.mouseButtons.right = rig.pan ? ACTION.TRUCK : ACTION.NONE;
  c.mouseButtons.middle = ACTION.NONE;
  c.mouseButtons.wheel = rig.zoom ? ACTION.DOLLY : ACTION.NONE;
  c.touches.one = ACTION.TOUCH_ROTATE;
  c.touches.two = rig.pan ? ACTION.TOUCH_DOLLY_TRUCK : ACTION.TOUCH_DOLLY;
  c.touches.three = ACTION.NONE;
}

/** Looks from `eye` at `target`: glides there the short way round, or cuts. */
export function lookFrom(
  c: CameraControlsImpl,
  eye: THREE.Vector3Like,
  target: THREE.Vector3Like,
  glide: boolean,
): void {
  if (glide) {
    // GameCamera brings it back to REST_SMOOTH
    c.smoothTime = GLIDE_SMOOTH;
  }
  void c.setLookAt(eye.x, eye.y, eye.z, target.x, target.y, target.z, glide);
  // the player may have turned around several times; without this the camera would turn all of it back
  c.normalizeRotations();
}
