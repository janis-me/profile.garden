// The town at the end of the road from the start.
import type { Place } from '../map/places.ts';
import type { Snapshot } from '../snapshot/snapshot.ts';

export interface Town {
  name: string;
  /** Where the road meets its streets. */
  x: number;
  z: number;
}

/** Null on a map without a road. */
export function townOf({ snapshot, places }: { snapshot: Snapshot; places: readonly Place[] }): Town | null {
  const road = snapshot.manifest.landforms.find(l => l.kind === 'spawn')?.road;
  const name = road && places.find(p => p.id === road.town)?.name;
  return road && name ? { name, x: road.x, z: road.z } : null;
}
