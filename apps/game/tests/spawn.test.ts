import {
  createPublicClient,
  didShard,
  didShardFile,
  FORMAT_VERSION,
  type Manifest,
  type P2,
  plotFront,
} from '@profile-garden/core';
import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../src/snapshot/snapshot.ts';
import { resolveSpawn } from '../src/snapshot/spawn.ts';

const ALICE = 'did:plc:aliceaaaaaaaaaaaaaaaaaaa';
const manifest = { seed: 5, didShards: 4, spawn: { x: 1, z: 2 }, landforms: [] } as unknown as Manifest;
const snapshot: Snapshot = {
  url: 'https://garden.test/snapshot/',
  manifest,
  labels: { groups: [] },
  macro: new ArrayBuffer(0),
};

/** Serves resolveHandle for alice.test and the DID index shard that holds ALICE. */
const fakeFetch = ((input: RequestInfo | URL) => {
  const url = new URL(String(input));
  if (url.pathname.endsWith('com.atproto.identity.resolveHandle')) {
    const handle = url.searchParams.get('handle');
    return Promise.resolve(
      handle === 'alice.test'
        ? Response.json({ did: ALICE })
        : Response.json({ error: 'InvalidRequest' }, { status: 400 }),
    );
  }
  if (url.pathname.endsWith(`dids/${didShardFile(didShard(ALICE, 4))}`)) {
    return Promise.resolve(Response.json({ v: FORMAT_VERSION, plots: [[ALICE, 7, -3]] }));
  }
  return Promise.resolve(Response.json({ v: FORMAT_VERSION, plots: [] }));
}) as typeof fetch;

const client = createPublicClient({ fetch: fakeFetch });

const nobody = () => Promise.resolve(false);

describe('resolveSpawn', () => {
  it('does not lead to an account that opted out', async () => {
    const spawn = await resolveSpawn(snapshot, ALICE, client, did => Promise.resolve(did === ALICE), fakeFetch);
    expect(spawn).toMatchObject({ x: 1, z: 2, did: null, note: `${ALICE} has no plot in this map` });
  });

  it('starts in front of the plot of a handle, facing it', async () => {
    const front: P2 = { x: 0, z: 0 };
    plotFront(5, 7, -3, front);
    const spawn = await resolveSpawn(snapshot, '@alice.test', client, nobody, fakeFetch);
    expect(spawn).toMatchObject({ ...front, did: ALICE, note: null });
    // cell z = -3 is a north row: the plot lies towards -z of its street, which is heading 0 (up to the warp)
    expect(Math.abs(spawn.heading ?? 9)).toBeLessThan(0.1);
  });

  it('looks over the green from the start', async () => {
    const landforms = [{ kind: 'spawn' as const, x: 21, z: 2, radius: 50, road: null }];
    const spawn = await resolveSpawn({ ...snapshot, manifest: { ...manifest, landforms } }, null, client, nobody);
    // the green lies towards +x
    expect(spawn.heading).toBeCloseTo(-Math.PI / 2);
  });

  it('falls back to the default spawn with a note', async () => {
    expect(await resolveSpawn(snapshot, 'nobody.test', client, nobody, fakeFetch)).toMatchObject({
      x: 1,
      z: 2,
      note: 'nobody.test does not resolve to an account',
    });
    expect(await resolveSpawn(snapshot, 'did:plc:bobbbbbbbbbbbbbbbbbbbbbb', client, nobody, fakeFetch)).toMatchObject({
      note: 'did:plc:bobbbbbbbbbbbbbbbbbbbbbb has no plot in this map',
    });
    expect(await resolveSpawn(snapshot, null, client, nobody, fakeFetch)).toEqual({
      x: 1,
      z: 2,
      did: null,
      heading: null,
      note: null,
    });
  });
});
