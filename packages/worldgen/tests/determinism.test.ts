import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Determinism rule (AGENTS.md): worldgen uses only `+ - * /`, sqrt, the floor family, fround and imul. Engines
// approximate the other Math functions differently, and time or randomness would make the world differ per run.
const FORBIDDEN =
  /Math\.(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|asinh|acosh|atanh|exp|expm1|log|log1p|log2|log10|cbrt|hypot|pow|random)\b|\*\*|Date\.now|performance\.now/;

const src = join(import.meta.dirname, '..', 'src');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    if (e.isDirectory()) {
      return files(join(dir, e.name));
    }
    return e.name.endsWith('.ts') ? [join(dir, e.name)] : [];
  });
}

/** Removes comments (the vendored file has doc blocks) but keeps line numbers. */
const stripComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/\/\/.*$/gm, '');

const findForbidden = (text: string): string[] =>
  stripComments(text)
    .split('\n')
    .flatMap((line, i) => (FORBIDDEN.test(line) ? [`${i + 1}: ${line.trim()}`] : []));

describe('determinism', () => {
  it('detects forbidden calls and ignores comments', () => {
    expect(findForbidden('const a = Math.sin(x);')).toHaveLength(1);
    expect(findForbidden('const a = x ** 3;')).toHaveLength(1);
    expect(findForbidden('/** doc */ const a = Math.sqrt(x); // Math.pow')).toHaveLength(0);
  });

  for (const file of files(src)) {
    it(`${relative(src, file)} uses only the deterministic math subset`, () => {
      expect(findForbidden(readFileSync(file, 'utf8'))).toEqual([]);
    });
  }
});
