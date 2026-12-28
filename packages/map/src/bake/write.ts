// Writes a snapshot folder (layout in @profile-garden/core, snapshot.ts).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { type ChunkFile, chunkFile, didShardFile, FORMAT_VERSION } from '@profile-garden/core';
import type { Snapshot } from './index.ts';

/** Replaces `dir` with the snapshot. */
export function writeSnapshot(dir: string, snap: Snapshot): { files: number; bytes: number } {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'chunks'), { recursive: true });
  mkdirSync(join(dir, 'dids'));
  let files = 0;
  let bytes = 0;
  const write = (file: string, data: string | Uint8Array) => {
    writeFileSync(join(dir, file), data);
    files++;
    bytes += typeof data === 'string' ? Buffer.byteLength(data) : data.byteLength;
  };
  write('manifest.json', `${JSON.stringify(snap.manifest, null, 2)}\n`);
  write('macro.bin', gzipSync(snap.macro, { level: 9 }));
  write('labels.json', JSON.stringify(snap.labels));
  for (const [name, file] of chunkFiles(snap)) {
    write(join('chunks', name), JSON.stringify(file));
  }
  snap.shards.forEach((shard, i) => {
    write(join('dids', didShardFile(i)), JSON.stringify(shard));
  });
  return { files, bytes };
}

function chunkFiles(snap: Snapshot): Map<string, ChunkFile> {
  const out = new Map<string, ChunkFile>();
  for (const [key, chunk] of snap.chunks) {
    const [cx, cz] = key.split('_').map(Number) as [number, number];
    const name = chunkFile(cx, cz);
    const file = out.get(name) ?? { v: FORMAT_VERSION, chunks: {} };
    file.chunks[key] = chunk;
    out.set(name, file);
  }
  return out;
}
