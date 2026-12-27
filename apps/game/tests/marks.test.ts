// The player's likes and markers, against a small server in memory.
import { Client, simpleFetchHandler } from '@atcute/client';
import { cellToWorld, didShard, didShardFile, FORMAT_VERSION, type Manifest } from '@profile-garden/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUi } from '../src/app/ui.ts';
import { type Draft, useFlight } from '../src/map/flight.ts';
import type { Garden } from '../src/map/gardens.ts';
import { mapMenuItems } from '../src/map/mapMenu.ts';
import { choosePlace, draftAt, editMarker } from '../src/map/markerDraft.ts';
import { Marks } from '../src/map/marks.ts';
import { landmarks, placeSigns, signsOf } from '../src/map/signs.ts';
import { type Account, SessionEndedError } from '../src/plot/auth.ts';
import type { EditorState } from '../src/plot/editor.ts';
import { Store } from '../src/plot/store.ts';
import type { Snapshot } from '../src/snapshot/snapshot.ts';

vi.mock('../src/plot/auth.ts', async original => ({
  ...(await original<typeof import('../src/plot/auth.ts')>()),
  ensureSession: (a: { ended?: boolean }) =>
    a.ended ? Promise.reject(new SessionEndedError('Your sign-in has ended.')) : Promise.resolve(),
}));

const ME = 'did:plc:meeeeeeeeeeeeeeeeeeeeeee';
const FRIEND = 'did:plc:friendaaaaaaaaaaaaaaaaaa';
const GONE = 'did:plc:goneaaaaaaaaaaaaaaaaaaaa';
const PDS = 'https://pds.test';
const SHARDS = 4;
const manifest = {
  seed: 5,
  didShards: SHARDS,
  snapshotVersion: 'new',
  chunks: { minX: 0, minZ: 0, width: 1, height: 1, present: 'AA==' },
} as unknown as Manifest;
const snapshot: Snapshot = { url: 'https://map.test/', manifest, labels: { groups: [] }, macro: new ArrayBuffer(0) };
const at = cellToWorld(manifest.seed, 7, -3, { x: 0, z: 0 });
const friend: Garden = { kind: 'plot', did: FRIEND, cx: 7, cz: -3, ...at };

/** The records of ME by collection and key. */
let repo: Map<string, { cid: string; value: Record<string, unknown> }>;
let refuse: boolean;
let writes: string[];

const answer = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const req = new Request(input, init);
  const url = new URL(req.url);
  if (url.host === 'map.test') {
    const plots = didShardFile(didShard(FRIEND, SHARDS)) === url.pathname.split('/').pop() ? [[FRIEND, 7, -3]] : [];
    return Response.json({ v: FORMAT_VERSION, plots });
  }
  if (req.method === 'GET') {
    const collection = url.searchParams.get('collection');
    const records = [...repo]
      .filter(([path]) => path.startsWith(`${collection}/`))
      .map(([path, r]) => ({ uri: `at://${ME}/${path}`, ...r }));
    return Response.json({ records });
  }
  if (refuse) {
    return Response.json({ error: 'InternalServerError', message: 'no' }, { status: 500 });
  }
  const body = (await req.json()) as { collection: string; rkey: string; record: Record<string, unknown> };
  const key = `${body.collection}/${body.rkey}`;
  const known = repo.get(key);
  writes.push(key);
  if (url.pathname.endsWith('deleteRecord')) {
    repo.delete(key);
    return Response.json({});
  }
  const swap = 'swapRecord' in body ? body.swapRecord : undefined;
  if (swap !== undefined && swap !== (known?.cid ?? null)) {
    return Response.json({ error: 'InvalidSwap', message: 'changed' }, { status: 400 });
  }
  const cid = `bafyreihqp2jnd2xz6brlpalurllhskvlestx277yhjtofigvsup7cs${String(writes.length).padStart(4, 'a')}`;
  repo.set(key, { cid, value: body.record });
  return Response.json({ uri: `at://${ME}/${key}`, cid });
};
const server = answer as typeof fetch;

