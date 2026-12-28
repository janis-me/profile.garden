// Loading a snapshot (contract F) and checking that this build of the game can show it.
import {
  type Chunk,
  type ChunkFile,
  type ChunkGrid,
  chunkFile,
  chunkFileSchema,
  chunkGridHas,
  chunkKey,
  type DidShard,
  decodeBitmap,
  didShard,
  didShardFile,
  didShardSchema,
  FORMAT_VERSION,
  type Labels,
  labelsSchema,
  type Manifest,
  manifestSchema,
  WORLD_SPEC_VERSION,
} from '@profile-garden/core';
import { WORLDGEN_VERSION } from '@profile-garden/worldgen';

export interface Snapshot {
  /** Folder URL, ending in a slash. */
  url: string;
  manifest: Manifest;
  labels: Labels;
  macro: ArrayBuffer;
}

type Fetch = typeof fetch;

async function get(url: string, fetchFn: Fetch): Promise<Response> {
  let res = await fetchFn(url);
  if (res.status === 404) {
    // while a new map goes live, an old server can answer 404, and browsers would keep that answer like the file
    res = await fetchFn(url, { cache: 'reload' });
  }
  if (!res.ok) {
    throw new Error(`${res.status} ${url}`);
  }
  return res;
}

export async function loadSnapshot(url: string, fetchFn: Fetch = fetch): Promise<Snapshot> {
  const [manifestJson, labelsJson, packedMacro] = await Promise.all([
    get(new URL('manifest.json', url).href, fetchFn).then(r => r.json()),
    get(new URL('labels.json', url).href, fetchFn).then(r => r.json()),
    get(new URL('macro.bin', url).href, fetchFn).then(r => r.blob()),
  ]);
  // Check the format first: a snapshot of another format fails the schema with an error that does not say why.
  const format = (manifestJson as { formatVersion?: unknown }).formatVersion;
  if (format !== FORMAT_VERSION) {
    throw new Error(
      `snapshot at ${url} has format ${String(format)}, this game reads format ${FORMAT_VERSION}; re-bake it`,
    );
  }
  const manifest = manifestSchema.parse(manifestJson);
  if (manifest.worldSpecVersion !== WORLD_SPEC_VERSION || manifest.worldgenVersion !== WORLDGEN_VERSION) {
    throw new Error(
      `snapshot ${manifest.snapshotVersion} needs world spec ${manifest.worldSpecVersion} and worldgen ${manifest.worldgenVersion}; this game has ${WORLD_SPEC_VERSION} and ${WORLDGEN_VERSION}`,
    );
  }
  const macro = await new Response(packedMacro.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return { url, manifest, labels: labelsSchema.parse(labelsJson), macro };
}

/** Chunk files kept in memory by one directory. */
const FILES_KEPT = 16;

/** Reads data chunks. It knows which ones hold anything; the others are open land and are never requested. */
export class ChunkDirectory {
  private readonly bitmap: Uint8Array;
  private readonly grid: ChunkGrid;
  private readonly url: string;
  /** By name, least recently used first. */
  private readonly files = new Map<string, Promise<ChunkFile>>();

  public constructor(url: string, grid: ChunkGrid) {
    this.url = url;
    this.grid = grid;
    this.bitmap = decodeBitmap(grid.present);
  }

  public has(cx: number, cz: number): boolean {
    return chunkGridHas(this.grid, this.bitmap, cx, cz);
  }

  public async load(cx: number, cz: number): Promise<Chunk | null> {
    if (!this.has(cx, cz)) {
      return null;
    }
    const name = chunkFile(cx, cz);
    const { chunks } = await this.file(name);
    const chunk = chunks[chunkKey(cx, cz)];
    if (!chunk) {
      throw new Error(`no chunk ${chunkKey(cx, cz)} in ${name}`);
    }
    return chunk;
  }

  private file(name: string): Promise<ChunkFile> {
    let file = this.files.get(name);
    if (file) {
      this.files.delete(name);
    } else {
      file = get(new URL(`chunks/${name}`, this.url).href, fetch).then(async r =>
        chunkFileSchema.parse(await r.json()),
      );
      // a failed fetch is retried on the next request instead of being kept
      file.catch(() => this.files.delete(name));
    }
    this.files.set(name, file);
    if (this.files.size > FILES_KEPT) {
      const [oldest] = this.files.keys();
      this.files.delete(oldest as string);
    }
    return file;
  }
}

async function loadShard(
  snapshot: Pick<Snapshot, 'url' | 'manifest'>,
  shard: number,
  fetchFn: Fetch,
): Promise<DidShard> {
  const res = await get(new URL(`dids/${didShardFile(shard)}`, snapshot.url).href, fetchFn);
  return didShardSchema.parse(await res.json());
}

/** Any plot of the map; every account is about equally likely. `random` gives numbers from 0 to 1. */
export async function anyPlot(
  snapshot: Pick<Snapshot, 'url' | 'manifest'>,
  random: () => number = Math.random,
  fetchFn: Fetch = fetch,
): Promise<{ did: string; cx: number; cz: number } | null> {
  const { plots } = await loadShard(snapshot, Math.floor(random() * snapshot.manifest.didShards), fetchFn);
  const row = plots[Math.floor(random() * plots.length)];
  return row ? { did: row[0], cx: row[1], cz: row[2] } : null;
}

/** The cell of an account's plot, from the DID index; null if the account has no plot in this snapshot. */
export async function findPlot(
  snapshot: Pick<Snapshot, 'url' | 'manifest'>,
  did: string,
  fetchFn: Fetch = fetch,
): Promise<{ cx: number; cz: number } | null> {
  const { plots } = await loadShard(snapshot, didShard(did, snapshot.manifest.didShards), fetchFn);
  const row = plots.find(p => p[0] === did);
  return row ? { cx: row[1], cz: row[2] } : null;
}
