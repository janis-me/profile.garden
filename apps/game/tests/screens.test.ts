import { createPublicClient, type FeedPage, parsePlot } from '@profile-garden/core';
import { K } from '@profile-garden/worldgen';
import { describe, expect, it, vi } from 'vitest';
import { toCustomPlot } from '../src/plot/custom.ts';
import { addDecoration, setSource } from '../src/plot/draft.ts';
import { OptOuts } from '../src/profiles/OptOuts.ts';
import { itemText, wrap } from '../src/screens/drawScreen.ts';
import { filledPage, isFeed, Media, SCREEN_APPS, screenApp } from '../src/screens/Media.ts';
import { screensOf } from '../src/screens/plotScreens.ts';

const record = (...items: object[]) => {
  const parsed = parsePlot({ $type: 'garden.profile.plot', items });
  if (!parsed) {
    throw new Error('fixture must be valid');
  }
  return parsed;
};
const screen = (fields: object = {}) => ({ $type: 'garden.profile.item.screen', ...fields });

describe('screens in plot records', () => {
  it('stand on the grid and name their source, whatever it is', () => {
    const plot = record(
      { item: screen({ source: 'tangled' }), x: 510, y: 510, rotation: 90 },
      { item: screen(), x: 200, y: 200 },
      { item: screen({ source: 'an-app-of-2030' }), x: 800, y: 800 },
    );
    expect(screensOf(plot)).toEqual([
      { index: 0, x: 525, y: 525, rotation: 90, source: 'tangled' },
      { index: 1, x: 225, y: 225, rotation: 0, source: null },
      { index: 2, x: 825, y: 825, rotation: 0, source: 'an-app-of-2030' },
    ]);
    expect(toCustomPlot(plot).props[0]).toBe(K.SCREEN);
  });

  it('are not made by a decoration of the same name', () => {
    const plot = record({ item: { $type: 'garden.profile.item.decoration', kind: 'screen' } });
    expect(screensOf(plot)).toEqual([]);
    expect(toCustomPlot(plot).props).toEqual([]);
  });

  it('are placed with a source, and keep unknown fields when it changes', () => {
    const placed = addDecoration(record(), 'screen', 500, 500);
    expect(placed.items?.[0]?.item).toEqual(screen({ source: 'bluesky' }));
    const plot = record({ item: screen({ source: 'bluesky', volume: 3 }), x: 1, y: 2 });
    expect(setSource(plot, 0, 'tangled').items?.[0]).toEqual({
      item: screen({ source: 'tangled', volume: 3 }),
      x: 1,
      y: 2,
    });
  });
});

describe('the apps of screens', () => {
  it('are the ones with something to show', () => {
    expect(SCREEN_APPS.map(a => [a.id, isFeed(a)])).toEqual([
      ['bluesky', true],
      ['streamplace', false],
      ['tangled', true],
    ]);
    expect(screenApp('an-app-of-2030')).toBeNull();
    expect(screenApp(null)).toBeNull();
  });
});

describe('the text on a screen', () => {
  const fits = (line: string) => line.length <= 10;

  it('breaks between words, and inside a word only when it has to', () => {
    expect(wrap('a few words here', 5, fits)).toEqual(['a few', 'words here']);
    expect(wrap('abcdefghijklmno', 5, fits)).toEqual(['abcdefghij', 'klmno']);
    expect(wrap('', 5, fits)).toEqual([]);
  });

  it('says when something is cut off', () => {
    expect(wrap('one two three four five six', 2, fits)).toEqual(['one two', 'three f...']);
    expect(wrap('one two', 2, fits)).toEqual(['one two']);
  });

  it('is never that of a post for adults', () => {
    const item = { id: '', url: '', title: 'repo', text: 'about it', at: null, pictures: [], counts: [] };
    expect(itemText({ ...item, adult: false })).toBe('repo: about it');
    expect(itemText({ ...item, adult: true })).toBeNull();
  });
});

describe('filledPage', () => {
  it('reads on until there is something, but not forever', async () => {
    const more = vi.fn((): Promise<FeedPage> => Promise.resolve({ items: [], more }));
    expect((await filledPage(more)).items).toEqual([]);
    expect(more).toHaveBeenCalledTimes(4);
  });
});

describe('the public broadcasts', () => {
  const did = (name: string) => `did:plc:${name.padEnd(24, 'a')}`;
  const names = ['fine', 'mild', 'nude', 'gore', 'adult', 'hidden', 'gone', 'silent', 'out'];
  const warnings: Record<string, string[]> = { mild: ['language'], nude: ['nudity'], gore: ['somethingNew'] };
  const labels: Record<string, string[]> = { adult: ['porn'], hidden: ['!no-unauthenticated'] };

  const answer = (url: URL): Response => {
    if (url.pathname.endsWith('getLiveUsers')) {
      const streams = names.map((n, i) => ({
        author: { did: did(n), handle: `${n}.test` },
        record: { title: n },
        viewerCount: { count: i },
      }));
      return Response.json({ streams });
    }
    if (url.pathname.endsWith('getProfiles')) {
      const profiles = names
        .filter(n => n !== 'gone')
        .map(n => ({ did: did(n), handle: `${n}.test`, labels: (labels[n] ?? []).map(val => ({ val })) }));
      return Response.json({ profiles });
    }
    const name = names.find(n => did(n) === url.searchParams.get('repo')) ?? '';
    if (name === 'silent') {
      return Response.json({ error: 'InternalServerError' }, { status: 500 });
    }
    const value = {
      contentWarnings: { warnings: (warnings[name] ?? []).map(w => `place.stream.metadata.contentWarnings#${w}`) },
    };
    return Response.json({ uri: `at://${did(name)}/place.stream.metadata.configuration/self`, cid: 'c', value });
  };

  it('leave out everything that is not for everybody, and ask once a minute', async () => {
    const fetch = vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(answer(new URL(input instanceof Request ? input.url : String(input)))),
    );
    const locate = () => Promise.resolve('https://pds.test/');
    const optOuts = OptOuts.none(locate);
    optOuts.set(did('out'), true);
    const media = new Media({ client: createPublicClient({ fetch }), locate, optOuts, fetch });
    const found = await media.publicBroadcasts();
    expect(found.map(b => [b.name, b.details.warnings.map(w => w.label)])).toEqual([
      ['mild.test', ['strong language']],
      ['fine.test', []],
    ]);
    const asked = fetch.mock.calls.length;
    await media.publicBroadcasts();
    expect(fetch).toHaveBeenCalledTimes(asked);
  });
});
