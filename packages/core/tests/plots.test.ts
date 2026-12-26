import { Client, simpleFetchHandler } from '@atcute/client';
import { describe, expect, it } from 'vitest';
import { emptyPlot, fetchPlot, listPlotOwners, type PlotRecord, savePlot } from '../src/plots.ts';
import { createPdsLocator } from '../src/repos.ts';
import { RecordConflictError } from '../src/writes.ts';

const DID = 'did:plc:ewvi7nxzyoun6zhxrhs64oiz';
const PDS = 'https://pds.example.com';
const CID = 'bafyreihqp2jnd2xz6brlpalurllhskvlestx277yhjtofigvsup7csa65u';
const CID2 = 'bafyreicbuu75fo6rvwc2szciubmtp4tkvmdequ3ukalwhlfrfxe7mspvce';

const didDoc = {
  '@context': ['https://www.w3.org/ns/did/v1'],
  id: DID,
  alsoKnownAs: ['at://alice.example.com'],
  verificationMethod: [],
  service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }],
};

type Handler = (url: URL, init?: RequestInit) => Response | undefined;

/** A fake fetch that answers PLC lookups for DID and hands everything else to `handler`. */
function fakeFetch(handler: Handler) {
  const calls: string[] = [];
  const fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    calls.push(`${url.host}${url.pathname}`);
    if (url.host === 'plc.directory') {
      const found = decodeURIComponent(url.pathname) === `/${DID}`;
      return Promise.resolve(found ? Response.json(didDoc) : new Response('', { status: 404 }));
    }
    const body = input instanceof Request ? input : undefined;
    return Promise.resolve(handler(url, init ?? body) ?? new Response('', { status: 500 }));
  };
  return { fetch: fetch as typeof globalThis.fetch, calls };
}

const xrpcError = (status: number, error: string) => Response.json({ error, message: error }, { status });

describe('createPdsLocator', () => {
  it('resolves a DID to its PDS once and caches it', async () => {
    const { fetch, calls } = fakeFetch(() => undefined);
    const locate = createPdsLocator({ fetch });
    expect(await locate(DID)).toBe(PDS);
    expect(await locate(DID)).toBe(PDS);
    expect(calls.filter(c => c.startsWith('plc.directory'))).toHaveLength(1);
  });

  it('returns null for unknown DIDs and for strings that are not DIDs', async () => {
    const { fetch } = fakeFetch(() => undefined);
    const locate = createPdsLocator({ fetch });
    expect(await locate('did:plc:aaaaaaaaaaaaaaaaaaaaaaaa')).toBeNull();
    expect(await locate('alice.example.com')).toBeNull();
  });

  it('ignores a PDS that is not served over https', async () => {
    const plain = { ...didDoc, service: [{ ...didDoc.service[0], serviceEndpoint: 'http://192.168.0.1' }] };
    const fetch = () => Promise.resolve(Response.json(plain));
    expect(await createPdsLocator({ fetch })(DID)).toBeNull();
  });
});

describe('fetchPlot', () => {
  it('returns the record with its CID, and keeps unknown fields in raw', async () => {
    const value = { $type: 'garden.profile.plot', fence: { style: 'hedge' }, future: 1 };
    const { fetch } = fakeFetch(url => {
      expect(url.searchParams.get('collection')).toBe('garden.profile.plot');
      expect(url.searchParams.get('rkey')).toBe('self');
      return Response.json({ uri: `at://${DID}/garden.profile.plot/self`, cid: CID, value });
    });
    const plot = await fetchPlot(DID, createPdsLocator({ fetch }), { fetch });
    expect(plot?.cid).toBe(CID);
    expect(plot?.record?.fence?.style).toBe('hedge');
    expect(plot?.raw).toEqual(value);
  });

  it('marks an invalid record as invalid instead of repairing it', async () => {
    const value = { $type: 'garden.profile.plot', items: [{ x: 1.5, item: { $type: 'x.y.z' } }] };
    const { fetch } = fakeFetch(() => Response.json({ uri: `at://${DID}/garden.profile.plot/self`, cid: CID, value }));
    const plot = await fetchPlot(DID, createPdsLocator({ fetch }), { fetch });
    expect(plot).toMatchObject({ cid: CID, record: null });
  });

  it('returns null when the account has no plot record', async () => {
    const { fetch } = fakeFetch(() => xrpcError(400, 'RecordNotFound'));
    expect(await fetchPlot(DID, createPdsLocator({ fetch }), { fetch })).toBeNull();
  });
});

describe('listPlotOwners', () => {
  it('follows the cursor until the relay returns none', async () => {
    const { fetch } = fakeFetch(url => {
      const page = url.searchParams.get('cursor') ? 2 : 1;
      return Response.json({
        repos: [{ did: `did:plc:${String(page).repeat(24)}` }],
        ...(page === 1 ? { cursor: 'next' } : {}),
      });
    });
    expect([...(await listPlotOwners({ fetch }))]).toEqual([`did:plc:${'1'.repeat(24)}`, `did:plc:${'2'.repeat(24)}`]);
  });
});

describe('savePlot', () => {
  const clientWith = (handler: Handler) => {
    const { fetch } = fakeFetch(handler);
    return new Client({ handler: simpleFetchHandler({ service: PDS, fetch }) });
  };

  it('writes with swapRecord and returns the new CID', async () => {
    let sent: Record<string, unknown> = {};
    const client = clientWith((url, init) => {
      expect(url.pathname).toBe('/xrpc/com.atproto.repo.putRecord');
      sent = JSON.parse(String(init?.body));
      return Response.json({ uri: `at://${DID}/garden.profile.plot/self`, cid: CID2 });
    });
    const record: PlotRecord = { ...emptyPlot(), ground: { style: 'gravel' } };
    expect(await savePlot(client, DID, record, CID)).toBe(CID2);
    expect(sent).toMatchObject({ repo: DID, collection: 'garden.profile.plot', rkey: 'self', swapRecord: CID, record });
  });

  it('sends swapRecord null on a first save, so an existing record is never overwritten', async () => {
    let sent: Record<string, unknown> = {};
    const client = clientWith((_, init) => {
      sent = JSON.parse(String(init?.body));
      return Response.json({ uri: `at://${DID}/garden.profile.plot/self`, cid: CID2 });
    });
    await savePlot(client, DID, emptyPlot(), null);
    expect(sent.swapRecord).toBeNull();
  });

  it('turns a swap mismatch into RecordConflictError', async () => {
    const client = clientWith(() => xrpcError(400, 'InvalidSwap'));
    await expect(savePlot(client, DID, emptyPlot(), CID)).rejects.toBeInstanceOf(RecordConflictError);
  });

  it('refuses to send an invalid record', async () => {
    const client = clientWith(() => {
      throw new Error('must not be called');
    });
    const bad = { ...emptyPlot(), fence: { color: { r: 300, g: 0, b: 0 } } };
    await expect(savePlot(client, DID, bad, null)).rejects.toThrow('invalid plot record');
  });
});
