import { manifestSchema } from '@profile-garden/core';
import { describe, expect, it } from 'vitest';
import { errorText } from '../src/errorText.ts';

describe('errorText', () => {
  it('keeps messages written for people', () => {
    expect(errorText(new Error('the map is on its way'))).toBe('the map is on its way');
    expect(errorText('plain')).toBe('plain');
  });

  it('puts data that cannot be read in words', () => {
    const wrong = manifestSchema.safeParse({});
    expect(errorText(wrong.error)).toBe(errorText(new SyntaxError('Unexpected token')));
    expect(errorText(wrong.error)).not.toMatch(/[[{]/);
  });
});
