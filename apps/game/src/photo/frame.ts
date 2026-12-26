// The frame of a picture: its shape, where it lies on the screen, and the lens that shows the same in the picture.

export type Aspect = 'wide' | 'square' | 'portrait';

interface Size {
  width: number;
  height: number;
}

/** The size of the pictures (px): the same on every device, whatever the game is drawn with. */
export const PICTURE_SIZE: Readonly<Record<Aspect, Size>> = {
  wide: { width: 2560, height: 1440 },
  square: { width: 2048, height: 2048 },
  portrait: { width: 1920, height: 2400 },
};

/** Room around the frame (px): the buttons are below it, or beside it on a phone held sideways. */
const SIDE = 16;
const BELOW = 112;
const FLAT_SCREEN = 500;

/** The size of the frame on the screen; it lies in the middle, where the camera looks. */
export function frameOn(screen: Size, aspect: Aspect): Size {
  const { width, height } = PICTURE_SIZE[aspect];
  const flat = screen.height < FLAT_SCREEN;
  const roomX = screen.width - 2 * (flat ? BELOW : SIDE);
  const roomY = screen.height - 2 * (flat ? SIDE : BELOW);
  const scale = Math.max(0, Math.min(roomX / width, roomY / height));
  return { width: width * scale, height: height * scale };
}

const RAD = Math.PI / 180;
/** The field of view at a zoom of 1 (degrees), the same as while walking. */
const FOV = 60;

export const ZOOM = { min: 0.6, max: 4, step: 0.1 } as const;
/** Turning the camera around its line of sight (degrees). */
export const TILT = { min: -45, max: 45, step: 1 } as const;

/** The vertical field of view at a zoom (degrees). */
export const fovAt = (zoom: number): number => (2 * Math.atan(Math.tan((FOV / 2) * RAD) / zoom)) / RAD;

/** The field of view of the part of the screen that a frame of this height cuts out (degrees). */
export const framedFov = (fov: number, screenHeight: number, frameHeight: number): number =>
  (2 * Math.atan((Math.tan((fov / 2) * RAD) * frameHeight) / screenHeight)) / RAD;
