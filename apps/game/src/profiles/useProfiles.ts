// Profiles of single accounts for the windows: the player's own and the gardeners on the map. The plots around the
// player go through ProfileStore.ts, which has a request budget. Accounts that hide from visitors without a login or
// opted out come back too; `publicProfile` leaves them out, for everything but the player's own.
import {
  type AtprotoClient,
  fetchProfiles,
  isHiddenWithoutLogin,
  type ProfileSummary,
  searchProfiles,
} from '@profile-garden/core';
import { useEffect, useMemo, useState } from 'react';
import type { OptOuts } from './OptOuts.ts';

interface KnownProfile extends ProfileSummary {
  /** The account does not want to be in the game (OptOuts.ts). */
  optedOut: boolean;
}

type Found = ReadonlyMap<string, KnownProfile | null>;

interface Sources {
  client: AtprotoClient;
  optOuts: OptOuts;
}

const cache = new Map<string, KnownProfile | null>();

/** The profile if it may be shown to anyone, else null. */
export const publicProfile = (p: KnownProfile | null | undefined): KnownProfile | null =>
  p && !p.optedOut && !isHiddenWithoutLogin(p) && p.handle !== 'handle.invalid' ? p : null;

const known = async (p: ProfileSummary, optOuts: OptOuts): Promise<KnownProfile> => ({
  ...p,
  optedOut: await optOuts.hides(p.did),
});

/** Accounts found by a text that may be shown. They are kept, so that choosing one shows it at once. */
export async function searchPublicProfiles(
  { client, optOuts }: Sources,
  text: string,
  limit: number,
  signal: AbortSignal,
): Promise<ProfileSummary[]> {
  const found = await searchProfiles(client, text, limit, signal);
  const shown = (await Promise.all(found.map(p => known(p, optOuts)))).filter(p => publicProfile(p));
  for (const p of shown) {
    cache.set(p.did, p);
  }
  return shown;
}

/** Asks for the profile again when a window needs it next. */
export function forgetProfile(did: string): void {
  cache.delete(did);
}

/** Profiles by DID; null for accounts without one and for those that could not be read, nothing while they load. */
export function useProfiles({ client, optOuts }: Sources, dids: readonly string[]): Found {
  const key = dids.join(' ');
  const [loaded, setLoaded] = useState(0);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const missing = key.split(' ').filter(d => d && !cache.has(d));
    if (missing.length === 0) {
      return;
    }
    let current = true;
    const load = async () => {
      const found = await fetchProfiles(client, missing);
      const all = await Promise.all([...found.values()].map(p => known(p, optOuts)));
      const byDid = new Map(all.map(p => [p.did, p]));
      for (const did of missing) {
        cache.set(did, byDid.get(did) ?? null);
      }
    };
    load().then(
      () => {
        if (current) {
          setLoaded(n => n + 1);
        }
      },
      // offline or refused: the next window that asks tries again
      (e: unknown) => {
        console.warn('profiles not loaded', e);
        if (current) {
          setFailed(new Set(missing));
        }
      },
    );
    return () => {
      current = false;
    };
  }, [client, optOuts, key]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `loaded` counts the changes of the cache
  return useMemo(() => {
    const out = new Map<string, KnownProfile | null>();
    for (const did of key.split(' ')) {
      const p = cache.get(did);
      if (p !== undefined) {
        out.set(did, p);
      } else if (failed.has(did)) {
        out.set(did, null);
      }
    }
    return out;
  }, [key, loaded, failed]);
}

/** The profile of one account, or null while it loads, when it has none, and without an account. */
export function useProfile(sources: Sources, did: string | null): ProfileSummary | null {
  return useProfiles(sources, did === null ? [] : [did]).get(did ?? '') ?? null;
}
