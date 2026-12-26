// Finds gardens for the map: which account's plot lies at a cell, and gardens worth a visit.
import { cellToWorld, DATA_CHUNK } from '@profile-garden/core';
import type { Game } from '../app/load.ts';
import { anyPlot, ChunkDirectory, findPlot, type Snapshot } from '../snapshot/snapshot.ts';
import type { Destination, Selection } from './flight.ts';
import { toPlot } from './flight.ts';

export type Garden = Extract<Selection, { kind: 'plot' }>;

interface Cell {
  cx: number;
  cz: number;
}

const garden = (seed: number, did: string, { cx, cz }: Cell): Garden => ({
  kind: 'plot',
  did,
  cx,
  cz,
  ...cellToWorld(seed, cx, cz, { x: 0, z: 0 }),
});

const loadChunk = (snapshot: Snapshot, x: number, z: number) =>
  new ChunkDirectory(snapshot.url, snapshot.manifest.chunks).load(
    Math.floor(x / DATA_CHUNK),
    Math.floor(z / DATA_CHUNK),
  );

/** The garden on a cell, or null when nobody lives there. */
export async function gardenAt(snapshot: Snapshot, cell: Cell): Promise<Garden | null> {
  const { seed } = snapshot.manifest;
  const c = cellToWorld(seed, cell.cx, cell.cz, { x: 0, z: 0 });
  const chunk = await loadChunk(snapshot, c.x, c.z);
  const plot = chunk?.plots.find(([cx, cz]) => cx === cell.cx && cz === cell.cz);
  return plot ? garden(seed, plot[2], cell) : null;
}

/** The garden of an account, or null when it has none on this map. */
export async function gardenOf(snapshot: Snapshot, did: string): Promise<Garden | null> {
  const cell = await findPlot(snapshot, did);
  return cell && garden(snapshot.manifest.seed, did, cell);
}

export async function anyGarden(snapshot: Snapshot): Promise<Garden | null> {
  const plot = await anyPlot(snapshot);
  return plot && garden(snapshot.manifest.seed, plot.did, plot);
}

/** Where a journey to the selection ends: before the garden, or at the garden nearest to the middle of a place. */
export async function destinationOf(snapshot: Snapshot, s: Selection): Promise<Destination> {
  if (s.kind === 'plot') {
    return toPlot(snapshot, s.did, s);
  }
  const { seed } = snapshot.manifest;
  const chunk = await loadChunk(snapshot, s.x, s.z);
  const near = (chunk?.plots ?? [])
    .map(([cx, cz, did]) => garden(seed, did, { cx, cz }))
    .map(g => ({ g, d: (g.x - s.x) ** 2 + (g.z - s.z) ** 2 }))
    .sort((a, b) => a.d - b.d)[0]?.g;
  return near ? { ...toPlot(snapshot, near.did, near), did: null } : { x: s.x, z: s.z, heading: null, did: null };
}

function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
}

/** Most accounts looked up for one list; about a third of the characters have a garden here. */
const TRIES = 24;

/** A few gardens whose owners have a character, so somebody is walking there; every call picks others. */
export async function livelyGardens(game: Game, count: number, signal: AbortSignal): Promise<Garden[]> {
  const out: Garden[] = [];
  const dids = shuffled([...game.figures.owners]).slice(0, TRIES);
  while (out.length < count && dids.length > 0 && !signal.aborted) {
    const found = await Promise.all(dids.splice(0, count).map(did => gardenOf(game.snapshot, did).catch(() => null)));
    out.push(...found.filter(g => g !== null));
  }
  return out.slice(0, count);
}

/** A few gardens their owners decorated. */
export async function decoratedGardens(game: Game, count: number): Promise<Garden[]> {
  const cells = shuffled(game.plots.cells).slice(0, count);
  const found = await Promise.all(cells.map(c => gardenAt(game.snapshot, c).catch(() => null)));
  return found.filter(g => g !== null);
}
