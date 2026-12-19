// Ground height at a single point on the main thread, from the point's data chunk (spawn and teleport only; the
// chunk workers do everything else).
import { DATA_CHUNK, readMacro } from '@profile-garden/core';
import { createCtx, createWorld, height } from '@profile-garden/worldgen';
import { ChunkDirectory, type Snapshot } from './snapshot.ts';

export async function groundAt(snapshot: Snapshot, x: number, z: number): Promise<number> {
  const world = createWorld(snapshot.manifest.seed, readMacro(snapshot.macro.slice(0)), snapshot.manifest.landforms);
  const dir = new ChunkDirectory(snapshot.url, snapshot.manifest.chunks);
  const data = await dir.load(Math.floor(x / DATA_CHUNK), Math.floor(z / DATA_CHUNK));
  return height(createCtx(world, data), x, z);
}
