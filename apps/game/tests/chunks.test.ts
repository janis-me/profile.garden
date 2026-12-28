import { FORMAT_VERSION } from '@profile-garden/core';
import { afterEach, expect, it, vi } from 'vitest';
import { ChunkDirectory } from '../src/snapshot/snapshot.ts';

const grid = { originX: -1, originZ: 0, width: 3, height: 1, present: btoa('\u0007') };
const chunk = (cx: number) => ({ plots: [[cx, 0, 'did:plc:alice']], blocks: [] });
const files: Record<string, unknown> = {
  'https://map.test/chunks/-1_0.json': { '-1_0': chunk(-1) },
  'https://map.test/chunks/0_0.json': { '0_0': chunk(0), '1_0': chunk(1) },
};
const serve = async (input: RequestInfo | URL) => Response.json({ v: FORMAT_VERSION, chunks: files[String(input)] });

afterEach(() => vi.unstubAllGlobals());

it('reads neighbouring chunks from one file, also west of zero', async () => {
  const fetchFn = vi.fn(serve);
  vi.stubGlobal('fetch', fetchFn);
  const directory = new ChunkDirectory('https://map.test/', grid);
  const found = await Promise.all([-1, 0, 1].map(cx => directory.load(cx, 0)));
  expect(found).toEqual([chunk(-1), chunk(0), chunk(1)]);
  expect(fetchFn).toHaveBeenCalledTimes(2);
});

it('never asks for open land', async () => {
  const fetchFn = vi.fn(serve);
  vi.stubGlobal('fetch', fetchFn);
  expect(await new ChunkDirectory('https://map.test/', grid).load(2, 0)).toBeNull();
  expect(fetchFn).not.toHaveBeenCalled();
});

it('asks again after a failed request', async () => {
  const fetchFn = vi.fn(serve).mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetchFn);
  const directory = new ChunkDirectory('https://map.test/', grid);
  await expect(directory.load(0, 0)).rejects.toThrow('503');
  expect(await directory.load(0, 0)).toEqual(chunk(0));
});

it('does not trust a cached 404', async () => {
  const fetchFn = vi.fn(serve).mockResolvedValueOnce(new Response(null, { status: 404 }));
  vi.stubGlobal('fetch', fetchFn);
  expect(await new ChunkDirectory('https://map.test/', grid).load(0, 0)).toEqual(chunk(0));
  expect(fetchFn).toHaveBeenLastCalledWith('https://map.test/chunks/0_0.json', { cache: 'reload' });
});
