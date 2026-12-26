/**
 * Characters of rpg.actor (`actor.rpg.sprite` records): a sprite sheet that an account keeps in its own repo, with one
 * row per direction the character faces and one column per step of its walk. Only read here; players make and change
 * them on rpg.actor.
 */
import type {} from '@atcute/atproto';
import type { Client } from '@atcute/client';
import { safeParse } from '@atcute/lexicons';
import { isBlob } from '@atcute/lexicons/interfaces';
import { type Did, isDid } from '@atcute/lexicons/syntax';
import { ActorRpgSprite, RPG_SPRITE_COLLECTION } from '@profile-garden/lexicons';
import { z } from 'zod';
import { clientFor, type FetchOptions, listOwners, type PdsLocator } from './repos.ts';

/** A thing the character holds or wears on its back: a sheet of the same layout with only this thing on it. */
export interface CarriedSheet {
  place: 'hand' | 'back';
  image: Blob;
}

export interface SpriteSheet {
  image: Blob;
  columns: number;
  rows: number;
  /** Milliseconds per step of the walk. */
  speed: number;
  /** Known only for characters made with the generator of rpg.actor; these things are drawn into `image` too. */
  carried: CarriedSheet[];
}

/** The layers a generated character was made from. */
const GENERATOR_COLLECTION = 'actor.rpg.generator';
/** The slots of the generator that hold carried things. */
const PLACES = new Map<string, CarriedSheet['place']>([
  ['righthand', 'hand'],
  ['lefthand', 'hand'],
  ['hind', 'back'],
]);
/**
 * Only the fields read here, not the published lexicon: more than a third of the records break its length limit for
 * colours.
 */
const generatorSchema = z.object({
  layers: z.array(z.object({ id: z.string(), blob: z.unknown(), disabled: z.boolean().optional() })),
});

/** What records leave out is the common sheet: 3 steps for each of 4 directions. */
const COLUMNS = 3;
const ROWS = 4;
const SPEED_MS = 200;
/** Sheets larger than this are not a small character; the lexicon allows 10 MB. */
const MAX_BYTES = 2_000_000;

export const listSpriteOwners = (options: FetchOptions & { relay?: string } = {}): Promise<Set<string>> =>
  listOwners(RPG_SPRITE_COLLECTION, options);

/** The character of `did`. Null if the account has none that the game can show. */
export async function fetchSprite(
  did: string,
  locate: PdsLocator,
  options: FetchOptions = {},
): Promise<SpriteSheet | null> {
  const pds = await locate(did);
  if (!(pds && isDid(did))) {
    return null;
  }
  const client = clientFor(pds, options);
  const res = await client.get('com.atproto.repo.getRecord', {
    params: { repo: did, collection: RPG_SPRITE_COLLECTION, rkey: 'self' },
  });
  if (!res.ok) {
    if (res.data.error === 'RecordNotFound') {
      return null;
    }
    throw new Error(`getRecord failed: ${res.data.error}`);
  }
  const parsed = safeParse(ActorRpgSprite.mainSchema, res.data.value);
  if (!parsed.ok) {
    return null;
  }
  const { spriteSheet, columns = COLUMNS, rows = ROWS, animationSpeed = SPEED_MS } = parsed.value;
  // a character needs a row for every direction
  if (!isBlob(spriteSheet) || spriteSheet.size > MAX_BYTES || rows < ROWS) {
    return null;
  }
  const [image, carried] = await Promise.all([
    fetchBlob(client, did, spriteSheet.ref.$link),
    // the sheet alone is a whole character, so it is shown without them if they cannot be read
    fetchCarried(client, did).catch(() => []),
  ]);
  return { image, columns, rows, speed: animationSpeed, carried };
}

async function fetchBlob(client: Client, did: Did, cid: string): Promise<Blob> {
  const blob = await client.get('com.atproto.sync.getBlob', { params: { did, cid }, as: 'blob' });
  if (!blob.ok) {
    throw new Error(`getBlob failed: ${blob.data.error}`);
  }
  return blob.data;
}

async function fetchCarried(client: Client, did: Did): Promise<CarriedSheet[]> {
  const res = await client.get('com.atproto.repo.getRecord', {
    params: { repo: did, collection: GENERATOR_COLLECTION, rkey: 'self' },
  });
  const parsed = res.ok ? generatorSchema.safeParse(res.data.value) : null;
  const wanted = (parsed?.data?.layers ?? []).flatMap(({ id, blob, disabled }) => {
    const place = PLACES.get(id);
    return place && !disabled && isBlob(blob) && blob.size <= MAX_BYTES ? [{ place, cid: blob.ref.$link }] : [];
  });
  return Promise.all(wanted.map(async ({ place, cid }) => ({ place, image: await fetchBlob(client, did, cid) })));
}
