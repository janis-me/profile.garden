import { describe, expect, it } from 'vitest';
import { createPublicClient, fetchProfiles, isHiddenWithoutLogin } from '../src/atproto.ts';

const didOf = (n: number) => `did:plc:${String(n).padStart(24, 'a')}`;
const profileOf = (did: string) => ({ did, handle: `${did.slice(-4)}.bsky.social`, labels: [] });

describe('fetchProfiles', () => {
  it('batches by 25 and skips accounts the AppView does not return', async () => {
    const calls: number[] = [];
    const fakeFetch = (input: RequestInfo | URL) => {
      const actors = new URL(String(input)).searchParams.getAll('actors');
      calls.push(actors.length);
      // drop every 10th actor, as the AppView does for deleted or deactivated accounts
      const profiles = actors.filter((_, i) => i % 10 !== 9).map(profileOf);
      return Promise.resolve(Response.json({ profiles }));
    };
    const client = createPublicClient({ fetch: fakeFetch as typeof fetch });
    const dids = Array.from({ length: 60 }, (_, i) => didOf(i));

    const result = await fetchProfiles(client, dids);

    expect(calls).toEqual([25, 25, 10]);
    expect(result.size).toBe(55);
    expect(result.get(didOf(0))).toMatchObject({ handle: 'aaa0.bsky.social', displayName: '', labels: [] });
  });
});

describe('isHiddenWithoutLogin', () => {
  it('honours the !no-unauthenticated self-label', () => {
    expect(isHiddenWithoutLogin({ labels: ['!no-unauthenticated'] })).toBe(true);
    expect(isHiddenWithoutLogin({ labels: ['porn'] })).toBe(false);
  });
});
