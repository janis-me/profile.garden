/**
 * Opting out of the game. There is no opt-out shared by atproto apps, so the account says it in its own repo: while it
 * has a `garden.profile.optOut` record, the game does not show it and the bake leaves it out (consent.py).
 */
import type {} from '@atcute/atproto';
import { type Client, ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import { type GardenProfileOptOut, OPT_OUT_COLLECTION, OPT_OUT_RKEY } from '@profile-garden/lexicons';
import { type FetchOptions, fetchRecord, listOwners, type PdsLocator } from './repos.ts';

/**
 * Accounts the relay lists with an opt-out. The relay can still list an account that deleted its record; `hasOptOut`
 * settles it.
 */
export const listOptOuts = (options: FetchOptions & { relay?: string } = {}): Promise<Set<string>> =>
  listOwners(OPT_OUT_COLLECTION, options);

/** Whether the account's own server has the record. Throws if the server cannot be asked. */
export async function hasOptOut(did: string, locate: PdsLocator, options: FetchOptions = {}): Promise<boolean> {
  if ((await locate(did)) === null) {
    throw new Error(`no server found for ${did}`);
  }
  return (await fetchRecord(did, OPT_OUT_COLLECTION, OPT_OUT_RKEY, locate, options)) !== null;
}

/** Opts the account out, or back in. `client` must be authenticated as `did`. */
export async function saveOptOut(client: Client, did: Did, out: boolean): Promise<void> {
  const at = { repo: did, collection: OPT_OUT_COLLECTION, rkey: OPT_OUT_RKEY } as const;
  if (out) {
    const record: GardenProfileOptOut.Main = { $type: OPT_OUT_COLLECTION, createdAt: new Date().toISOString() };
    await ok(client.post('com.atproto.repo.putRecord', { input: { ...at, record } }));
  } else {
    await ok(client.post('com.atproto.repo.deleteRecord', { input: at }));
  }
}
