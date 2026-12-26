import { describe, expect, it } from 'vitest';
import { type AppAccess, appById, type FeedItem, type FeedPage } from '../src/apps/index.ts';
import { createPublicClient } from '../src/atproto.ts';

const DID = 'did:plc:ewvi7nxzyoun6zhxrhs64oiz';
const REPO = 'did:plc:z72i7hdynmk6r22z27h6tvur';
const alice = { did: DID, handle: 'alice.test' };

/** Access whose requests are answered by method name (the last part of the path). */
function access(answers: Record<string, (params: URLSearchParams) => unknown>): AppAccess {
  const fetch = (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const answer = answers[url.pathname.slice(url.pathname.lastIndexOf('/') + 1)]?.(url.searchParams);
    return Promise.resolve(
      answer === undefined
        ? Response.json({ error: 'RecordNotFound', message: '' }, { status: 400 })
        : Response.json(answer),
    );
  };
  return {
    appview: createPublicClient({ fetch }),
    locate: did => Promise.resolve(did === REPO ? 'https://knot.test' : 'https://pds.test/'),
    fetch,
  };
}

const load = async (app: string, a: AppAccess): Promise<FeedPage> => {
  const page = await appById(app)?.feed?.load(alice, a);
  if (!page) {
    throw new Error(`${app} has no feed`);
  }
  return page;
};

const post = (rkey: string, over: object = {}, record: object = {}) => ({
  uri: `at://${DID}/app.bsky.feed.post/${rkey}`,
  cid: 'c',
  author: { did: DID, handle: 'alice.test', labels: [] },
  record: { text: `post ${rkey}`, createdAt: '2026-12-01T00:00:00Z', ...record },
  indexedAt: '2026-12-02T00:00:00Z',
  likeCount: 3,
  labels: [],
  ...over,
});
const images = {
  $type: 'app.bsky.embed.images#view',
  images: [{ thumb: 'https://cdn.test/a', fullsize: 'https://cdn.test/A', alt: 'a hedge' }],
};
const feedOf = async (...posts: object[]): Promise<FeedItem[]> =>
  (await load('bluesky', access({ 'app.bsky.feed.getAuthorFeed': () => ({ feed: posts }) }))).items;

describe('Bluesky posts', () => {
  it('have text, pictures with their description, and a link', async () => {
    const [item] = await feedOf({ post: post('one', { embed: images }) });
    expect(item).toMatchObject({
      url: `https://bsky.app/profile/${DID}/post/one`,
      text: 'post one',
      at: '2026-12-01T00:00:00Z',
      pictures: [{ url: 'https://cdn.test/a', alt: 'a hedge' }],
      adult: false,
    });
    expect(item?.counts.at(-1)).toEqual({ label: 'likes', value: 3 });
  });

  it('come without what others wrote', async () => {
    const other = { did: 'did:plc:bob', handle: 'bob.test', labels: [] };
    const items = await feedOf(
      { post: post('mine') },
      { post: post('theirs', { author: other }), reason: { $type: 'app.bsky.feed.defs#reasonRepost' } },
      { post: post('reply', { author: other }) },
    );
    expect(items.map(i => i.text)).toEqual(['post mine']);
  });

  it('follow labels: hidden ones are left out, adult ones lose their pictures', async () => {
    const hidden = { did: DID, handle: 'alice.test', labels: [{ val: '!no-unauthenticated' }] };
    const items = await feedOf(
      { post: post('hidden', { labels: [{ val: '!hide' }] }) },
      { post: post('private', { author: hidden }) },
      { post: post('adult', { embed: images, labels: [{ val: 'nudity' }] }) },
      { post: post('cleared', { embed: images, labels: [{ val: 'nudity', neg: true }] }) },
    );
    expect(items.map(i => [i.text, i.adult, i.pictures.length])).toEqual([
      ['post adult', true, 0],
      ['post cleared', false, 1],
    ]);
  });

  it('go on page by page', async () => {
    const a = access({
      'app.bsky.feed.getAuthorFeed': p =>
        p.get('cursor') === 'next'
          ? { feed: [{ post: post('two') }] }
          : { feed: [{ post: post('one') }], cursor: 'next' },
    });
    const next = await (await load('bluesky', a)).more?.();
    expect(next?.items.map(i => i.text)).toEqual(['post two']);
    expect(next?.more).toBeNull();
  });
});

