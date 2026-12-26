import { Client, simpleFetchHandler } from '@atcute/client';
import { describe, expect, it } from 'vitest';
import { composeUrl, graphemes, linkFacets, MAX_IMAGE_BYTES, postPicture, postUrl, splitLinks } from '../src/posts.ts';

const DID = 'did:plc:ewvi7nxzyoun6zhxrhs64oiz';
const CID = 'bafyreihqp2jnd2xz6brlpalurllhskvlestx277yhjtofigvsup7csa65u';
const PICTURE_CID = 'bafkreibjfgx2gprinfvicegelk5kosd6y2frmqpqzwqkg7usac74l3t2v4';
const URI = `at://${DID}/app.bsky.feed.post/3labc`;

describe('text of a post', () => {
  it('counts what a reader sees as one character once', () => {
    expect(graphemes('garden')).toBe(6);
    expect(graphemes('\u{1F469}\u200D\u{1F33E}a\u0308')).toBe(2);
  });

  it('finds web addresses without the marks after them', () => {
    const text = 'See https://profile.garden/?plot=a.b, (https://x.test/y) and http:// or ftp://z.test';
    expect(
      splitLinks(text)
        .filter(p => p.link)
        .map(p => p.text),
    ).toEqual(['https://profile.garden/?plot=a.b', 'https://x.test/y']);
    expect(
      splitLinks(text)
        .map(p => p.text)
        .join(''),
    ).toBe(text);
    expect(splitLinks('')).toEqual([]);
  });

  it('counts the place of a link in bytes', () => {
    const text = '\u{1F33B} \u00fc https://x.test/\u00e4!';
    const [facet] = linkFacets(text);
    const bytes = new TextEncoder().encode(text);
    expect(new TextDecoder().decode(bytes.slice(facet?.index.byteStart, facet?.index.byteEnd))).toBe(
      'https://x.test/\u00e4',
    );
    expect(facet?.features).toEqual([{ $type: 'app.bsky.richtext.facet#link', uri: 'https://x.test/\u00e4' }]);
  });

  it('becomes the address of the compose page and of the post', () => {
    expect(new URL(composeUrl('a & b #c')).searchParams.get('text')).toBe('a & b #c');
    expect(postUrl(URI)).toBe(`https://bsky.app/profile/${DID}/post/3labc`);
  });
});

describe('postPicture', () => {
  function server(failing?: string) {
    const calls: { path: string; type: string | null; body: unknown }[] = [];
    const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname.replace('/xrpc/', '');
      const type = request.headers.get('content-type');
      calls.push({
        path,
        type,
        body: type === 'application/json' ? await request.json() : (await request.blob()).size,
      });
      if (path === failing) {
        return Response.json({ error: 'ScopeMissingError', message: 'not allowed' }, { status: 403 });
      }
      return path.endsWith('uploadBlob')
        ? Response.json({ blob: { $type: 'blob', ref: { $link: PICTURE_CID }, mimeType: 'image/jpeg', size: 4 } })
        : Response.json({ uri: URI, cid: CID });
    };
    return { calls, client: new Client({ handler: simpleFetchHandler({ service: 'https://pds.test', fetch }) }) };
  }
  const image = new Blob(['jpeg'], { type: 'image/jpeg' });
  const post = { text: 'From https://profile.garden', image, alt: 'A garden', width: 16, height: 9 };

  it('uploads the picture and then writes the post with it', async () => {
    const { client, calls } = server();
    expect(await postPicture(client, DID, post)).toBe(URI);
    expect(calls.map(c => c.path)).toEqual(['com.atproto.repo.uploadBlob', 'com.atproto.repo.createRecord']);
    expect(calls[0]).toMatchObject({ type: 'image/jpeg', body: 4 });
    expect(calls[1]?.body).toMatchObject({
      repo: DID,
      collection: 'app.bsky.feed.post',
      record: {
        $type: 'app.bsky.feed.post',
        text: post.text,
        facets: [{ index: { byteStart: 5, byteEnd: 27 } }],
        embed: {
          $type: 'app.bsky.embed.images',
          images: [
            { alt: 'A garden', aspectRatio: { width: 16, height: 9 }, image: { ref: { $link: PICTURE_CID }, size: 4 } },
          ],
        },
      },
    });
  });

  it('writes no post when the picture was not taken', async () => {
    const { client, calls } = server('com.atproto.repo.uploadBlob');
    await expect(postPicture(client, DID, post)).rejects.toThrow('not allowed');
    expect(calls).toHaveLength(1);
  });

  it('sends nothing that Bluesky would refuse', async () => {
    const { client, calls } = server();
    await expect(postPicture(client, DID, { ...post, text: 'x'.repeat(301) })).rejects.toThrow('too long');
    const big = new Blob([new Uint8Array(MAX_IMAGE_BYTES + 1)]);
    await expect(postPicture(client, DID, { ...post, image: big })).rejects.toThrow('too big');
    expect(calls).toHaveLength(0);
  });
});
