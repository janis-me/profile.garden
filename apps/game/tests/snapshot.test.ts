import { describe, expect, it } from 'vitest';
import { loadSnapshot } from '../src/snapshot/snapshot.ts';

/** A fetch that serves a manifest with the given format and empty labels and macro. */
const serve =
  (formatVersion: number): typeof fetch =>
  async input => {
    const url = String(input);
    if (url.endsWith('manifest.json')) {
      return Response.json({ formatVersion });
    }
    return url.endsWith('labels.json') ? Response.json({ groups: [] }) : new Response(new ArrayBuffer(0));
  };

describe('loadSnapshot', () => {
  it('names the format when a snapshot was baked for another one', async () => {
    await expect(loadSnapshot('https://example.test/snap/', serve(2))).rejects.toThrow(
      'has format 2, this game reads format',
    );
  });
});
