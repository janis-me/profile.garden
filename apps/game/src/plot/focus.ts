// What the player is at: the gate post of a plot or a character, whichever is nearest to where they look and has a
// profile to show. Its card (PlotCard.tsx) floats over it, with what can be done there.
import type { PlotAnchor } from '@profile-garden/assets';
import { create } from 'zustand';
import type { Character } from '../avatar/Characters.ts';

export interface Focus {
  /** The same for the same thing, however often it is picked. */
  id: string;
  kind: 'plot' | 'character';
  /** The account it belongs to. */
  did: string;
  /** Where it is; for a character, the object that moves with it. */
  at: Readonly<{ x: number; y: number; z: number }>;
  /** The card's peg ends this far above `at` (m). */
  lift: number;
}

/** The peg sits this far above the top of a gate post, and above a head, where the speech bubble needs room (m). */
const OVER_POST = 0.35;
const OVER_HEAD = 0.95;

export const plotFocus = (a: PlotAnchor): Focus => ({
  id: `plot ${a.cx},${a.cz}`,
  kind: 'plot',
  did: a.did,
  at: a,
  lift: OVER_POST,
});

export const characterFocus = (c: Character): Focus => ({
  id: `character ${c.did}`,
  kind: 'character',
  did: c.did,
  at: c.at,
  lift: c.height + OVER_HEAD,
});

/**
 * Distances are measured from this far ahead of the player (m). On a narrow lane the gates on both sides are equally
 * near, and the one the player faces is meant.
 */
const LOOK_AHEAD = 3;

/** Something this close (m, on the ground plane) gets the focus... */
export const FOCUS_RADIUS = 7;
/** ...and keeps it until it is this far away, so the card does not flicker at the edge. */
export const RELEASE_RADIUS = 9;
/**
 * Something else takes the focus once it is this much nearer than the current one (m), so the card does not flicker
 * between two when the point is halfway.
 */
const SWITCH_MARGIN = 1;

interface FocusStore {
  focus: Focus | null;
  setFocus(focus: Focus | null): void;
}

export const useFocus = create<FocusStore>()(set => ({
  focus: null,
  setFocus: focus => set({ focus }),
}));

/** The point that focus distances are measured from, for a player at (x, z) facing `heading`. */
export const focusPoint = (x: number, z: number, heading: number): { x: number; z: number } => ({
  x: x - Math.sin(heading) * LOOK_AHEAD,
  z: z - Math.cos(heading) * LOOK_AHEAD,
});

/**
 * The one of `all` that has the focus for a focus point at (x, z): the nearest one in reach. The current one stays while
 * it is in release range and no other is nearer by more than SWITCH_MARGIN.
 */
export function pickFocus(all: readonly Focus[], current: Focus | null, x: number, z: number): Focus | null {
  const away = (f: Focus) => Math.hypot(f.at.x - x, f.at.z - z);
  let best: Focus | null = null;
  let bestAway = FOCUS_RADIUS;
  for (const f of all) {
    const d = away(f);
    if (d <= bestAway) {
      best = f;
      bestAway = d;
    }
  }
  const kept = current && all.find(f => f.id === current.id);
  if (kept && away(kept) <= RELEASE_RADIUS && !(best && bestAway + SWITCH_MARGIN < away(kept))) {
    return kept;
  }
  return best;
}

/** The card's element; the scene moves it over the focus every frame without a React render. */
export const cardAnchor: { el: HTMLElement | null } = { el: null };