const account = (over: object = {}) =>
  ({
    did: ME,
    client: new Client({ handler: simpleFetchHandler({ service: PDS, fetch: server }) }),
    ...over,
  }) as unknown as Account;

function start(signedIn: Account | null) {
  const store = new Store({ account: signedIn } as EditorState);
  const endSession = vi.fn(() => store.set({ account: null }));
  const marks = new Marks({
    snapshot,
    editor: { store, endSession },
    locate: () => Promise.resolve(PDS),
    optOuts: { hides: () => Promise.resolve(false) },
  });
  return { marks, store, endSession };
}

const ready = (marks: Marks) => vi.waitFor(() => expect(marks.store.get().phase).toBe('ready'));
const draft = (over: Partial<Draft> = {}): Draft => ({
  kind: 'draft',
  rkey: null,
  placed: true,
  garden: friend,
  look: { name: 'Tea', icon: 'star', color: 'red' },
  x: friend.x,
  z: friend.z,
  ...over,
});
const markerRow = (value: object) => ({
  cid: 'bafyreihqp2jnd2xz6brlpalurllhskvlestx277yhjtofigvsup7csa65u',
  value: { $type: 'garden.profile.marker', createdAt: '2026-12-01T00:00:00Z', ...value },
});

beforeEach(() => {
  repo = new Map();
  refuse = false;
  writes = [];
  vi.stubGlobal('fetch', server);
  useFlight.setState({ phase: 'open', selection: null, placing: null });
  useUi.setState({ windows: [], notice: null });
});
afterEach(() => vi.unstubAllGlobals());

describe('likes', () => {
  it('shows a like at once, saves it, finds its garden, and takes it back', async () => {
    const { marks } = start(account());
    await ready(marks);
    marks.toggleLike(FRIEND);
    expect(marks.store.get().likes.has(FRIEND)).toBe(true);
    await vi.waitFor(() => expect(repo.has(`garden.profile.like/${FRIEND}`)).toBe(true));
    await vi.waitFor(() => expect(marks.store.get().likes.get(FRIEND)?.garden).toMatchObject({ cx: 7, cz: -3 }));
    marks.toggleLike(FRIEND);
    expect(marks.store.get().likes.size).toBe(0);
    await vi.waitFor(() => expect(repo.size).toBe(0));
  });

  it('takes a like back when it cannot be saved, and says so', async () => {
    const { marks } = start(account());
    await ready(marks);
    refuse = true;
    marks.toggleLike(FRIEND);
    await vi.waitFor(() => expect(marks.store.get().likes.size).toBe(0));
    expect(useUi.getState().notice?.text).toContain('Could not save');
  });

  it('goes back to what the account holds when several changes fail', async () => {
    repo.set(`garden.profile.like/${FRIEND}`, {
      cid: markerRow({}).cid,
      value: { $type: 'garden.profile.like', subject: FRIEND, createdAt: '2026-12-01T00:00:00Z' },
    });
    const { marks } = start(account());
    await ready(marks);
    refuse = true;
    marks.toggleLike(FRIEND);
    marks.toggleLike(FRIEND);
    await vi.waitFor(() => expect(useUi.getState().notice?.n).toBeGreaterThanOrEqual(2));
    expect(marks.store.get().likes.has(FRIEND)).toBe(true);
  });

  it('asks a visitor to sign in, and never likes the own garden', async () => {
    const visitor = start(null).marks;
    visitor.toggleLike(FRIEND);
    expect(visitor.store.get().likes.size).toBe(0);
    expect(useUi.getState().windows).toContain('account');
    const { marks } = start(account());
    await ready(marks);
    marks.toggleLike(ME);
    expect(marks.store.get().likes.size).toBe(0);
  });

  it('signs out when the session has ended', async () => {
    const { marks, endSession } = start(account({ ended: true }));
    await ready(marks);
    marks.toggleLike(FRIEND);
    await vi.waitFor(() => expect(endSession).toHaveBeenCalled());
    expect(marks.store.get()).toMatchObject({ phase: 'off', markers: [] });
  });
});

