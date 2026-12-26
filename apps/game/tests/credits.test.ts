import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ART, CODE, SERVICES } from '../src/app/credits.ts';

/** The packages by others that end up in the game, directly or through our own packages. */
function shipped(): Set<string> {
  const out = new Set<string>();
  const visit = (dir: string) => {
    const pkg = JSON.parse(readFileSync(new URL(`${dir}/package.json`, import.meta.url), 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    for (const name of Object.keys(pkg.dependencies ?? {})) {
      if (name.startsWith('@profile-garden/')) {
        visit(`../../../packages/${name.slice('@profile-garden/'.length)}`);
      } else if (!name.startsWith('@fontsource/')) {
        out.add(name);
      }
    }
  };
  visit('..');
  return out;
}

describe('credits', () => {
  it('name every package the game ships', () => {
    expect(new Set(CODE.flatMap(c => c.packages))).toEqual(shipped());
  });

  it('link to a page and give a licence for all art and code', () => {
    for (const c of [...ART, ...CODE]) {
      expect(c.license).not.toBe('');
    }
    for (const c of [...ART, ...CODE, ...SERVICES]) {
      expect(c.url).toMatch(/^https:/);
    }
  });
});
