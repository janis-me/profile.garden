// Finds gardens for the map: which account's plot lies at a cell, and gardens worth a visit.
import { cellToWorld, DATA_CHUNK, type P2 } from '@profile-garden/core';
import type { Game } from '../app/load.ts';
import { anyPlot, ChunkDirectory, findPlot, type Snapshot } from '../snapshot/snapshot.ts';
import type { Destination } from './flight.ts';
import { toPlot } from './flight.ts';
import { landingAt } from './landing.ts';

/** An account's plot on this map, and its middle. */
export interface Garden {
  kind: 'plot';
  did: string;
  cx: number;
  cz: number;
  x: number;
  z: number;
}

interface Cell {
  cx: number;
  cz: number;
}

export const garden = (seed: number, did: string, { cx, cz }: Cell): Garden => ({
  kind: 'plot',
  did,
  cx,
  cz,
  ...cellToWorld(seed, cx, cz, { x: 0, z: 0 }),
});

const directoryOf = (snapshot: Snapshot) => new ChunkDirectory(snapshot.url, snapshot.manifest.chunks);

const chunkAt = (directory: ChunkDirectory, x: number, z: number) =>
  directory.load(Math.floor(x / DATA_CHUNK), Math.floor(z / DATA_CHUNK));

/** The garden on a cell, or null when nobody lives there. */
export async function gardenAt(snapshot: Snapshot, cell: Cell): Promise<Garden | null> {
  const { seed } = snapshot.manifest;
  const c = cellToWorld(seed, cell.cx, cell.cz, { x: 0, z: 0 });
  const chunk = await chunkAt(directoryOf(snapshot), c.x, c.z);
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

/** Where a journey to a garden ends: on the street before it. */
export const toGarden = (snapshot: Snapshot, g: Garden): Destination => toPlot(snapshot, g.did, g);

/** Where a journey to any point ends: there, or at the nearest spot where one can stand. Null far out on the water. */
export async function toPoint(snapshot: Snapshot, at: P2): Promise<Destination | null> {
  const spot = await landingAt(snapshot, at.x, at.z);
  return spot && { ...spot, heading: null, did: null };
}

/** Where a journey to a place ends: at the garden nearest to its middle. */
export async function toPlace(snapshot: Snapshot, s: P2): Promise<Destination> {
  const { seed } = snapshot.manifest;
  const chunk = await chunkAt(directoryOf(snapshot), s.x, s.z);
  const near = (chunk?.plots ?? [])
    .map(([cx, cz, did]) => garden(seed, did, { cx, cz }))
    .map(g => ({ g, d: (g.x - s.x) ** 2 + (g.z - s.z) ** 2 }))
    .sort((a, b) => a.d - b.d)[0]?.g;
  return near ? { ...toPlot(snapshot, near.did, near), did: null } : { x: s.x, z: s.z, heading: null, did: null };
}

/** The gardens around a point: all of the data chunks it is near to, at least 288 m in every direction. */
export async function gardensAround(snapshot: Snapshot, x: number, z: number): Promise<Garden[]> {
  const { seed } = snapshot.manifest;
  const directory = directoryOf(snapshot);
  const chunks = await Promise.all(
    [-1, 0, 1].flatMap(j => [-1, 0, 1].map(i => chunkAt(directory, x + i * DATA_CHUNK, z + j * DATA_CHUNK))),
  );
  return chunks.flatMap(c => c?.plots ?? []).map(([cx, cz, did]) => garden(seed, did, { cx, cz }));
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