describe('markers', () => {
  it('ties a marker in a garden to the garden, and one elsewhere to the map', async () => {
    const { marks } = start(account());
    await ready(marks);
    const inGarden = await marks.saveDraft(draft());
    const outside = await marks.saveDraft(draft({ garden: null, x: 10.4, z: 20 }));
    expect(marks.store.get().markers.map(m => m.rkey)).toEqual([outside, inGarden]);
    await vi.waitFor(() => expect(repo.size).toBe(2));
    expect(repo.get(`garden.profile.marker/${inGarden}`)?.value).toMatchObject({
      name: 'Tea',
      icon: 'star',
      color: 'red',
      place: { $type: 'garden.profile.marker#plot', did: FRIEND },
    });
    expect(repo.get(`garden.profile.marker/${outside}`)?.value).toMatchObject({
      place: { $type: 'garden.profile.marker#point', map: 'new', x: 10, z: 20, anchors: [] },
    });
  });

  it('shows no place for what it cannot find on this map, and keeps the record', async () => {
    repo.set(
      'garden.profile.marker/3mavk2abcd22a',
      markerRow({ place: { $type: 'garden.profile.marker#plot', did: GONE } }),
    );
    repo.set(
      'garden.profile.marker/3mavk2abcd22b',
      markerRow({ place: { $type: 'garden.profile.marker#point', map: 'old', x: 1, z: 2, anchors: [] } }),
    );
    repo.set(
      'garden.profile.marker/3mavk2abcd22c',
      markerRow({ place: { $type: 'garden.profile.marker#point', map: 'new', x: 1, z: 2 } }),
    );
    const { marks } = start(account());
    await vi.waitFor(() =>
      expect(
        marks.store
          .get()
          .markers.map(m => [m.rkey.at(-1), m.spot.state])
          .sort(),
      ).toEqual([
        ['a', 'lost'],
        ['b', 'lost'],
        ['c', 'found'],
      ]),
    );
    expect(signsOf([], marks.store.get(), null)).toHaveLength(1);
    expect(repo.size).toBe(3);
    // a lost one is put somewhere new
    choosePlace(marks, '3mavk2abcd22b');
    expect(useFlight.getState().placing?.rkey).toBe('3mavk2abcd22b');
    await marks.saveDraft(draft({ rkey: '3mavk2abcd22b' }));
    await vi.waitFor(() =>
      expect(repo.get('garden.profile.marker/3mavk2abcd22b')?.value).toMatchObject({ place: { did: FRIEND } }),
    );
  });

  it('keeps the place and unknown fields when only the look changes', async () => {
    const place = {
      $type: 'garden.profile.marker#point',
      map: 'new',
      x: 1,
      z: 2,
      anchors: [{ did: FRIEND, dx: 1, dz: 1 }],
    };
    repo.set('garden.profile.marker/3mavk2abcd22a', markerRow({ place, note: 'from a newer game' }));
    const { marks } = start(account());
    await vi.waitFor(() => expect(marks.store.get().markers[0]?.spot.state).toBe('found'));
    editMarker(marks, '3mavk2abcd22a');
    const { selection } = useFlight.getState();
    await marks.saveDraft({ ...(selection as Draft), look: { name: 'New name', icon: 'pin', color: 'blue' } });
    await vi.waitFor(() =>
      expect(repo.get('garden.profile.marker/3mavk2abcd22a')?.value).toMatchObject({
        place,
        note: 'from a newer game',
        name: 'New name',
      }),
    );
  });

  it('does not write over a change from another tab, and shows that one', async () => {
    repo.set(
      'garden.profile.marker/3mavk2abcd22a',
      markerRow({ name: 'One', place: { $type: 'garden.profile.marker#plot', did: FRIEND } }),
    );
    const { marks } = start(account());
    await vi.waitFor(() => expect(marks.store.get().markers[0]?.spot.state).toBe('found'));
    repo.set('garden.profile.marker/3mavk2abcd22a', {
      ...markerRow({ name: 'Other tab', place: { $type: 'garden.profile.marker#plot', did: FRIEND } }),
      cid: 'bafyreihqp2jnd2xz6brlpalurllhskvlestx277yhjtofigvsup7csb65u',
    });
    await marks.saveDraft(draft({ rkey: '3mavk2abcd22a' }));
    await vi.waitFor(() => expect(marks.store.get().markers[0]?.record.name).toBe('Other tab'));
    expect(useUi.getState().notice?.text).toContain('changed somewhere else');
  });

  it('brings a marker back when it cannot be removed', async () => {
    repo.set(
      'garden.profile.marker/3mavk2abcd22a',
      markerRow({ place: { $type: 'garden.profile.marker#plot', did: FRIEND } }),
    );
    const { marks } = start(account());
    await ready(marks);
    refuse = true;
    marks.removeMarker('3mavk2abcd22a');
    expect(marks.store.get().markers).toHaveLength(0);
    await vi.waitFor(() => expect(marks.store.get().markers).toHaveLength(1));
  });

  it('starts a draft only for somebody who can save it', async () => {
    draftAt(start(null).marks, friend, friend);
    expect(useFlight.getState().selection).toBeNull();
    const { marks } = start(account());
    await ready(marks);
    draftAt(marks, { x: 0, z: 0 }, friend);
    expect(useFlight.getState().selection).toMatchObject({ kind: 'draft', x: friend.x, garden: friend });
  });
});

