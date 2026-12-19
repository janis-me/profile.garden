import { describe, expect, it } from 'vitest';
import { ATPROTO_APPS, appsUsed, repoCollections } from '../src/apps.ts';

const DID = 'did:plc:alice000000000000000000000';

describe('atproto apps', () => {
  it('lists Bluesky always and other apps only when the repo has their records', () => {
    expect(appsUsed([]).map(a => a.id)).toEqual(['bluesky']);
    const used = appsUsed(['app.bsky.feed.post', 'fm.teal.alpha.feed.play', 'sh.tangled.repo', 'com.example.thing']);
    expect(used.map(a => a.id)).toEqual(['bluesky', 'teal', 'tangled']);
  });

  it('builds profile links from the handle, or the DID where the app wants one', () => {
    const actor = { did: DID, handle: 'alice.test' };
    const byId = new Map(ATPROTO_APPS.map(a => [a.id, a.url(actor)]));
    expect(byId.get('bluesky')).toBe('https://bsky.app/profile/alice.test');
    expect(byId.get('tangled')).toBe('https://tangled.org/@alice.test');
    expect(byId.get('smokesignal')).toBe(`https://smokesignal.events/${encodeURIComponent(DID)}`);
  });

  it('reads the collections of a repo from its PDS', async () => {
    const urls: string[] = [];
    const fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      urls.push(new Request(input, init).url);
      return Promise.resolve(
        Response.json({
          handle: 'alice.test',
          did: DID,
          didDoc: {},
          collections: ['app.bsky.feed.post'],
          handleIsCorrect: true,
        }),
      );
    };
    const collections = await repoCollections(DID, () => Promise.resolve('https://pds.test'), { fetch });
    expect(collections).toEqual(['app.bsky.feed.post']);
    const url = new URL(urls[0] ?? '');
    expect(url.origin + url.pathname).toBe('https://pds.test/xrpc/com.atproto.repo.describeRepo');
    expect(url.searchParams.get('repo')).toBe(DID);
    expect(await repoCollections(DID, () => Promise.resolve(null), { fetch })).toBeNull();
  });
});
