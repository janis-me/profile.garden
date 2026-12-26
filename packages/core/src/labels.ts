/** Moderation labels of accounts and posts, as the game reads them. */
import { NO_UNAUTHENTICATED } from './atproto.ts';

interface Label {
  val: string;
  /** Takes an earlier label back. */
  neg?: boolean | undefined;
}

/** Labels that take a thing off every public place. */
const HIDDEN = new Set(['!hide', '!warn', '!takedown', '!suspend', NO_UNAUTHENTICATED]);
/** Labels for adult and shocking pictures (https://docs.bsky.app/docs/advanced-guides/moderation), old names too. */
const ADULT = new Set(['porn', 'sexual', 'sexual-figurative', 'nudity', 'graphic-media', 'gore', 'nsfl']);

const has = (labels: readonly Label[] | undefined, wanted: ReadonlySet<string>): boolean =>
  (labels ?? []).some(l => !l.neg && wanted.has(l.val));

export const isHidden = (labels: readonly Label[] | undefined): boolean => has(labels, HIDDEN);
export const isAdult = (labels: readonly Label[] | undefined): boolean => has(labels, ADULT);
