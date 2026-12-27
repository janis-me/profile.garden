// Whether the main pointer is a finger: then the game shows its touch controls, and no key hints.
import { media } from './media.ts';

const coarse = media('(pointer: coarse)');

/** At this moment; `useTouch` follows it. */
export const isTouch = coarse.matches;

/** Follows the device: a tablet with a mouse plugged in switches while the game runs. */
export const useTouch = coarse.useMatches;
