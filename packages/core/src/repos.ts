/**
 * Records in the accounts' own repos: where a repo lives, which repos have records of a collection, reading one record.
 * Plain fetch without a login, so the game and a future backend can both use it.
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
import { isDid } from '@atcute/lexicons/syntax';

export const PUBLIC_RELAY = 'https://relay1.us-east.bsky.network';

export interface FetchOptions {
  fetch?: typeof globalThis.fetch;
}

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

/** A fetch that gives up after REQUEST_TIMEOUT_MS. */
export function timedFetch(options: FetchOptions = {}): typeof globalThis.fetch {
  const base = options.fetch ?? globalThis.fetch;
  return (input, init) => {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    return base(input, { ...init, signal });
  };
}

/** A client for `service` whose requests time out. */
export function clientFor(service: string, options: FetchOptions = {}): Client {
  return new Client({ handler: simpleFetchHandler({ service, fetch: timedFetch(options) }) });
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

/** A record as its server returned it, not validated. */
export interface StoredRecord {
  cid: string;
  value: unknown;
}

/** A repo with more records of a collection than this is read only so far. */
const MOST_RECORDS = 2000;

/** All records of a collection in the repo of `did`, read from its PDS. */
export async function fetchRecords(
  did: string,
  collection: Nsid,
  locate: PdsLocator,
  options: FetchOptions = {},
): Promise<(StoredRecord & { rkey: string })[]> {
  const pds = await locate(did);
  if (!(pds && isDid(did))) {
    throw new Error(`no server found for ${did}`);
  }
  const client = clientFor(pds, options);
  const out: (StoredRecord & { rkey: string })[] = [];
  let cursor: string | undefined;
  do {
    const page = await ok(
      client.get('com.atproto.repo.listRecords', {
        params: { repo: did, collection, limit: 100, ...(cursor ? { cursor } : {}) },
      }),
    );
    for (const { uri, cid, value } of page.records) {
      out.push({ rkey: uri.slice(uri.lastIndexOf('/') + 1), cid, value });
    }
    cursor = page.records.length > 0 ? page.cursor : undefined;
  } while (cursor && out.length < MOST_RECORDS);
  return out;
}

/** The address of a blob in the repo of `did`, or null if its PDS cannot be found. */
export async function blobUrl(did: string, cid: string, locate: PdsLocator): Promise<string | null> {
  const pds = await locate(did);
  return pds && `${pds.replace(/\/$/, '')}/xrpc/com.atproto.sync.getBlob?${new URLSearchParams({ did, cid })}`;
}

/** One record of `did`, read from its PDS. Null if the account has no such record or its PDS cannot be found. */
export async function fetchRecord(
  did: string,
  collection: Nsid,
  rkey: string,
  locate: PdsLocator,
  options: FetchOptions = {},
): Promise<StoredRecord | null> {
  const pds = await locate(did);
  if (!(pds && isDid(did))) {
    return null;
  }
  const res = await clientFor(pds, options).get('com.atproto.repo.getRecord', {
    params: { repo: did, collection, rkey },
  });
  if (!res.ok) {
    if (res.data.error === 'RecordNotFound') {
      return null;
    }
    throw new Error(`getRecord failed: ${res.data.error}`);
  }
  return res.data.cid ? { cid: res.data.cid, value: res.data.value } : null;
}
