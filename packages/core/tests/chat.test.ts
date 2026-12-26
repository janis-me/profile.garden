import { Client, simpleFetchHandler } from '@atcute/client';
import { describe, expect, it } from 'vitest';
import { CHAT_SERVICE, canMessage, convoUrl, convoWith } from '../src/chat.ts';

const OTHER = 'did:plc:other0000000000000000000' as const;

describe('chat', () => {
  it('asks the chat service, through the proxy header, for the conversation with one other member', async () => {
    const seen: { url: string; proxy: string | null }[] = [];
    const fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      seen.push({ url: req.url, proxy: req.headers.get('atproto-proxy') });
      const convo = { id: 'c1', rev: '1', members: [], muted: false, unreadCount: 0 };
      return Promise.resolve(Response.json({ convo }));
    };
    const client = new Client({ handler: simpleFetchHandler({ service: 'https://pds.test', fetch }) });
    expect(await convoWith(client, OTHER)).toBe('c1');
    expect(seen).toHaveLength(1);
    const url = new URL(seen[0]?.url ?? '');
    expect(url.pathname).toBe('/xrpc/chat.bsky.convo.getConvoForMembers');
    expect(url.searchParams.getAll('members')).toEqual([OTHER]);
    expect(seen[0]?.proxy).toBe(CHAT_SERVICE);
  });

  it('passes on whether the account can be written to', async () => {
    const answer = (canChat: boolean) =>
      new Client({
        handler: simpleFetchHandler({
          service: 'https://pds.test',
          fetch: () => Promise.resolve(Response.json({ canChat })),
        }),
      });
    expect(await canMessage(answer(true), OTHER)).toBe(true);
    expect(await canMessage(answer(false), OTHER)).toBe(false);
  });

  it('builds the bsky.app chat link', () => {
    expect(convoUrl('3k/x')).toBe('https://bsky.app/messages/3k%2Fx');
  });
});