describe('signs', () => {
  const like = { subject: FRIEND, rkey: FRIEND, createdAt: '2026-12-01T00:00:00Z', garden: friend } as const;
  const likes = new Map([[FRIEND, like]]);
  const home = { x: friend.x + 5, z: friend.z, icon: 'house', colour: 'leaf' } as const;

  it('shows the heart of a chosen garden the player likes, on top', () => {
    expect(signsOf([home], { likes, markers: [] }, friend)).toEqual([
      home,
      { x: friend.x, z: friend.z, icon: 'heart', colour: 'rose', chosen: true },
    ]);
  });

  it('lets the player choose the start and their own plot, whose signs hop then', () => {
    const none = { likes: new Map(), markers: [] };
    const fixed = landmarks({ x: 1, z: 2 }, friend);
    expect(fixed.map(s => s.selection)).toEqual([{ kind: 'start', x: 1, z: 2 }, friend]);
    expect(landmarks({ x: 1, z: 2 }, null)).toHaveLength(1);
    for (const [selection, icon] of [
      [{ kind: 'start', x: 1, z: 2 }, 'flower'],
      [friend, 'house'],
    ] as const) {
      const signs = signsOf(fixed, none, selection);
      expect(signs).toHaveLength(2);
      expect(signs.at(-1)).toMatchObject({ icon, chosen: true });
    }
  });

  it('hides a heart that would cover another sign, until the map is closer', () => {
    const signs = signsOf([home], { likes, markers: [] }, null);
    const far = placeSigns(signs, { w: 800, h: 600 }, (x, z) => [400 + x - friend.x, 300 + z - friend.z]);
    expect(far.map(p => p.sign.icon)).toEqual(['house']);
    const close = placeSigns(signs, { w: 800, h: 600 }, (x, z) => [400 + (x - friend.x) * 10, 300 + z - friend.z]);
    expect(close.map(p => p.sign.icon)).toEqual(['heart', 'house']);
  });
});

describe('the menu of the map', () => {
  const to = {
    travel: vi.fn(),
    placeMarker: vi.fn(),
    editMarker: vi.fn(),
    removeMarker: vi.fn(),
    toggleLike: vi.fn(),
    copyLink: vi.fn(),
  };
  const ids = (over: object) =>
    mapMenuItems({ x: 0, z: 0, garden: null, marker: null, liked: false, canLike: false, ...over }, to).map(i => i.id);

  it('offers what the spot allows, travelling first', () => {
    expect(ids({})).toEqual(['travel', 'place']);
    expect(ids({ garden: friend, canLike: true })).toEqual(['travel', 'place', 'like', 'link']);
    expect(ids({ garden: friend })).toEqual(['travel', 'place', 'link']);
    expect(ids({ marker: 'x' })).toEqual(['travel', 'edit', 'remove']);
  });
});
