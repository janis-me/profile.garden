// Starting to place or change a marker. The draft is what is chosen on the map until it is saved (DraftCard.tsx).
import type { P2 } from '@profile-garden/core';
import { type Draft, useFlight } from './flight.ts';
import type { Garden } from './gardens.ts';
import { lookOf, NEW_LOOK } from './markerLook.ts';
import type { Marks } from './marks.ts';

/** A new marker at a point, or in a garden. */
export function draftAt(marks: Marks, at: P2, garden: Garden | null): void {
  if (marks.canPlace()) {
    putDraft({ rkey: null, look: NEW_LOOK }, at, garden);
  }
}

/** Puts the marker that is being placed or changed somewhere. In a garden it stands in the middle. */
export function putDraft({ rkey, look }: Pick<Draft, 'rkey' | 'look'>, at: P2, garden: Garden | null): void {
  const { x, z } = garden ?? at;
  useFlight.getState().select({ kind: 'draft', rkey, look, placed: true, garden, x, z });
}

/** Changes a marker where it stands. */
export function editMarker(marks: Marks, rkey: string): void {
  const marker = marks.marker(rkey);
  if (marker?.spot.state === 'found') {
    const { x, z, garden } = marker.spot;
    useFlight.getState().select({ kind: 'draft', rkey, look: lookOf(marker.record), placed: false, garden, x, z });
  }
}

/** Lets the player choose the place on the map: of a new marker, or of one whose place is lost. */
export function choosePlace(marks: Marks, rkey: string | null): void {
  if (rkey === null) {
    if (marks.canPlace()) {
      useFlight.getState().setPlacing({ rkey, look: NEW_LOOK });
    }
    return;
  }
  const marker = marks.marker(rkey);
  if (marker) {
    useFlight.getState().setPlacing({ rkey, look: lookOf(marker.record) });
  }
}
