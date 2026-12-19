// The plot the player is at: the nearest plot anchor (the gate post) within reach whose owner has a profile
// to show. Its card (PlotCard.tsx) floats over the post, with the actions for that plot.
import type { PlotAnchor } from '@profile-garden/assets';
import { create } from 'zustand';

/** An anchor this close (m, on the ground plane) gets the focus... */
export const FOCUS_RADIUS = 7;
/** ...and keeps it until the player is this far away, so the card does not flicker at the edge. */
export const RELEASE_RADIUS = 9;
/**
 * Another anchor takes the focus once it is this much nearer than the current one (m), so the card does not flicker
 * between two plots when the player stands halfway.
 */
export const SWITCH_MARGIN = 1;

interface FocusStore {
  anchor: PlotAnchor | null;
  setAnchor(anchor: PlotAnchor | null): void;
}

export const useFocus = create<FocusStore>()(set => ({
  anchor: null,
  setAnchor: anchor => set({ anchor }),
}));

const d2 = (a: PlotAnchor, x: number, z: number) => (a.x - x) * (a.x - x) + (a.z - z) * (a.z - z);

/**
 * The focused anchor among `anchors` for a player at (x, z): the nearest one in reach. The current one stays while it is
 * in release range and no other is nearer by more than SWITCH_MARGIN.
 */
export function pickFocus(
  anchors: readonly PlotAnchor[],
  current: PlotAnchor | null,
  x: number,
  z: number,
): PlotAnchor | null {
  const kept = current && anchors.find(a => a.did === current.did && a.x === current.x && a.z === current.z);
  const keptD2 = kept ? d2(kept, x, z) : Number.POSITIVE_INFINITY;
  let best: PlotAnchor | null = null;
  let bestD2 = FOCUS_RADIUS * FOCUS_RADIUS;
  for (const a of anchors) {
    const d = d2(a, x, z);
    if (d <= bestD2) {
      best = a;
      bestD2 = d;
    }
  }
  if (kept && keptD2 <= RELEASE_RADIUS * RELEASE_RADIUS) {
    const nearer = best && best !== kept && Math.sqrt(bestD2) + SWITCH_MARGIN < Math.sqrt(keptD2);
    return nearer ? best : kept;
  }
  return best;
}

/** The card's element; the scene moves it over the anchor every frame without a React render. */
export const cardAnchor: { el: HTMLElement | null } = { el: null };
