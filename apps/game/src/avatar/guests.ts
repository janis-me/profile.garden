// Who visits the green at the start. Everybody sees the same visitors on the same day; other players take their place
// once the game has multiplayer.
import { hash32 } from '@profile-garden/core';

const DAY_MS = 86_400_000;

/** The day of a moment, as a number. */
export const dayOf = (now: number): number => Math.floor(now / DAY_MS);

function hashText(text: string, seed: number): number {
  let h = seed;
  for (let i = 0; i < text.length; i++) {
    h = hash32(h, text.charCodeAt(i), i, 0);
  }
  return h >>> 0;
}

/** `count` of the accounts, picked by the day alone. */
export function guestsOf(accounts: Iterable<string>, day: number, count: number): string[] {
  return [...accounts]
    .map(did => ({ did, order: hashText(did, day) }))
    .sort((a, b) => a.order - b.order || (a.did < b.did ? -1 : 1))
    .slice(0, count)
    .map(g => g.did);
}
