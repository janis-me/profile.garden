// What the player is at: the gate post of a plot, a character or a screen, whichever is nearest to where they look and
// has something to show. Its card (PlotCard.tsx) floats over it, with what can be done there. A screen has a short reach,
// so from the street the card is the plot's, and a player who walks up to the screen gets the screen's.
import type { PlotAnchor } from '@profile-garden/assets';
import { create } from 'zustand';
import type { Somebody } from '../avatar/Characters.ts';
import type { NearScreen } from '../screens/near.ts';

interface Spot {
  /** The same for the same thing, however often it is picked. */
  id: string;
  /** Where it is; for a character, the object that moves with it. */
  at: Readonly<{ x: number; y: number; z: number }>;
  /** The card's peg ends this far above `at` (m). */
  lift: number;
  /** The peg stands this far beside `at` (m), and the card hangs to the right of it: what is behind stays in view. */
  beside?: Readonly<{ x: number; z: number }>;
  /** Distances end this far before `at` (m): the half of something wide. */
  radius?: number;
  /** It gets the focus from this close (m). */
  reach: number;
}

/** Something of an account. */
export type AccountFocus = Spot & { did: string } & (
    | { kind: 'plot' | 'character' }
    | { kind: 'screen'; source: string | null }
  );

/** The public screen and the signpost at the start belong to nobody. */
export type Focus = AccountFocus | (Spot & { kind: 'public' }) | (Spot & { kind: 'sign' });

/** The peg sits this far above the top of a gate post, and above a head, where the speech bubble needs room (m). */
const OVER_POST = 0.35;
const OVER_HEAD = 0.95;
/** Above the upper right corner of a screen. */
const OVER_SCREEN = 1.95;
const BESIDE_SCREEN = 1.15;

/** Something this close (m, on the ground plane) gets the focus... */
export const FOCUS_RADIUS = 7;
const SCREEN_REACH = 3.5;
const PUBLIC_REACH = 6;
const SIGN_REACH = 4;
/** Above the boards of the signpost. */
const OVER_SIGN = 3.3;
/** ...and keeps it until it is this much farther away, so the card does not flicker at the edge. */
const HOLD = 2;
export const RELEASE_RADIUS = FOCUS_RADIUS + HOLD;

export const plotFocus = (a: PlotAnchor): AccountFocus => ({
  id: `plot ${a.cx},${a.cz}`,
  kind: 'plot',
  did: a.did,
  at: a,
  lift: OVER_POST,
  reach: FOCUS_RADIUS,
});

export const characterFocus = (c: Somebody): AccountFocus => ({
  id: `character ${c.did}`,
  kind: 'character',
  did: c.did,
  at: c.at,
  lift: c.height + OVER_HEAD,
  reach: FOCUS_RADIUS,
});

/** To the right for somebody who looks at the front of a thing turned by `angle`: its local -z. */
const rightOf = (angle: number, by: number) => ({ x: -Math.sin(angle) * by, z: -Math.cos(angle) * by });

export const screenFocus = (s: NearScreen): AccountFocus => ({
  id: s.id,
  kind: 'screen',
  did: s.did,
  source: s.source,
  at: s,
  lift: OVER_SCREEN,
  beside: rightOf(s.angle, BESIDE_SCREEN),
  reach: SCREEN_REACH,
});

export const publicFocus = (at: Focus['at'], { yaw, width }: { yaw: number; width: number }): Focus => ({
  id: 'public screen',
  kind: 'public',
  at,
  lift: OVER_SCREEN,
  beside: rightOf(yaw, width / 2),
  radius: width / 2,
  reach: PUBLIC_REACH,
});

export const signFocus = (at: Focus['at']): Focus => ({
  id: 'signpost',
  kind: 'sign',
  at,
  lift: OVER_SIGN,
  reach: SIGN_REACH,
});

/**
 * Distances are measured from this far ahead of the player (m). On a narrow lane the gates on both sides are equally
 * near, and the one the player faces is meant.
 */
const LOOK_AHEAD = 3;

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
  const away = (f: Focus) => Math.max(0, Math.hypot(f.at.x - x, f.at.z - z) - (f.radius ?? 0));
  let best: Focus | null = null;
  let bestAway = Number.POSITIVE_INFINITY;
  for (const f of all) {
    const d = away(f);
    if (d <= f.reach && d < bestAway) {
      best = f;
      bestAway = d;
    }
  }
  const kept = current && all.find(f => f.id === current.id);
  if (kept && away(kept) <= kept.reach + HOLD && !(best && bestAway + SWITCH_MARGIN < away(kept))) {
    return kept;
  }
  return best;
}

/** The card's element; the scene moves it over the focus every frame without a React render. */
export const cardAnchor: { el: HTMLElement | null } = { el: null };
