/**
 * Plot records (`garden.profile.plot`) in players' own repos: which accounts have one, reading one, saving one.
 * Plain fetch, so the game and a future backend can both use it. Writing needs an authenticated client (OAuth in the
 * game); everything else is public.
 */
import type {} from '@atcute/atproto';
import { Client, ok, simpleFetchHandler } from '@atcute/client';
import { getPdsEndpoint } from '@atcute/identity';
import {
  AtprotoWebDidDocumentResolver,
  CompositeDidDocumentResolver,
  PlcDidDocumentResolver,
} from '@atcute/identity-resolver';
import type { Did, Nsid } from '@atcute/lexicons';
import { safeParse } from '@atcute/lexicons';
import { isDid } from '@atcute/lexicons/syntax';
import { GardenProfilePlot, PLOT_COLLECTION, PLOT_RKEY } from '@profile-garden/lexicons';

export const PUBLIC_RELAY = 'https://relay1.us-east.bsky.network';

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

export interface FetchOptions {
  fetch?: typeof globalThis.fetch;
}

/** The plot record of a repo, validated. A record that fails validation counts as invalid, never as partly valid. */
export const parsePlot = (data: unknown): PlotRecord | null => {
  const result = safeParse(GardenProfilePlot.mainSchema, data);
  return result.ok ? result.value : null;
};

export const emptyPlot = (): PlotRecord => ({ $type: PLOT_COLLECTION });

/** Resolves a DID to its PDS URL, caching each DID for the lifetime of the locator. */
export type PdsLocator = (did: string) => Promise<string | null>;

export function createPdsLocator(options: FetchOptions = {}): PdsLocator {
  const fetchOpt = options.fetch ? { fetch: options.fetch } : {};
  const resolver = new CompositeDidDocumentResolver({
    methods: { plc: new PlcDidDocumentResolver(fetchOpt), web: new AtprotoWebDidDocumentResolver(fetchOpt) },
  });
  const cache = new Map<string, Promise<string | null>>();
  const lookup = async (did: string): Promise<string | null> => {
    if (!isDid(did)) {
      return null;
    }
    try {
      const pds = getPdsEndpoint(await resolver.resolve(did as Did<'plc' | 'web'>));
      // the account owner writes the DID document: only a public https server counts as a PDS
      return pds && isHttps(pds) ? pds : null;
    } catch {
      // not cached, so the next call tries again
      cache.delete(did);
      return null;
    }
  };
  return did => {
    let hit = cache.get(did);
    if (!hit) {
      hit = lookup(did);
      cache.set(did, hit);
    }
    return hit;
  };
}

/** A request to a PDS or the relay gives up after this long (ms), so a server that never answers does not hang. */
const REQUEST_TIMEOUT_MS = 10_000;

function isHttps(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

/** A client for `service` whose requests time out after REQUEST_TIMEOUT_MS. */
export function clientFor(service: string, options: FetchOptions = {}): Client {
  const base = options.fetch ?? globalThis.fetch;
  const fetch: typeof globalThis.fetch = (input, init) => {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    return base(input, { ...init, signal });
  };
  return new Client({ handler: simpleFetchHandler({ service, fetch }) });
}

/**
 * DIDs of all accounts that have a record in `collection`, from the relay's collection index (CORS `*`). Paginates
 * until the relay returns no cursor.
 */
export async function listOwners(
  collection: Nsid,
  options: FetchOptions & { relay?: string } = {},
): Promise<Set<string>> {
  const client = clientFor(options.relay ?? PUBLIC_RELAY, options);
  const out = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await ok(
      client.get('com.atproto.sync.listReposByCollection', {
        params: { collection, limit: 2000, ...(cursor ? { cursor } : {}) },
      }),
    );
    for (const repo of page.repos) {
      out.add(repo.did);
    }
    cursor = page.cursor;
  } while (cursor);
  return out;
}

export const listPlotOwners = (options: FetchOptions & { relay?: string } = {}): Promise<Set<string>> =>
  listOwners(PLOT_COLLECTION, options);

/** The plot record of `did`, read from its PDS. Null if the account has none or its PDS cannot be found. */
export async function fetchPlot(
  did: string,
  locate: PdsLocator,
  options: FetchOptions = {},
): Promise<StoredPlot | null> {
  const pds = await locate(did);
  if (!(pds && isDid(did))) {
    return null;
  }
  const res = await clientFor(pds, options).get('com.atproto.repo.getRecord', {
    params: { repo: did, collection: PLOT_COLLECTION, rkey: PLOT_RKEY },
  });
  if (!res.ok) {
    if (res.data.error === 'RecordNotFound') {
      return null;
    }
    throw new Error(`getRecord failed: ${res.data.error}`);
  }
  if (!res.data.cid) {
    return null;
  }
  return { cid: res.data.cid, record: parsePlot(res.data.value), raw: res.data.value };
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
