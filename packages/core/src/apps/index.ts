/**
 * The atproto apps the game knows, and which of them an account uses: an app counts as used when the account's repo has a
 * collection under one of the app's lexicon prefixes (`com.atproto.repo.describeRepo` on its PDS, no login). Profile
 * URLs were checked against the live pages in December 2026 (docs/research/24-atproto-apps.md).
 */
import type {} from '@atcute/atproto';
import { ok } from '@atcute/client';
import { isDid } from '@atcute/lexicons/syntax';
import { clientFor, type FetchOptions, type PdsLocator } from '../repos.ts';
import * as all from './all.ts';
import type { AtprotoApp } from './app.ts';
import { bluesky } from './bluesky.ts';

export type * from './app.ts';

/** Bluesky first, then by name. */
export const ATPROTO_APPS: readonly AtprotoApp[] = [
  bluesky,
  ...Object.values(all)
    .filter(app => app !== bluesky)
    .sort((a, b) => a.name.localeCompare(b.name, 'en')),
];

const byId = new Map(ATPROTO_APPS.map(app => [app.id, app]));

export const appById = (id: string): AtprotoApp | null => byId.get(id) ?? null;

/**
 * The apps with a collection in `collections` that may be named to anybody, in list order. Bluesky always: every
 * account in the world has a profile there.
 */
export function appsUsed(collections: readonly string[]): AtprotoApp[] {
  return ATPROTO_APPS.filter(
    app => app === bluesky || (!app.sensitive && collections.some(c => app.prefixes.some(p => c.startsWith(p)))),
  );
}

/** The collections (NSIDs) in an account's repo, or null if its PDS cannot be found or does not answer. */
export async function repoCollections(
  did: string,
  locate: PdsLocator,
  options: FetchOptions = {},
): Promise<string[] | null> {
  const pds = await locate(did);
  if (!(pds && isDid(did))) {
    return null;
  }
  const repo = await ok(clientFor(pds, options).get('com.atproto.repo.describeRepo', { params: { repo: did } }));
  return repo.collections;
}
