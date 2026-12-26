// Ground height at a single point on the main thread, from the point's data chunk (spawn and teleport only; the
// chunk workers do everything else).
import { DATA_CHUNK, readMacro } from '@profile-garden/core';
import { createCtx, createWorld, height, type World } from '@profile-garden/worldgen';
import { ChunkDirectory, type Snapshot } from './snapshot.ts';

const worlds = new WeakMap<Snapshot, World>();

/** The world of a snapshot, for looking at single points on the main thread. */
export function worldOf(snapshot: Snapshot): World {
  let world = worlds.get(snapshot);
  if (!world) {
    const { seed, landforms } = snapshot.manifest;
    world = createWorld(seed, readMacro(snapshot.macro.slice(0)), landforms);
    worlds.set(snapshot, world);
  }
  return world;
}

export async function groundAt(snapshot: Snapshot, x: number, z: number): Promise<number> {
  const dir = new ChunkDirectory(snapshot.url, snapshot.manifest.chunks);
  const data = await dir.load(Math.floor(x / DATA_CHUNK), Math.floor(z / DATA_CHUNK));
  return height(createCtx(worldOf(snapshot), data), x, z);
}
