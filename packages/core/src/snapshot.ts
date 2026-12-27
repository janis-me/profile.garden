/**
 * The snapshot: everything the game loads for one map version (contract F in docs/architecture.md).
 * A snapshot is immutable and lives in its own folder; `latest.json` points at the current one.
 * It holds no method-specific data (no embeddings, no 2D arrangement), so any pipeline that fills it works.
 *
 * Files of a snapshot folder:
 * - `manifest.json`: manifestSchema
 * - `macro.bin`: the macro raster (macro.ts)
 * - `labels.json`: labelsSchema
 * - `chunks/<cx>_<cz>.json`: chunkSchema, one per data chunk listed in the manifest
 * - `dids/<shard>.json`: didShardSchema, the DID index for search, spawn and teleport
 */
import { z } from 'zod';
import { fnv1aString } from './hash.ts';

export const FORMAT_VERSION = 6;

const did = z.string().regex(/^did:[a-z]+:[A-Za-z0-9._:%-]+$/);
const int = z.number().int();

export const latestSchema = z.object({
  snapshot: z.string().min(1),
});
export type Latest = z.infer<typeof latestSchema>;

/** Data chunks that have a file, as a bitmap over a grid of chunk coordinates (bit = row * width + column). */
export const chunkGridSchema = z.object({
  /** Chunk coordinates of the grid's first column and row. */
  originX: int,
  originZ: int,
  width: int.positive(),
  height: int.positive(),
  /** Base64 of the bitmap, least significant bit first within each byte. */
  present: z.base64(),
});
export type ChunkGrid = z.infer<typeof chunkGridSchema>;

/**
 * Land planned for the world rather than for an account (contract E of the map pipeline), in world meters.
 * Worldgen builds on it: the spawn is the gathering place, a green with a plaza.
 */
export const landformSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('spawn'),
    x: z.number(),
    z: z.number(),
    radius: z.number().positive(),
    /** Where the road from its middle meets the streets of the nearest town, and that town (GroupLabel.id). */
    road: z.object({ x: z.number(), z: z.number(), town: z.string() }).nullable(),
  }),
]);
export type Landform = z.infer<typeof landformSchema>;

export const manifestSchema = z.object({
  formatVersion: z.literal(FORMAT_VERSION),
  snapshotVersion: z.string().min(1),
  createdAt: z.iso.datetime(),
  seed: int.nonnegative(),
  worldSpecVersion: int,
  /** The client must run this worldgen version, because baked heights were computed with it. */
  worldgenVersion: z.string().min(1),
  /** World bounds in meters. Outside them there is only open land. */
  bounds: z.object({ minX: z.number(), minZ: z.number(), maxX: z.number(), maxZ: z.number() }),
  chunks: chunkGridSchema,
  /** Default start position in meters. */
  spawn: z.object({ x: z.number(), z: z.number() }),
  landforms: z.array(landformSchema),
  /** Number of DID index shards, a power of two (didShard). */
  didShards: int.positive(),
  accounts: int.nonnegative(),
  /** Credits shown in the game, for example dataset licenses. */
  attribution: z.array(z.string()),
});
export type Manifest = z.infer<typeof manifestSchema>;

/**
 * A plot: lattice cell and DID. Handle, display name, avatar and visibility are fetched live (`fetchProfiles`), so a
 * plot of a deleted, deactivated or `!no-unauthenticated` account renders without a name.
 */
export const plotSchema = z.tuple([int, int, did]);
/** A block: block coordinates, pad height in decimeters, plot mask (bit `cellBit(cx, cz)` set for each plot). */
export const blockSchema = z.tuple([int, int, int, int.min(0).max(255)]);

export const chunkSchema = z.object({
  v: z.literal(FORMAT_VERSION),
  /** Plots whose warped cell centre lies inside the chunk. */
  plots: z.array(plotSchema),
  /** Every block row within CHUNK_RING of the chunk bounds (lattice space). */
  blocks: z.array(blockSchema),
});
export type Chunk = z.infer<typeof chunkSchema>;
export type Plot = z.infer<typeof plotSchema>;
export type BlockRow = z.infer<typeof blockSchema>;

export const groupLabelSchema = z.object({
  /** 0 = region, 1 = city, 2 = neighbourhood. */
  level: int.min(0).max(2),
  id: z.string().min(1),
  parent: z.string().nullable(),
  /** Empty until the group is named. */
  name: z.string(),
  /** What its members have in common, as short tags. */
  keywords: z.array(z.string()),
  /** One sentence about the community; empty until the group is named. */
  description: z.string(),
  /** Mostly adult content: set by hand with the name, never guessed. The game has to treat such places with care. */
  adult: z.boolean(),
  size: int.nonnegative(),
  /** Label anchor in meters. */
  x: z.number(),
  z: z.number(),
});
export const labelsSchema = z.object({
  groups: z.array(groupLabelSchema),
});
export type GroupLabel = z.infer<typeof groupLabelSchema>;
export type Labels = z.infer<typeof labelsSchema>;

/** One shard of the DID index: the cell of every plot whose DID hashes to this shard. */
export const didShardSchema = z.object({
  v: z.literal(FORMAT_VERSION),
  plots: z.array(z.tuple([did, int, int])),
});
export type DidShard = z.infer<typeof didShardSchema>;

/** Shard of a DID in an index of `shards` shards (a power of two). */
export const didShard = (value: string, shards: number): number => fnv1aString(value) & (shards - 1);
/** File name of a shard, without the folder. */
export const didShardFile = (shard: number): string => `${shard.toString(16).padStart(4, '0')}.json`;

export function encodeBitmap(bits: Uint8Array): string {
  let s = '';
  for (const b of bits) {
    s += String.fromCharCode(b);
  }
  return btoa(s);
}

export function decodeBitmap(base64: string): Uint8Array {
  const s = atob(base64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    out[i] = s.charCodeAt(i);
  }
  return out;
}

export function chunkGridHas(grid: ChunkGrid, bitmap: Uint8Array, cx: number, cz: number): boolean {
  const i = cx - grid.originX;
  const j = cz - grid.originZ;
  if (i < 0 || j < 0 || i >= grid.width || j >= grid.height) {
    return false;
  }
  const bit = j * grid.width + i;
  return (((bitmap[bit >> 3] ?? 0) >> (bit & 7)) & 1) === 1;
}
