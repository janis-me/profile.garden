import { describe, expect, it } from 'vitest';
import { ProfileApps } from '../src/plot/profileApps.ts';

const locate = () => Promise.resolve('https://pds.test');
const ids = (apps: readonly { id: string }[] | null) => apps?.map(a => a.id);

describe('profile apps', () => {
  it('asks once per account and has the answer at hand afterwards', async () => {
    let reads = 0;
    const apps = new ProfileApps(locate, () => {
      reads++;
      return Promise.resolve(['app.bsky.feed.post', 'sh.tangled.repo']);
    });
    expect(apps.get('did:plc:a')).toBeNull();
    const [first, second] = await Promise.all([apps.load('did:plc:a'), apps.load('did:plc:a')]);
    expect(ids(first)).toEqual(['bluesky', 'tangled']);
    expect(second).toBe(first);
    expect(apps.get('did:plc:a')).toBe(first);
    expect(reads).toBe(1);
  });

  it('shows Bluesky when the repo cannot be read, and asks again the next time', async () => {
    const answers = [Promise.reject(new Error('offline')), Promise.resolve(null), Promise.resolve(['sh.tangled.repo'])];
    const apps = new ProfileApps(locate, () => answers.shift() ?? Promise.resolve(null));
    expect(ids(await apps.load('did:plc:a'))).toEqual(['bluesky']);
    expect(apps.get('did:plc:a')).toBeNull();
    expect(ids(await apps.load('did:plc:a'))).toEqual(['bluesky']);
    expect(ids(await apps.load('did:plc:a'))).toEqual(['bluesky', 'tangled']);
  });
});
