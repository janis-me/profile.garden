// Every third-party asset the game ships: where it came from, under which licence, and which files we made from it.
// CREDITS.md is generated from this list (`pnpm --filter @profile-garden/assets credits`); tests check that the files
// exist and that every licence is one we accept.

/** Licences we ship: public domain and attribution only. No share-alike, no non-commercial, no store EULAs. */
export const ACCEPTED_LICENSES = ['CC0-1.0', 'CC-BY-4.0'] as const;

export interface AssetSource {
  /** Our id, also the stem of the packed files. */
  id: string;
  kind: 'ground-texture' | 'sound';
  /** The pack or site, and the asset's id there. */
  source: string;
  sourceId: string;
  url: string;
  author: string;
  license: (typeof ACCEPTED_LICENSES)[number];
  /** Packed files in this package, relative to its root. */
  files: string[];
  /** What we changed. */
  changes: string;
}

const ambientCg = (id: string, sourceId: string): AssetSource => ({
  id,
  kind: 'ground-texture',
  source: 'ambientCG',
  sourceId,
  url: `https://ambientcg.com/view?id=${sourceId}`,
  author: 'Lennart Demes (ambientCG)',
  license: 'CC0-1.0',
  files: [`ground/${id}.color.jpg`, `ground/${id}.data.jpg`],
  changes:
    '1K maps scaled to 512 px; ambient occlusion multiplied into colour; normal (OpenGL) and displacement packed into one image',
});

/** Packs of recordings: `archive` is the download that scripts/pack-sounds.ts reads. */
export const SOUND_PACKS = {
  steps: {
    source: 'Different steps on wood, stone, leaves, gravel and mud',
    url: 'https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud',
    author: 'TinyWorlds',
    archive: 'https://opengameart.org/sites/default/files/%5Bkdd%5DDifferentSteps_0.zip',
  },
  rpg: {
    source: '50 RPG sound effects',
    url: 'https://opengameart.org/content/50-rpg-sound-effects',
    author: 'Kenney',
    archive: 'https://opengameart.org/sites/default/files/RPGsounds_Kenney.zip',
  },
  interface: {
    source: 'Interface Sounds',
    url: 'https://opengameart.org/content/interface-sounds',
    author: 'Kenney',
    archive: 'https://opengameart.org/sites/default/files/kenney_interfaceSounds.zip',
  },
} as const;

/** One sound of the game, from one or more recordings of a pack; it takes another one each time. */
const recorded = (id: string, pack: keyof typeof SOUND_PACKS, ...recordings: string[]): AssetSource => ({
  id,
  kind: 'sound',
  source: SOUND_PACKS[pack].source,
  sourceId: recordings.join(', '),
  url: SOUND_PACKS[pack].url,
  author: SOUND_PACKS[pack].author,
  license: 'CC0-1.0',
  files: recordings.map((_, i) => `sounds/${id}-${i + 1}.mp3`),
  changes: 'Silence at both ends cut, mixed to one channel, brought to the same loudness, encoded as MP3',
});

export const ASSETS: readonly AssetSource[] = [
  ambientCg('grass', 'Grass004'),
  ambientCg('dirt', 'Ground037'),
  ambientCg('rock', 'Rock051'),
  ambientCg('cobble', 'PavingStones138'),
  ambientCg('soil', 'Ground048'),
  ambientCg('sand', 'Ground080'),
  ambientCg('gravel', 'Gravel023'),
  recorded('step-grass', 'steps', 'leaves01', 'leaves02'),
  recorded('step-gravel', 'steps', 'gravel'),
  recorded('step-wood', 'steps', 'wood01', 'wood02', 'wood03'),
  recorded('step-dirt', 'rpg', 'footstep04', 'footstep05', 'footstep09'),
  recorded('step-stone', 'rpg', 'footstep00', 'footstep07', 'footstep08'),
  recorded('place', 'rpg', 'bookPlace1', 'bookPlace2'),
  recorded('remove', 'rpg', 'cloth2'),
  recorded('open', 'rpg', 'bookFlip3'),
  recorded('close', 'rpg', 'bookClose'),
  recorded('click', 'interface', 'drop_002'),
  recorded('done', 'interface', 'confirmation_001'),
];
