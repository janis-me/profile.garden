// The way between the game and the map, as one state for the camera (MapCamera.tsx) and the map (MapOverlay.tsx):
//
//   away -> rising -> open -> landing -> falling -> away
//
// rising: the camera climbs until it looks straight down, and the map fades in over that view at the same scale. open:
// the map is used. landing: the map flies back to the player, or to the place to travel to, down to the scale of the
// camera; a traveller is moved there at once, so the world there loads behind the map while it flies. falling: the map
// fades out and the camera comes down. The map is wanted as long as its window is on top, so opening it again on the way
// down turns the camera around.

import type { MarkerLook } from '@profile-garden/core';
import { create } from 'zustand';
import type { Snapshot } from '../snapshot/snapshot.ts';
import { inFrontOf } from '../snapshot/spawn.ts';
import type { Garden } from './gardens.ts';
import type { Place } from './places.ts';

type Phase = 'away' | 'rising' | 'open' | 'landing' | 'falling';

/** Where a journey ends. */
export interface Destination {
  x: number;
  z: number;
  /** null keeps the direction the player looks in. */
  heading: number | null;
  /** The account whose plot it is, for the page's link. */
  did: string | null;
}

/** What is chosen on the map. */
export type Selection =
  | Garden
  | { kind: 'place'; place: Place; x: number; z: number }
  | Start
  | { kind: 'marker'; rkey: string; garden: Garden | null; x: number; z: number }
  | Draft;

/** Where everybody without a plot begins. */
interface Start {
  kind: 'start';
  x: number;
  z: number;
}

/** A marker that is being placed or changed, not saved yet. */
export interface Draft {
  kind: 'draft';
  /** The marker it changes, or null for a new one. */
  rkey: string | null;
  /** The player chose the place just now. Else it is where the marker was. */
  placed: boolean;
  /** Set when the marker stands in a garden: it belongs to the garden then, not to the spot. */
  garden: Garden | null;
  look: MarkerLook;
  x: number;
  z: number;
}

interface FlightStore {
  phase: Phase;
  destination: Destination | null;
  selection: Selection | null;
  /** The next click on the map chooses the place of this marker: a new one, or one whose place is lost. */
  placing: Pick<Draft, 'rkey' | 'look'> | null;
  /** Set when the map should open with the cursor in its search field. */
  search: boolean;
  setPhase(phase: Phase): void;
  select(selection: Selection | null): void;
  setPlacing(placing: FlightStore['placing']): void;
  setSearch(search: boolean): void;
  /** Goes to a place: closes the map onto it. From the game, the map opens for the journey first. */
  travel(destination: Destination): void;
  arrived(): void;
}

export const useFlight = create<FlightStore>()(set => ({
  phase: 'away',
  destination: null,
  selection: null,
  placing: null,
  search: false,
  setPhase: phase => set({ phase }),
  select: selection => set({ selection, placing: null }),
  setPlacing: placing => set(placing ? { placing, selection: null } : { placing }),
  setSearch: search => set({ search }),
  travel: destination => set({ destination }),
  arrived: () => set({ destination: null }),
}));

/** How far the camera is on its way up, 0 to 1; written every frame by MapCamera.tsx. */
export const climb = { t: 0 };

/** The map starts to fade in at this point of the climb, when the camera has almost stopped. */
const FADE_FROM = 0.74;

export function mapOpacity(t: number): number {
  const k = Math.min(1, Math.max(0, (t - FADE_FROM) / (1 - FADE_FROM)));
  return k * k * (3 - 2 * k);
}

/** Height above the player (m) at the top: high enough to see the streets around, below where the fog closes. */
export const topHeight = (viewDistance: number): number => Math.min(320, viewDistance * 0.42);

/** Metres per CSS pixel of the ground as a camera at a height sees it, looking straight down. */
export const groundScale = (height: number, fov: number, screenHeight: number): number =>
  (2 * height * Math.tan((fov * Math.PI) / 360)) / Math.max(1, screenHeight);

/** Distance (m) from the middle of that view to its corners. */
export const groundRadius = (height: number, fov: number, screen: { w: number; h: number }): number =>
  (groundScale(height, fov, screen.h) * Math.hypot(screen.w, screen.h)) / 2;

/** The street before a plot, as a destination. */
export const toPlot = (snapshot: Snapshot, did: string, cell: { cx: number; cz: number }): Destination => ({
  ...inFrontOf(snapshot.manifest.seed, cell),
  did,
});
