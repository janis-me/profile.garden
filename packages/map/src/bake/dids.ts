// The DID index (contract F, dids/<shard>.json): finds a plot by DID with one small fetch, for search, spawn and
// teleport by handle (resolve the handle to a DID first).
import { type DidShard, didShard, FORMAT_VERSION } from '@profile-garden/core';

/** Aim for about this many accounts per shard file. */
const PER_SHARD = 600;

/** Smallest power of two that keeps shards near PER_SHARD accounts. */
export const shardCount = (accounts: number): number => 2 ** Math.max(0, Math.ceil(Math.log2(accounts / PER_SHARD)));

export function didIndex(dids: readonly string[], cells: Int32Array, shards: number): DidShard[] {
  const out = Array.from({ length: shards }, (): DidShard => ({ v: FORMAT_VERSION, plots: [] }));
  dids.forEach((did, i) => {
    out[didShard(did, shards)].plots.push([did, cells[i * 2], cells[i * 2 + 1]]);
  });
  return out;
}
