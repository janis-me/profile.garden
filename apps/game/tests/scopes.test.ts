import { describe, expect, it } from 'vitest';
import { clientMetadata, POST_SCOPE, SCOPE } from '../src/plot/scopes.ts';

describe('clientMetadata', () => {
  const metadata = clientMetadata('https://garden.test');

  it('names the file it is served as, and the page the browser comes back to', () => {
    expect(metadata.client_id).toBe('https://garden.test/oauth-client-metadata.json');
    expect(metadata.redirect_uris).toEqual(['https://garden.test/']);
  });

  it('lists every permission the game may ask for', () => {
    expect(metadata.scope.split(' ')).toEqual(expect.arrayContaining(`${SCOPE} ${POST_SCOPE}`.split(' ')));
  });
});
