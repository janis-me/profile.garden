// The places of the world (regions, towns, neighbourhoods) with their names, for the map's labels and its search.
import type { GroupLabel, Labels } from '@profile-garden/core';
import { placeNames } from './names.ts';

export interface Place {
  id: string;
  level: GroupLabel['level'];
  name: string;
  keywords: readonly string[];
  /** One sentence about who lives there, or empty. */
  description: string;
  /** Mostly adult content. Not used by the UI yet; hiding or asking first belongs on this, not on the tags. */
  adult: boolean;
  /** Gardens in it. */
  size: number;
  x: number;
  z: number;
}

export const PLACE_KIND: Readonly<Record<Place['level'], string>> = { 0: 'Region', 1: 'Town', 2: 'Neighbourhood' };

/** Biggest first within a level, regions before towns before neighbourhoods. */
export function placesOf(labels: Labels): Place[] {
  const names = placeNames(labels.groups);
  return labels.groups
    .map(({ name: _, ...g }, i): Place => ({ ...g, name: names[i] ?? g.id }))
    .sort((a, b) => a.level - b.level || b.size - a.size);
}

/** Places whose name or keywords contain the text; those that start with it come first. */
export function findPlaces(places: readonly Place[], text: string, limit: number): Place[] {
  const q = text.trim().toLowerCase();
  if (!q) {
    return [];
  }
  const starts = (p: Place) => p.name.toLowerCase().startsWith(q);
  // A region with one town, or a town with one neighbourhood, shares its name with it: list only the bigger place.
  const seen = new Set<string>();
  const hits = places.filter(p => {
    const hit = p.name.toLowerCase().includes(q) || p.keywords.some(k => k.toLowerCase().includes(q));
    if (!hit || seen.has(p.name)) {
      return false;
    }
    seen.add(p.name);
    return true;
  });
  return [...hits.filter(starts), ...hits.filter(p => !starts(p))].slice(0, limit);
}

/** The place of a level whose centre is nearest. */
export function nearestPlace(places: readonly Place[], level: Place['level'], x: number, z: number): Place | null {
  let best: Place | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const p of places) {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (p.level === level && d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

export const gardens = (n: number): string => `${n.toLocaleString('en')} ${n === 1 ? 'garden' : 'gardens'}`;
