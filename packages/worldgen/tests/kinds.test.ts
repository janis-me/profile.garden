import { describe, expect, it } from 'vitest';
import { FEATURE_KINDS, K } from '../src/kinds.ts';

describe('feature kinds', () => {
  it('index every kind under its own name', () => {
    expect(Object.entries(K).map(([key, i]) => [key.toLowerCase(), FEATURE_KINDS[i]?.name])).toEqual(
      FEATURE_KINDS.map(k => [k.name, k.name]),
    );
  });
});
