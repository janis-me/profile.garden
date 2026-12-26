/**
 * Plot records (`garden.profile.plot`) in players' own repos: which accounts have one, reading one, saving one.
 * Writing needs an authenticated client (OAuth in the game); everything else is public.
 */
import type {} from '@atcute/atproto';
import type { Client } from '@atcute/client';
import { safeParse } from '@atcute/lexicons';
import { isDid } from '@atcute/lexicons/syntax';
import { GardenProfilePlot, PLOT_COLLECTION, PLOT_RKEY } from '@profile-garden/lexicons';
import { type FetchOptions, fetchRecord, listOwners, type PdsLocator } from './repos.ts';

export type PlotRecord = GardenProfilePlot.Main;

/** A plot record as stored. `record` is null if the stored data is not a valid plot (render the default then). */
export interface StoredPlot {
  cid: string;
  record: PlotRecord | null;
  /** The stored data as read, unknown fields included. Edits start from this, never from a rebuilt object. */
  raw: unknown;
}

/** Thrown by `savePlot` when the record changed since it was read (another tab or device saved). */
export class PlotConflictError extends Error {
  public constructor() {
    super('the plot record changed since it was read');
  }
}

/** The plot record of a repo, validated. A record that fails validation counts as invalid, never as partly valid. */
export const parsePlot = (data: unknown): PlotRecord | null => {
  const result = safeParse(GardenProfilePlot.mainSchema, data);
  return result.ok ? result.value : null;
};

export const emptyPlot = (): PlotRecord => ({ $type: PLOT_COLLECTION });

export const listPlotOwners = (options: FetchOptions & { relay?: string } = {}): Promise<Set<string>> =>
  listOwners(PLOT_COLLECTION, options);

/** The plot record of `did`, read from its PDS. Null if the account has none or its PDS cannot be found. */
export async function fetchPlot(
  did: string,
  locate: PdsLocator,
  options: FetchOptions = {},
): Promise<StoredPlot | null> {
  const stored = await fetchRecord(did, PLOT_COLLECTION, PLOT_RKEY, locate, options);
  return stored && { cid: stored.cid, record: parsePlot(stored.value), raw: stored.value };
}

/**
 * Writes the player's plot record and returns its new CID. `previousCid` is the CID the edit started from, or null
 * for a first save; if the stored record no longer matches it, nothing is written and `PlotConflictError` is thrown.
 * `client` must be authenticated as `did` (for example through the game's OAuth session).
 */
export async function savePlot(
  client: Client,
  did: string,
  record: PlotRecord,
  previousCid: string | null,
): Promise<string> {
  const checked = safeParse(GardenProfilePlot.mainSchema, record);
  if (!checked.ok) {
    throw new Error(`refusing to save an invalid plot record: ${checked.message}`);
  }
  if (!isDid(did)) {
    throw new Error(`not a DID: ${did}`);
  }
  const res = await client.post('com.atproto.repo.putRecord', {
    input: { repo: did, collection: PLOT_COLLECTION, rkey: PLOT_RKEY, record, swapRecord: previousCid },
  });
  if (!res.ok) {
    if (res.data.error === 'InvalidSwap') {
      throw new PlotConflictError();
    }
    throw new Error(
      `putRecord failed (HTTP ${res.status}): ${res.data.error}${res.data.message ? `, ${res.data.message}` : ''}`,
    );
  }
  return res.data.cid;
}
