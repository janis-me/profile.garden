// Which meshes the world around the player is made of. Near the player every render chunk is a mesh of its own, in three
// levels of detail; from FAR_TILES_FROM on, 4 x 4 of them are one far tile, or a long view would be thousands of meshes.
import { FAR_TILE, FAR_TILE_CHUNKS, type Lod } from '@profile-garden/assets';
import { DATA_CHUNK, RENDER_CHUNK } from '@profile-garden/core';
import type { Quality } from '../settings.ts';

/** The chunks up to this far from the focus chunk (in chunks, along either axis) get LOD 0, and up to there LOD 1. */
export type Rings = readonly [full: number, medium: number];

/** The wider rings cost about half as many triangles again; changes of detail then happen out of sight. */
export const RINGS: Readonly<Record<Quality, Rings>> = { high: [2, 5], low: [1, 3] };

/** Data chunks that lie completely farther away than this (m) are far tiles; beyond the default view distance. */
export const FAR_TILES_FROM = 900;

/** One mesh of the world: a render chunk, or a far tile (LOD 3) with its corner at the render chunk (cx, cz). */
export interface Piece {
  key: string;
  cx: number;
  cz: number;
  lod: Lod;
  /** Squared distance from the focus to its nearest point. */
  d2: number;
}

export const chunkKey = (cx: number, cz: number): string => `${cx},${cz}`;
const tileKey = (cx: number, cz: number): string => `tile ${cx},${cz}`;
export const pieceKey = (cx: number, cz: number, lod: Lod): string =>
  lod === FAR_TILE ? tileKey(cx, cz) : chunkKey(cx, cz);

/** The corner of the far tile a render chunk belongs to. */
const tileOf = (c: number): number => Math.floor(c / FAR_TILE_CHUNKS) * FAR_TILE_CHUNKS;

/** The far tile that covers a render chunk. */
export const tileOfChunk = (cx: number, cz: number): string => tileKey(tileOf(cx), tileOf(cz));

/** The render chunks a far tile covers. */
export function chunksOfTile(cx: number, cz: number): string[] {
  return Array.from({ length: FAR_TILE_CHUNKS ** 2 }, (_, i) =>
    chunkKey(cx + (i % FAR_TILE_CHUNKS), cz + Math.floor(i / FAR_TILE_CHUNKS)),
  );
}

/** LOD of a render chunk by its Chebyshev distance from the focus chunk, in chunks. */
export function lodFor(d: number, [full, medium]: Rings): Lod {
  if (d <= full) {
    return 0;
  }
  return d <= medium ? 1 : 2;
}

/** Squared distance from a point to the nearest point of a square. */
function squareDistance(x: number, z: number, x0: number, z0: number, size: number): number {
  const dx = Math.max(x0, Math.min(x, x0 + size)) - x;
  const dz = Math.max(z0, Math.min(z, z0 + size)) - z;
  return dx * dx + dz * dz;
}

/** Everything within the view distance (m) of a point, the nearest first. */
export function piecesAround(x: number, z: number, view: number, rings: Rings): Piece[] {
  const out: Piece[] = [];
  const focusX = Math.floor(x / RENDER_CHUNK);
  const focusZ = Math.floor(z / RENDER_CHUNK);
  const add = (cx: number, cz: number, lod: Lod, d2: number) => {
    if (d2 <= view * view) {
      out.push({ key: pieceKey(cx, cz, lod), cx, cz, lod, d2 });
    }
  };
  const last = (v: number) => tileOf(Math.floor((v + view) / RENDER_CHUNK));
  const first = (v: number) => tileOf(Math.floor((v - view) / RENDER_CHUNK));
  for (let tz = first(z); tz <= last(z); tz += FAR_TILE_CHUNKS) {
    for (let tx = first(x); tx <= last(x); tx += FAR_TILE_CHUNKS) {
      const d2 = squareDistance(x, z, tx * RENDER_CHUNK, tz * RENDER_CHUNK, DATA_CHUNK);
      if (d2 >= FAR_TILES_FROM ** 2) {
        add(tx, tz, FAR_TILE, d2);
        continue;
      }
      for (let cz = tz; cz < tz + FAR_TILE_CHUNKS; cz++) {
        for (let cx = tx; cx < tx + FAR_TILE_CHUNKS; cx++) {
          const lod = lodFor(Math.max(Math.abs(cx - focusX), Math.abs(cz - focusZ)), rings);
          add(cx, cz, lod, squareDistance(x, z, cx * RENDER_CHUNK, cz * RENDER_CHUNK, RENDER_CHUNK));
        }
      }
    }
  }
  return out.sort((a, b) => a.d2 - b.d2);
}
