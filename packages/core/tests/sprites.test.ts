import { describe, expect, it } from 'vitest';
import { fetchSprite, listSpriteOwners } from '../src/index.ts';

const DID = 'did:plc:oky5czdrnfjpqslsw2a5iclo';
const CID = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy';
const locate = () => Promise.resolve('https://pds.example');

const record = (extra: object = {}) => ({
  $type: 'actor.rpg.sprite',
  createdAt: '2026-01-01T00:00:00.000Z',
  spriteSheet: { $type: 'blob', ref: { $link: CID }, mimeType: 'image/png', size: 1200 },
  ...extra,
});

/** A PDS with this record in it. */
function pds(value: unknown) {
  const calls: URL[] = [];
  const fetch = (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'https://pds.example');
    calls.push(url);
    if (url.pathname.endsWith('com.atproto.sync.getBlob')) {
      return Promise.resolve(new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } }));
    }
    return Promise.resolve(
      value === null
        ? Response.json({ error: 'RecordNotFound', message: '' }, { status: 400 })
        : Response.json({ uri: `at://${DID}/actor.rpg.sprite/self`, cid: CID, value }),
    );
  };
  return { fetch: fetch as typeof globalThis.fetch, calls };
}

describe('fetchSprite', () => {
  it('reads the sheet and fills in what the record leaves out', async () => {
    const { fetch, calls } = pds(record({ animationSpeed: 120 }));
    const s = await fetchSprite(DID, locate, { fetch });
    expect(s).toMatchObject({ columns: 3, rows: 4, speed: 120 });
    expect(s?.image.size).toBe(3);
    expect(calls[1]?.searchParams.get('cid')).toBe(CID);
  });

  it('has no character for accounts without a record, with a broken one, or with too few directions', async () => {
    for (const value of [null, { $type: 'actor.rpg.sprite' }, record({ rows: 1 })]) {
      const { fetch, calls } = pds(value);
      expect(await fetchSprite(DID, locate, { fetch })).toBeNull();
      expect(calls).toHaveLength(1);
    }
    expect(await fetchSprite(DID, () => Promise.resolve(null))).toBeNull();
  });
});

describe('listSpriteOwners', () => {
  it('asks the relay for the sprite collection', async () => {
    let asked: URL | undefined;
    const fetch = (input: RequestInfo | URL) => {
      asked = new URL(input instanceof Request ? input.url : String(input));
      return Promise.resolve(Response.json({ repos: [{ did: DID }] }));
    };
    expect(await listSpriteOwners({ relay: 'https://relay.example', fetch: fetch as typeof globalThis.fetch })).toEqual(
      new Set([DID]),
    );
    expect(asked?.searchParams.get('collection')).toBe('actor.rpg.sprite');
  });
});
