import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GROUND_TEXTURES, SOUNDS } from '../src/art.ts';
import { ACCEPTED_LICENSES, ASSETS } from '../src/manifest.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

describe('art manifest', () => {
  it('lists only files that exist', () => {
    for (const a of ASSETS) {
      for (const f of a.files) {
        expect(existsSync(`${root}${f}`), `${a.id}: ${f}`).toBe(true);
      }
    }
  });

  it('uses only accepted licences and unique ids', () => {
    expect(ASSETS.every(a => (ACCEPTED_LICENSES as readonly string[]).includes(a.license))).toBe(true);
    expect(new Set(ASSETS.map(a => a.id)).size).toBe(ASSETS.length);
  });

  it('credits every ground texture the game loads', () => {
    const ground = ASSETS.filter(a => a.kind === 'ground-texture').map(a => a.id);
    expect(new Set(Object.keys(GROUND_TEXTURES))).toEqual(new Set(ground));
  });

  it('credits every sound the game loads', () => {
    const files = ASSETS.filter(a => a.kind === 'sound').flatMap(a => a.files);
    const loaded = Object.values(SOUNDS)
      .flat()
      .map(url => `sounds/${url.split('/').at(-1)}`);
    expect(new Set(loaded)).toEqual(new Set(files));
  });
});
