// Who visits the green at the start: characters that the makers of rpg.actor made for everybody to meet, never the
// character of a person. Everybody sees the same visitors on the same day; other players take their place once the game
// has multiplayer.
import { hash32 } from '@profile-garden/core';

/**
 * Anybody can get a handle under rpg.actor, so the handle does not tell a made-up character from a player's. What does
 * (checked on 2026-12-26):
 * - The project's account (@rpg.actor, did:plc:kwgllf365cwmxbnxitx4pjdj) has a record about the character in
 *   `actor.rpg.master` with the system `general`. The site writes it for whoever creates a character. The time is that
 *   of the character's own account, so it was not a player who came later.
 * - Nobody plays it: the account has no posts, likes or records of other apps. Clun and Fashionista have some, but they
 *   are hosts of games on rpg.actor, whose code names their accounts.
 * - It was made with the project's generator (`actor.rpg.generator`), whose art is under CC BY 4.0 (app/credits.ts).
 */
const PREMADE: Readonly<Record<string, string>> = {
  bossman: 'did:plc:mm6tfqswhtvioagjrkvz7ikv',
  cheery: 'did:plc:djcswj3kmopa4ksddsmrrizo',
  clun: 'did:plc:vgld2e4x2rfk3kzwfcwhxok4',
  fashionista: 'did:plc:yz2nugnbfcy6wh26mysn2gs7',
  gamer: 'did:plc:sg7gacph327cnqlvhljzpnhh',
  ghost: 'did:plc:4mg6tjcdoiuaxtcg6xi6wnyq',
  goody: 'did:plc:yg6emyawwgrqnz25psek2fjt',
  jammer: 'did:plc:vb6l4ga4v5um42gur64ce745',
  missus: 'did:plc:uj365dv2yvfnfb4xo75pzamo',
  ogre: 'did:plc:iqkabp4ufh7snb7qzhwslf5o',
  santa: 'did:plc:kmxnzpnxqpx7gz3wmpkzcwbf',
  vamp: 'did:plc:ncr2f5cqg33xgncsaaqa6cwv',
  witch: 'did:plc:bdessfjio626psxesacsaw2h',
  wolfman: 'did:plc:u6iffqkdgwt3li6l7isrwonh',
};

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

/** The accounts of all possible visitors, in the order of the day: the first ones come, the others stand in for them. */
export const guestsOf = (day: number): string[] =>
  Object.values(PREMADE)
    .map(did => ({ did, order: hashText(did, day) }))
    .sort((a, b) => a.order - b.order || (a.did < b.did ? -1 : 1))
    .map(g => g.did);
