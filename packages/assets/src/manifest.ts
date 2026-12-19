// Every third-party asset the game ships: where it came from, under which licence, and which files we made from it.
// CREDITS.md is generated from this list (`pnpm --filter @profile-garden/assets credits`); tests check that the files
// exist and that every licence is one we accept.

/** Licences we ship: public domain and attribution only. No share-alike, no non-commercial, no store EULAs. */
export const ACCEPTED_LICENSES = ['CC0-1.0', 'CC-BY-4.0'] as const;

export interface AssetSource {
  /** Our id, also the stem of the packed files. */
  id: string;
  kind: 'ground-texture' | 'model' | 'texture';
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

export const ASSETS: readonly AssetSource[] = [
  ambientCg('grass', 'Grass004'),
  ambientCg('dirt', 'Ground037'),
  ambientCg('rock', 'Rock051'),
  ambientCg('cobble', 'PavingStones138'),
  ambientCg('soil', 'Ground048'),
  ambientCg('sand', 'Ground080'),
  ambientCg('gravel', 'Gravel023'),
];
