// Where the player starts: in front of the plot of an account given by handle or DID, else the snapshot's default.
import { type AtprotoClient, cellToWorld, type P2, plotFront, resolveHandle } from '@profile-garden/core';
import { findPlot, type Snapshot } from './snapshot.ts';

export interface Spawn {
  x: number;
  z: number;
  /** Set when the spawn is an account's plot. */
  did: string | null;
  /** Facing angle towards the plot (0 looks along -z), when there is one. */
  heading: number | null;
  /** Why the requested account could not be used, for the status line. */
  note: string | null;
}

export async function resolveSpawn(
  snapshot: Snapshot,
  at: string | null,
  client: AtprotoClient,
  fetchFn: typeof fetch = fetch,
): Promise<Spawn> {
  const fallback = (note: string | null): Spawn => ({ ...snapshot.manifest.spawn, did: null, heading: null, note });
  if (!at) {
    return fallback(null);
  }
  const did = at.startsWith('did:') ? at : await resolveHandle(client, at.replace(/^@/, ''));
  if (!did) {
    return fallback(`${at} does not resolve to an account`);
  }
  const cell = await findPlot(snapshot, did, fetchFn);
  if (!cell) {
    return fallback(`${at} has no plot in this map`);
  }
  const p: P2 = { x: 0, z: 0 };
  const { seed } = snapshot.manifest;
  plotFront(seed, cell.cx, cell.cz, p);
  const centre: P2 = { x: 0, z: 0 };
  cellToWorld(seed, cell.cx, cell.cz, centre);
  const heading = Math.atan2(-(centre.x - p.x), -(centre.z - p.z));
  return { x: p.x, z: p.z, did, heading, note: null };
}