describe('Tangled repositories', () => {
  const record = (collection: string, rkey: string, value: object) => ({
    uri: `at://${DID}/${collection}/${rkey}`,
    cid: 'c',
    value: { $type: collection, ...value },
  });

  it('are read from the old and the new records, each once, newest first', async () => {
    const lists: Record<string, object[]> = {
      'org.tangled.repo.declaration': [
        record('org.tangled.repo.declaration', 'garden', { repo: REPO, createdAt: '2026-12-01T00:00:00Z' }),
        record('org.tangled.repo.declaration', 'both', { repo: REPO, createdAt: '2026-10-01T00:00:00Z' }),
      ],
      'sh.tangled.repo': [
        record('sh.tangled.repo', '3abc', { name: 'Both', description: 'from before', knot: 'knot1.tangled.sh' }),
        record('sh.tangled.repo', '3abd', { name: 'old', createdAt: '2025-01-01T00:00:00+03:00' }),
        record('sh.tangled.repo', '3abe', { name: 'test', knot: 'localhost:6444' }),
      ],
    };
    const { items, more } = await load(
      'tangled',
      access({
        'com.atproto.repo.listRecords': p => ({ records: lists[p.get('collection') ?? ''] ?? [] }),
        'com.atproto.repo.getRecord': p =>
          p.get('repo') === REPO
            ? { uri: 'at://x/y/z', cid: 'c', value: { description: 'A walled garden' } }
            : undefined,
      }),
    );
    expect(items.map(i => [i.title, i.text])).toEqual([
      ['garden', 'A walled garden'],
      ['both', 'from before'],
      ['old', ''],
    ]);
    expect(items[0]?.url).toBe('https://tangled.org/@alice.test/garden');
    expect(more).toBeNull();
  });
});

describe('Streamplace', () => {
  const live = appById('streamplace')?.live;
  const stream = (over: object = {}) => ({
    author: { did: DID, handle: 'alice.test' },
    record: { title: 'Pruning', createdAt: '2026-12-26T10:00:00Z', thumb: { ref: { $link: 'cid1' } }, ...over },
    viewerCount: { count: 4 },
  });

  it('lists who is live, without streams that ended and answers that make no sense', async () => {
    const a = access({
      'place.stream.live.getLiveUsers': () => ({
        streams: [stream(), stream({ endedAt: '2026-12-26T11:00:00Z' }), { author: 'nobody' }],
      }),
    });
    expect(await live?.streams(a)).toEqual([
      { ...alice, title: 'Pruning', since: '2026-12-26T10:00:00Z', viewers: 4, picture: 'cid1' },
    ]);
  });

  it('knows what the streamer warns about, and takes an unknown warning seriously', async () => {
    const s = { ...alice, title: '', since: null, viewers: 0, picture: 'cid1' };
    const warnings = ['nudity', 'language', 'somethingNew'].map(w => `place.stream.metadata.contentWarnings#${w}`);
    const a = access({
      'com.atproto.repo.getRecord': () => ({ uri: 'at://x/y/z', cid: 'c', value: { contentWarnings: { warnings } } }),
    });
    const found = await live?.details(s, a);
    expect(found?.warnings.map(w => w.level)).toEqual(['adult', 'mild', 'strong']);
    expect(found?.picture).toBe(
      `https://pds.test/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(DID)}&cid=cid1`,
    );
    expect(await live?.details({ ...s, picture: null }, access({}))).toEqual({ picture: null, warnings: [] });
  });

  it('plays in its own frame', () => {
    expect(live?.player(alice)).toBe('https://stream.place/embed/alice.test');
  });
});
