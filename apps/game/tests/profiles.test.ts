import type { ProfileSummary } from '@profile-garden/core';
import { describe, expect, it } from 'vitest';
import { BATCH, type ProfileSource, ProfileStore } from '../src/profiles/ProfileStore.ts';

const did = (i: number) => `did:plc:${String(i).padStart(24, 'x')}`;
const profile = (d: string, labels: string[] = []): ProfileSummary => ({
  did: d,
  handle: `${d.slice(-4)}.test`,
  displayName: '',
  description: '',
  avatar: null,
  labels,
});

/** A source that records its calls and answers when `release` is called. */
function fakeSource(answer: (dids: readonly string[]) => ProfileSummary[]) {
  const calls: (readonly string[])[] = [];
  let release: () => void = () => undefined;
  const source: ProfileSource = {
    fetch: dids => {
      calls.push(dids);
      return new Promise(resolve => {
        release = () => resolve(new Map(answer(dids).map(p => [p.did, p])));
      });
    },
  };
  return { source, calls, release: () => release() };
}

const settle = () => new Promise(r => setTimeout(r, 0));

describe('ProfileStore', () => {
  it('waits for a full batch unless a plot is urgent', () => {
    const { source, calls } = fakeSource(dids => dids.map(d => profile(d)));
    const store = new ProfileStore({ source, interval: 1000 });
    store.want([did(1), did(2)]);
    store.tick(0, false);
    expect(calls).toHaveLength(0);
    store.tick(1500, true);
    expect(calls).toEqual([[did(1), did(2)]]);
  });

  it('sends at most BATCH DIDs, one request at a time, and caches the answers', async () => {
    const { source, calls, release } = fakeSource(dids => dids.map(d => profile(d)));
    const store = new ProfileStore({ source, interval: 1000 });
    store.want(Array.from({ length: 60 }, (_, i) => did(i)));
    store.tick(0, false);
    store.tick(5000, true);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveLength(BATCH);
    release();
    await settle();
    expect(store.get(did(0))?.handle).toBe(`${did(0).slice(-4)}.test`);
    store.tick(5000, false);
    expect(calls[1]?.[0]).toBe(did(BATCH));
  });

  it('shows no name for hidden, missing and invalid accounts', async () => {
    const { source, release } = fakeSource(() => [
      profile(did(1), ['!no-unauthenticated']),
      { ...profile(did(2)), handle: 'handle.invalid' },
      profile(did(3)),
    ]);
    const store = new ProfileStore({ source });
    store.want([did(1), did(2), did(3), did(4)]);
    store.tick(0, true);
    release();
    await settle();
    expect([1, 2, 3, 4].map(i => store.get(did(i))?.handle ?? null)).toEqual([
      null,
      null,
      `${did(3).slice(-4)}.test`,
      null,
    ]);
  });

  it('backs off after an error and keeps the DIDs wanted', async () => {
    const calls: number[] = [];
    const store = new ProfileStore({
      source: {
        fetch: () => {
          calls.push(1);
          return Promise.reject(new Error('offline'));
        },
      },
      interval: 1000,
    });
    store.want([did(1)]);
    store.tick(0, true);
    await settle();
    store.tick(1500, true);
    expect(calls).toHaveLength(1);
    store.tick(3500, true);
    expect(calls).toHaveLength(2);
    expect(store.get(did(1))).toBeUndefined();
  });
});
