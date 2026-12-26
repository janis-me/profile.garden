// Bluesky posts with one picture, written by the signed-in player. Needs a client whose session may create posts and
// upload images.
import type {} from '@atcute/atproto';
import type { AppBskyFeedPost, AppBskyRichtextFacet } from '@atcute/bluesky';
import { type Client, ok } from '@atcute/client';
import { isDid, isGenericUri } from '@atcute/lexicons/syntax';

const COLLECTION = 'app.bsky.feed.post';
/** Limits of the lexicons `app.bsky.feed.post` and `app.bsky.embed.images`. */
export const MAX_POST_GRAPHEMES = 300;
export const MAX_IMAGE_BYTES = 2_000_000;

/** What a reader sees as characters, the way Bluesky counts them. */
export function graphemes(text: string): number {
  let n = 0;
  for (const _ of new Intl.Segmenter().segment(text)) {
    n++;
  }
  return n;
}

export interface TextPart {
  /** Where it starts in the text (UTF-16). */
  start: number;
  text: string;
  link: boolean;
}

/** A web address up to the next space. */
const LINK = /https?:\/\/\S+/g;
/** Marks that end a sentence and not the address before them. */
const TRAILING = /[.,;:!?'")\]}>]+$/;

/** The text cut into addresses and what is between them, in order. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let at = 0;
  const cut = (end: number, link: boolean) => {
    if (end > at) {
      parts.push({ start: at, text: text.slice(at, end), link });
      at = end;
    }
  };
  for (const { 0: found, index } of text.matchAll(LINK)) {
    const address = found.replace(TRAILING, '');
    if (URL.canParse(address)) {
      cut(index, false);
      cut(index + address.length, true);
    }
  }
  cut(text.length, false);
  return parts;
}

/** Makes the addresses in a text into links. The places are counted in bytes of UTF-8. */
export function linkFacets(text: string): AppBskyRichtextFacet.Main[] {
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  return splitLinks(text).flatMap(({ start, text: uri, link }) => {
    if (!(link && isGenericUri(uri))) {
      return [];
    }
    const byteStart = bytes(text.slice(0, start));
    return [
      {
        index: { byteStart, byteEnd: byteStart + bytes(uri) },
        features: [{ $type: 'app.bsky.richtext.facet#link', uri }],
      },
    ];
  });
}

export interface PicturePost {
  text: string;
  image: Blob;
  /** What the picture shows, for people who cannot see it. */
  alt: string;
  width: number;
  height: number;
}

/** Posts a picture as `did`, for everybody to see, and returns the address of the post (`at://`). */
export async function postPicture(client: Client, did: string, post: PicturePost): Promise<string> {
  if (!isDid(did)) {
    throw new Error(`not a DID: ${did}`);
  }
  const { text, image, alt, width, height } = post;
  if (graphemes(text) > MAX_POST_GRAPHEMES) {
    throw new Error('the text is too long');
  }
  if (image.size > MAX_IMAGE_BYTES) {
    throw new Error('the picture is too big');
  }
  const { blob } = await ok(client.post('com.atproto.repo.uploadBlob', { input: image }));
  const facets = linkFacets(text);
  const record: AppBskyFeedPost.Main = {
    $type: COLLECTION,
    text,
    ...(facets.length > 0 ? { facets } : {}),
    embed: { $type: 'app.bsky.embed.images', images: [{ alt, image: blob, aspectRatio: { width, height } }] },
    createdAt: new Date().toISOString(),
  };
  const { uri } = await ok(
    client.post('com.atproto.repo.createRecord', { input: { repo: did, collection: COLLECTION, record } }),
  );
  return uri;
}

/** The page of a post on bsky.app. */
export function postUrl(uri: string): string {
  const [did = '', , rkey = ''] = uri.replace('at://', '').split('/');
  return `https://bsky.app/profile/${did}/post/${rkey}`;
}

/** Opens Bluesky with a text to post; it cannot take a picture along. */
export const composeUrl = (text: string): string => `https://bsky.app/intent/compose?text=${encodeURIComponent(text)}`;
