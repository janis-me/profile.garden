// The physics shape of a person: an upright capsule as high as a figure, less the gap that ecctrl keeps to the ground.
import { FIGURE_HEIGHT } from '../avatar/size.ts';

export const FLOAT = 0.2;
export const RADIUS = 0.32;
export const HALF_HEIGHT = (FIGURE_HEIGHT - FLOAT) / 2 - RADIUS;
/** The feet below the middle of the capsule. */
export const FEET = HALF_HEIGHT + RADIUS + FLOAT;
