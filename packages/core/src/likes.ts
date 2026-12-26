/**
 * Likes of gardens (`garden.profile.like`) in the repos of the accounts that like them. The key of a record is the DID
 * of the liked account, so liking twice changes nothing and a like is taken back without a lookup. Nothing in it depends
 * on the version of the map.
 */
import type { Client } from '@atcute/client';
import { type Did, safeParse } from '@atcute/lexicons';
import { isDid } from '@atcute/lexicons/syntax';
import { GardenProfileLike, LIKE_COLLECTION } from '@profile-garden/lexicons';
import { z } from 'zod';
import { type FetchOptions, fetchRecords, type PdsLocator } from './repos.ts';
import { deleteRecord, putRecord } from './writes.ts';

export interface Like {
  /** The account whose garden is liked. */
  subject: Did;
  /** The key of the record: the subject, unless another client wrote it. */
  rkey: string;
  createdAt: string;
}

/** The likes of an account, the newest first. */
export async function fetchLikes(did: string, locate: PdsLocator, options: FetchOptions = {}): Promise<Like[]> {
  const likes: Like[] = [];
  for (const { rkey, value } of await fetchRecords(did, LIKE_COLLECTION, locate, options)) {
    const like = safeParse(GardenProfileLike.mainSchema, value);
    if (like.ok) {
      likes.push({ subject: like.value.subject, rkey, createdAt: like.value.createdAt });
    }
  }
  return likes.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** Likes the garden of `subject`; `client` must be authenticated as `did`. */
export async function saveLike(client: Client, did: Did, { subject, rkey, createdAt }: Like): Promise<void> {
  const record = { $type: LIKE_COLLECTION, subject, createdAt };
  await putRecord(client, { did, collection: LIKE_COLLECTION, rkey }, record);
}

/** A new like, or null when the account's DID cannot be the key of a record (none that atproto allows today). */
export const newLike = (subject: string, now: Date): Like | null =>
  isDid(subject) && /^[\w.:~-]{1,512}$/.test(subject) ? { subject, rkey: subject, createdAt: now.toISOString() } : null;

export const removeLike = (client: Client, did: Did, rkey: string): Promise<void> =>
  deleteRecord(client, { did, collection: LIKE_COLLECTION, rkey });

const BACKLINKS = 'https://constellation.microcosm.blue';
const COUNT_TIMEOUT_MS = 4000;
const countSchema = z.object({ total: z.number().int().nonnegative() });

/** How many accounts like the garden of `subject`, from the public backlink index Constellation. */
export async function countLikes(subject: string, options: FetchOptions = {}): Promise<number> {
  const url = new URL('links/count/distinct-dids', BACKLINKS);
  url.search = new URLSearchParams({ target: subject, collection: LIKE_COLLECTION, path: '.subject' }).toString();
  const res = await (options.fetch ?? fetch)(url, { signal: AbortSignal.timeout(COUNT_TIMEOUT_MS) });
  if (!res.ok) {
    throw new Error(`${res.status} ${url.host}`);
  }
  return countSchema.parse(await res.json()).total;
}
