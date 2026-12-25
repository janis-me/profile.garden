/**
 * Characters of rpg.actor (`actor.rpg.sprite` records): a sprite sheet that an account keeps in its own repo, with one
 * row per direction the character faces and one column per step of its walk. Only read here; players make and change
 * them on rpg.actor.
 */
import type {} from '@atcute/atproto';
import { safeParse } from '@atcute/lexicons';
import { isBlob } from '@atcute/lexicons/interfaces';
import { isDid } from '@atcute/lexicons/syntax';
import { ActorRpgSprite, RPG_SPRITE_COLLECTION } from '@profile-garden/lexicons';
import { clientFor, type FetchOptions, listOwners, type PdsLocator } from './plots.ts';

export interface SpriteSheet {
  image: Blob;
  columns: number;
  rows: number;
  /** Milliseconds per step of the walk. */
  speed: number;
}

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
  const blob = await client.get('com.atproto.sync.getBlob', {
    params: { did, cid: spriteSheet.ref.$link },
    as: 'blob',
  });
  if (!blob.ok) {
    throw new Error(`getBlob failed: ${blob.data.error}`);
  }
  return { image: blob.data, columns, rows, speed: animationSpeed };
}
