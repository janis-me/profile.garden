// The profile of the signed-in account. The game shows it to its owner only, so accounts that hide from visitors
// without a login are shown here too, unlike on plot cards (ProfileStore.ts).
import { type AtprotoClient, fetchProfiles, type ProfileSummary } from '@profile-garden/core';
import { useEffect, useState } from 'react';

const cache = new Map<string, Promise<ProfileSummary | null>>();

function load(client: AtprotoClient, did: string): Promise<ProfileSummary | null> {
  let p = cache.get(did);
  if (!p) {
    p = fetchProfiles(client, [did]).then(
      found => found.get(did) ?? null,
      () => {
        // offline or refused: the next window that asks tries again
        cache.delete(did);
        return null;
      },
    );
    cache.set(did, p);
  }
  return p;
}

/** The account's profile, or null while it loads, when it has none, and when nobody is signed in. */
export function useAccountProfile(client: AtprotoClient, did: string | null): ProfileSummary | null {
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  useEffect(() => {
    let current = true;
    setProfile(null);
    if (did !== null) {
      void load(client, did).then(p => {
        if (current) {
          setProfile(p);
        }
      });
    }
    return () => {
      current = false;
    };
  }, [client, did]);
  return profile;
}
