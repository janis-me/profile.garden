// Other atproto apps an account uses, for the list of its profiles: an app counts as used when the account's repo has
// a collection under one of the app's lexicon prefixes (`com.atproto.repo.describeRepo` on its PDS, no auth). Profile
// URL patterns were checked against each app's live pages or routes in December 2026.
import type {} from '@atcute/atproto';
import { Client, ok, simpleFetchHandler } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import { isDid } from '@atcute/lexicons/syntax';
import type { PdsLocator } from './plots.ts';

export interface AtprotoApp {
  id: string;
  name: string;
  /** What the account has there, in a few words. */
  about: string;
  /** NSID prefixes of the records the app writes, each ending in a dot. */
  prefixes: readonly string[];
  /** The account's page on the app. */
  url(actor: { did: string; handle: string }): string;
}

const at = (base: string) => (actor: { handle: string }) => `${base}${encodeURIComponent(actor.handle)}`;

/** Bluesky first: every account in the world has a Bluesky profile, so it is listed even without records. */
export const ATPROTO_APPS: readonly AtprotoApp[] = [
  { id: 'bluesky', name: 'Bluesky', about: 'Posts', prefixes: ['app.bsky.'], url: at('https://bsky.app/profile/') },
  {
    id: 'streamplace',
    name: 'Streamplace',
    about: 'Live streams',
    prefixes: ['place.stream.'],
    url: at('https://stream.place/'),
  },
  { id: 'teal', name: 'teal.fm', about: 'Music', prefixes: ['fm.teal.'], url: at('https://teal.fm/profile/') },
  {
    id: 'frontpage',
    name: 'Frontpage',
    about: 'Links',
    prefixes: ['fyi.unravel.frontpage.', 'fyi.frontpage.'],
    url: at('https://frontpage.fyi/profile/'),
  },
  { id: 'whitewind', name: 'WhiteWind', about: 'Blog', prefixes: ['com.whtwnd.'], url: at('https://whtwnd.com/') },
  { id: 'tangled', name: 'Tangled', about: 'Code', prefixes: ['sh.tangled.'], url: at('https://tangled.org/@') },
  {
    id: 'grain',
    name: 'Grain',
    about: 'Photos',
    prefixes: ['social.grain.'],
    url: at('https://grain.social/profile/'),
  },
  {
    id: 'smokesignal',
    name: 'Smoke Signal',
    about: 'Events',
    prefixes: ['events.smokesignal.'],
    url: ({ did }) => `https://smokesignal.events/${encodeURIComponent(did)}`,
  },
  { id: 'linkat', name: 'Linkat', about: 'Links', prefixes: ['blue.linkat.'], url: at('https://linkat.blue/') },
  { id: 'blento', name: 'Blento', about: 'Personal page', prefixes: ['app.blento.'], url: at('https://blento.app/') },
];

/** The apps among ATPROTO_APPS with a collection in `collections`, in list order; Bluesky always. */
export function appsUsed(collections: readonly string[]): AtprotoApp[] {
  return ATPROTO_APPS.filter(
    app => app.id === 'bluesky' || collections.some(c => app.prefixes.some(p => c.startsWith(p))),
  );
}

/** The collections (NSIDs) in an account's repo, or null if its PDS cannot be found or does not answer. */
export async function repoCollections(
  did: string,
  locate: PdsLocator,
  options: { fetch?: typeof globalThis.fetch } = {},
): Promise<string[] | null> {
  const pds = await locate(did);
  if (!(pds && isDid(did))) {
    return null;
  }
  const client = new Client({
    handler: simpleFetchHandler(options.fetch ? { service: pds, fetch: options.fetch } : { service: pds }),
  });
  const repo = await ok(client.get('com.atproto.repo.describeRepo', { params: { repo: did as Did } }));
  return repo.collections;
}
