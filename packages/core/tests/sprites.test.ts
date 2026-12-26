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

const blob = (cid: string) => ({ $type: 'blob', ref: { $link: cid }, mimeType: 'image/png', size: 300 });
const MUG = 'bafkreibm4b3jyqafjo27oix4qmlzrpfffrtdaj7mamhgoqqdbendnugmd4';
const PACK = 'bafkreicim3kut4okwnlkpab5rkjjj3vhsfkv7t4cltpbl4mbk5fqdn4dpa';

/** A PDS with this sprite record in it, and the layers it was made from; `broken` is a blob it fails to serve. */
function pds(value: unknown, generator: unknown = null, broken?: string) {
  const calls: URL[] = [];
  const fetch = (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'https://pds.example');
    calls.push(url);
    if (url.pathname.endsWith('com.atproto.sync.getBlob')) {
      if (url.searchParams.get('cid') === broken) {
        return Promise.resolve(Response.json({ error: 'BlobNotFound', message: '' }, { status: 400 }));
      }
      return Promise.resolve(new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } }));
    }
    const collection = url.searchParams.get('collection');
    const found = collection === 'actor.rpg.generator' ? generator : value;
    return Promise.resolve(
      found === null
        ? Response.json({ error: 'RecordNotFound', message: '' }, { status: 400 })
        : Response.json({ uri: `at://${DID}/${collection}/self`, cid: CID, value: found }),
    );
  };
  return { fetch: fetch as typeof globalThis.fetch, calls };
}

describe('fetchSprite', () => {
  it('reads the sheet and fills in what the record leaves out', async () => {
    const { fetch, calls } = pds(record({ animationSpeed: 120 }));
    const s = await fetchSprite(DID, locate, { fetch });
    expect(s).toMatchObject({ columns: 3, rows: 4, speed: 120, carried: [] });
    expect(s?.image.size).toBe(3);
    expect(calls.some(c => c.searchParams.get('cid') === CID)).toBe(true);
  });

  it('reads what the character carries from the layers it was made from', async () => {
    const generator = {
      layers: [
        // longer than the lexicon allows, as in many records
        { id: 'tops', blob: blob(CID), colors: { main: 'rgb(12, 34, 56)' } },
        { id: 'righthand', blob: blob(MUG), title: 'Coffee Mug' },
        { id: 'lefthand', blob: blob(MUG), disabled: true },
        { id: 'hind', blob: blob(PACK) },
      ],
    };
    const { fetch, calls } = pds(record(), generator);
    const s = await fetchSprite(DID, locate, { fetch });
    expect(s?.carried.map(c => c.place)).toEqual(['hand', 'back']);
    expect(new Set(calls.flatMap(c => c.searchParams.get('cid') ?? []))).toEqual(new Set([CID, MUG, PACK]));
  });

  it('shows the character without them if they cannot be read', async () => {
    for (const generator of [{ layers: 'none' }, { layers: [{ id: 'righthand', blob: blob(MUG) }] }]) {
      const { fetch } = pds(record(), generator, MUG);
      const s = await fetchSprite(DID, locate, { fetch });
      expect(s?.image.size).toBe(3);
      expect(s?.carried).toEqual([]);
    }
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
