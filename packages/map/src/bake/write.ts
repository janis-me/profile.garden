// Writes a snapshot folder (layout in @profile-garden/core, snapshot.ts).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { didShardFile } from '@profile-garden/core';
import type { Snapshot } from './index.ts';

/** Replaces `dir` with the snapshot. Returns the number of bytes written. */
export function writeSnapshot(dir: string, snap: Snapshot): number {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'chunks'), { recursive: true });
  mkdirSync(join(dir, 'dids'));
  let bytes = 0;
  const write = (file: string, data: string | Uint8Array) => {
    writeFileSync(join(dir, file), data);
    bytes += typeof data === 'string' ? Buffer.byteLength(data) : data.byteLength;
  };
  write('manifest.json', `${JSON.stringify(snap.manifest, null, 2)}\n`);
  write('macro.bin', snap.macro);
  write('labels.json', JSON.stringify(snap.labels));
  for (const [key, chunk] of snap.chunks) {
    write(join('chunks', `${key}.json`), JSON.stringify(chunk));
  }
  snap.shards.forEach((shard, i) => {
    write(join('dids', didShardFile(i)), JSON.stringify(shard));
  });
  return bytes;
}
