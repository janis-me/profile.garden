// Lexicon schemas of profile.garden and the third-party lexicons it reads. The JSON in lexicons/ is the source of
// truth; src/generated is written by `pnpm lex:generate` and never edited by hand.
export * from './generated/index.ts';

/** Collection and record key of the plot record in a player's repo. */
export const PLOT_COLLECTION = 'garden.profile.plot';
export const PLOT_RKEY = 'self';
/** Collection and record key of the record that takes an account out of the game. */
export const OPT_OUT_COLLECTION = 'garden.profile.optOut';
export const OPT_OUT_RKEY = 'self';
export const RPG_SPRITE_COLLECTION = 'actor.rpg.sprite';
/** Collections of the likes of gardens (keyed by the DID of the liked account) and the markers on the map. */
export const LIKE_COLLECTION = 'garden.profile.like';
export const MARKER_COLLECTION = 'garden.profile.marker';
