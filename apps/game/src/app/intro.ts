// The way into the game, as one timeline: the name over the sky, the ground, what stands on it, the player, the HUD.
//
//   sky -> ground -> things -> player -> done
//
// Intro.tsx runs the clock inside the canvas and holds it wherever something is not there yet. Whoever takes part reads
// the stage from the store (LoadingScreen, Hud) or, every frame, a value from the clock (Rising, Arrival). The game
// runs all the time, so any key, click or tap only lets the rest of the way pass quickly.
import { create } from 'zustand';

export type Stage = 'sky' | 'ground' | 'things' | 'player' | 'done';

/** When each stage begins (s after the ground starts to appear). */
const BEGIN = { ground: 0, things: 0.3, player: 0.85, done: 1.35 } as const;
/** How much faster it goes once the player wants to play. */
const HURRY = 6;
/** Longest step of the clock (s), so a slow frame does not jump over a stage. */
const MAX_STEP = 0.1;

/** What must be there for a stage to begin. */
export interface Ready {
  /** The land around the player, drawn once, so that nothing is compiled while it appears. */
  ground: boolean;
  /** The player's character. */
  player: boolean;
}

export function stageAt(t: number): Stage {
  if (t < BEGIN.ground) {
    return 'sky';
  }
  if (t < BEGIN.things) {
    return 'ground';
  }
  if (t < BEGIN.player) {
    return 'things';
  }
  return t < BEGIN.done ? 'player' : 'done';
}

/** Before the ground starts to appear. */
export const START = -MAX_STEP;

/** The clock one frame later. */
export function advance(t: number, dt: number, ready: Ready, hurry: boolean): number {
  const next = t + Math.min(dt, MAX_STEP) * (hurry ? HURRY : 1);
  if (t < BEGIN.ground) {
    return ready.ground ? Math.max(next, BEGIN.ground) : START;
  }
  if (t < BEGIN.player && next >= BEGIN.player && !ready.player) {
    return t;
  }
  return Math.min(next, BEGIN.done);
}

const share = (t: number, from: number, to: number): number => Math.min(1, Math.max(0, (t - from) / (to - from)));
const easeOut = (k: number): number => 1 - (1 - k) ** 3;

/** How far the fog has opened (m). */
export const sightAt = (t: number): number =>
  t >= BEGIN.done ? Number.POSITIVE_INFINITY : 260 * Math.max(0, t) + 1100 * Math.max(0, t) ** 2;

/** How far the wave that lifts things out of the ground has come (m). */
export function risenAt(t: number): number {
  const s = Math.max(0, t - BEGIN.things);
  return t >= BEGIN.done ? Number.POSITIVE_INFINITY : 130 * s + 900 * s ** 3;
}

/** The share that things near the player have risen. */
export const riseAt = (t: number): number => easeOut(share(t, BEGIN.things, BEGIN.player));

/** Seconds since the player's character came into view; below 0 it is not there yet. */
export const arrivedAt = (t: number): number => t - BEGIN.player;

/** The camera starts farther away and comes closer: the share of the way that is left. */
export const approachAt = (t: number): number => 1 - easeOut(share(t, BEGIN.ground, BEGIN.done));

interface IntroStore {
  stage: Stage;
  /** The player wants to play. */
  hurry: boolean;
  skip(): void;
}

export const useIntro = create<IntroStore>()(set => ({
  stage: 'sky',
  hurry: false,
  skip: () => set({ hurry: true }),
}));

/** The clock (s); written every frame by Intro.tsx. */
export const intro = { t: START };
