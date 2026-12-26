import { Client, simpleFetchHandler } from '@atcute/client';
import { describe, expect, it } from 'vitest';
import { countLikes, fetchLikes, newLike, removeLike, saveLike } from '../src/likes.ts';
import { fetchMarkers, type MarkerRecord, markerRecord, saveMarker } from '../src/markers.ts';
import { RecordConflictError } from '../src/writes.ts';

const ME = 'did:plc:ewvi7nxzyoun6zhxrhs64oiz';
const FRIEND = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const PDS = 'https://pds.example.com';
const CID = 'bafyreihqp2jnd2xz6brlpalurllhskvlestx277yhjtofigvsup7csa65u';
const NOW = new Date('2026-12-26T12:00:00.000Z');
const TID = '3mavk2abcd22z';
const locate = () => Promise.resolve(PDS);

interface Sent {
  path: string;
  params: URLSearchParams;
  body: Record<string, unknown>;
}

/** A fake server that remembers what it is asked. */
function server(answer: (sent: Sent) => Response) {
  const sent: Sent[] = [];
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const body = req.method === 'POST' ? ((await req.json()) as Record<string, unknown>) : {};
    const s = { path: url.pathname, params: url.searchParams, body };
    sent.push(s);
    return answer(s);
  }) as typeof globalThis.fetch;
  return { sent, fetch, client: new Client({ handler: simpleFetchHandler({ service: PDS, fetch }) }) };
}

const row = (collection: string, rkey: string, value: unknown) => ({
  uri: `at://${ME}/${collection}/${rkey}`,
  cid: CID,
  value,
});

describe('likes', () => {
  const like = (subject: string, createdAt: string) => ({ $type: 'garden.profile.like', subject, createdAt });

  it('reads all pages, the newest first, without the invalid ones', async () => {
    const { fetch, sent } = server(({ params }) =>
      params.has('cursor')
        ? Response.json({ records: [row('garden.profile.like', 'x', like(ME, '2026-12-25T00:00:00Z'))] })
        : Response.json({
            cursor: 'more',
            records: [
              row('garden.profile.like', FRIEND, like(FRIEND, '2026-12-01T00:00:00Z')),
              row('garden.profile.like', 'bad', like('someone', '2026-12-01T00:00:00Z')),
            ],
          }),
    );
    expect((await fetchLikes(ME, locate, { fetch })).map(l => [l.subject, l.rkey])).toEqual([
      [ME, 'x'],
      [FRIEND, FRIEND],
    ]);
    expect(sent).toHaveLength(2);
  });

  it('writes the like under the DID, so that it can be taken back without a lookup', async () => {
    const { client, sent } = server(() => Response.json({ uri: `at://${ME}/garden.profile.like/x`, cid: CID }));
    const made = newLike(FRIEND, NOW);
    expect(made).toEqual({ subject: FRIEND, rkey: FRIEND, createdAt: NOW.toISOString() });
    if (made) {
      await saveLike(client, ME, made);
    }
    await removeLike(client, ME, FRIEND);
    const at = { repo: ME, collection: 'garden.profile.like', rkey: FRIEND };
    expect(sent[0]).toMatchObject({
      path: '/xrpc/com.atproto.repo.putRecord',
      body: { ...at, record: like(FRIEND, NOW.toISOString()) },
    });
    expect(sent[0]?.body).not.toHaveProperty('swapRecord');
    expect(sent[1]).toMatchObject({ path: '/xrpc/com.atproto.repo.deleteRecord', body: at });
  });

  it('refuses a DID that cannot be a record key', () => {
    expect(newLike('did:web:localhost%3A3000', NOW)).toBeNull();
    expect(newLike('alice.example.com', NOW)).toBeNull();
    expect(newLike('did:web:alice.example.com', NOW)?.rkey).toBe('did:web:alice.example.com');
  });

  it('asks the backlink index for the count', async () => {
    const { fetch, sent } = server(() => Response.json({ total: 12 }));
    expect(await countLikes(FRIEND, { fetch })).toBe(12);
    expect(Object.fromEntries(sent[0]?.params ?? [])).toEqual({
      target: FRIEND,
      collection: 'garden.profile.like',
      path: '.subject',
    });
  });
});

describe('markers', () => {
  const place = { $type: 'garden.profile.marker#plot', did: FRIEND } as const;
  const look = { name: ' The old oak ', icon: 'leaf', color: 'green' };
  const stored = (over: object = {}) => ({
    $type: 'garden.profile.marker',
    place,
    name: 'Oak',
    createdAt: '2026-12-01T00:00:00.000Z',
    ...over,
  });

  it('keeps markers with a kind of place it does not know', async () => {
    const { fetch } = server(() =>
      Response.json({
        records: [
          row('garden.profile.marker', TID, stored({ place: { $type: 'garden.profile.marker#route', length: 3 } })),
          row('garden.profile.marker', 'bad', stored({ place: { did: FRIEND } })),
        ],
      }),
    );
    const markers = await fetchMarkers(ME, locate, { fetch });
    expect(markers.map(m => m.rkey)).toEqual([TID]);
  });

  it('says so when the markers cannot be read', async () => {
    await expect(fetchMarkers(ME, () => Promise.resolve(null))).rejects.toThrow('no server');
  });

  it('makes a record, and changes one without losing what it does not know', () => {
    expect(markerRecord(null, place, look, NOW)).toEqual({
      $type: 'garden.profile.marker',
      place,
      name: 'The old oak',
      icon: 'leaf',
      color: 'green',
      createdAt: NOW.toISOString(),
    });
    const before = stored({ future: 1 }) as MarkerRecord;
    const after = markerRecord(before, place, { ...look, name: ' ' }, NOW);
    expect(after).toMatchObject({ future: 1, icon: 'leaf', createdAt: before.createdAt, updatedAt: NOW.toISOString() });
    expect(after).not.toHaveProperty('name');
  });

  it('saves over the version it read, and tells when that changed', async () => {
    const { client, sent } = server(() => Response.json({ error: 'InvalidSwap', message: '' }, { status: 400 }));
    const record = markerRecord(null, place, look, NOW);
    await expect(saveMarker(client, ME, { rkey: TID, cid: CID, record })).rejects.toBeInstanceOf(RecordConflictError);
    expect(sent[0]?.body).toMatchObject({ rkey: TID, swapRecord: CID });
  });

  it('refuses to send an invalid marker', async () => {
    const { client, sent } = server(() => Response.json({}));
    const record = markerRecord(null, place, { ...look, name: 'x'.repeat(51) }, NOW);
    await expect(saveMarker(client, ME, { rkey: TID, cid: null, record })).rejects.toThrow('invalid marker');
    expect(sent).toHaveLength(0);
  });
});
