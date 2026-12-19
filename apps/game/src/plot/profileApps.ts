// Which atproto apps a plot owner uses (core apps.ts), read once per owner and page.
import { type AtprotoApp, appsUsed, createPdsLocator, repoCollections } from '@profile-garden/core';

const locate = createPdsLocator();
/** Per DID for the page: a repo's collections rarely change while someone plays. */
const cache = new Map<string, Promise<AtprotoApp[]>>();

/** The owner's apps; Bluesky only if the repo cannot be read. */
export function appsOf(did: string): Promise<AtprotoApp[]> {
  let apps = cache.get(did);
  if (!apps) {
    apps = repoCollections(did, locate)
      .then(c => {
        if (!c) {
          throw new Error('no PDS found');
        }
        return appsUsed(c);
      })
      .catch(() => {
        // a failed read is not cached, so the next look tries again
        cache.delete(did);
        return appsUsed([]);
      });
    cache.set(did, apps);
  }
  return apps;
}
