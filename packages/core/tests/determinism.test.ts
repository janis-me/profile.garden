import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// world.ts and hash.ts feed worldgen, so they follow its determinism rule (AGENTS.md): only `+ - * /`, sqrt, the
// floor family, fround and imul. Engines approximate the others differently.
const FORBIDDEN =
  /Math\.(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|asinh|acosh|atanh|exp|expm1|log|log1p|log2|log10|cbrt|hypot|pow|random)\b|\*\*|Date\.now|performance\.now/;

const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('determinism', () => {
  for (const file of ['world.ts', 'hash.ts']) {
    it(`${file} uses only the deterministic math subset`, () => {
      const src = stripComments(readFileSync(join(import.meta.dirname, '..', 'src', file), 'utf8'));
      expect(src.split('\n').filter(line => FORBIDDEN.test(line))).toEqual([]);
    });
  }
});
