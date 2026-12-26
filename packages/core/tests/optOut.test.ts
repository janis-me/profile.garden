import { Client, simpleFetchHandler } from '@atcute/client';
import { describe, expect, it } from 'vitest';
import { hasOptOut, saveOptOut } from '../src/optOut.ts';

const DID = 'did:plc:ewvi7nxzyoun6zhxrhs64oiz';
const PDS = 'https://pds.example.com';
const CID = 'bafyreihqp2jnd2xz6brlpalurllhskvlestx277yhjtofigvsup7csa65u';
const locate = () => Promise.resolve(PDS);
const answer = (body: unknown, status = 200) => ({
  fetch: (() => Promise.resolve(Response.json(body, { status }))) as typeof globalThis.fetch,
});

describe('hasOptOut', () => {
  it('is true while the record exists', async () => {
    const uri = `at://${DID}/garden.profile.optOut/self`;
    expect(await hasOptOut(DID, locate, answer({ uri, cid: CID, value: {} }))).toBe(true);
    expect(await hasOptOut(DID, locate, answer({ error: 'RecordNotFound' }, 400))).toBe(false);
  });

  it('does not take a server that cannot be asked for a no', async () => {
    await expect(hasOptOut(DID, () => Promise.resolve(null))).rejects.toThrow('no server');
    await expect(hasOptOut(DID, locate, answer({ error: 'InternalServerError' }, 500))).rejects.toThrow('getRecord');
  });
});

describe('saveOptOut', () => {
  it('writes the record, and deletes it to come back', async () => {
    const sent: { path: string; body: Record<string, unknown> }[] = [];
    const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      sent.push({ path: new URL(req.url).pathname, body: (await req.json()) as Record<string, unknown> });
      return Response.json({ uri: `at://${DID}/garden.profile.optOut/self`, cid: CID });
    };
    const client = new Client({ handler: simpleFetchHandler({ service: PDS, fetch }) });
    await saveOptOut(client, DID, true);
    await saveOptOut(client, DID, false);
    const at = { repo: DID, collection: 'garden.profile.optOut', rkey: 'self' };
    expect(sent[0]).toMatchObject({ path: '/xrpc/com.atproto.repo.putRecord', body: at });
    expect(sent[1]).toMatchObject({ path: '/xrpc/com.atproto.repo.deleteRecord', body: at });
  });
});
