/**
 * Integer hashes shared by the bake, worldgen and the game. Integer math only, so results are identical in every JS
 * engine.
 */

/** Hash of a seed, two integer coordinates and a salt (murmur3 / lowbias32 constants). */
export function hash32(seed: number, x: number, z: number, salt: number): number {
  let h = Math.imul(seed ^ salt, 0x9e3779b1);
  h = Math.imul(h ^ x, 0x85ebca6b);
  h = Math.imul(h ^ z, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  return h >>> 0;
}

/** A 32-bit hash mapped to [0, 1). */
export const hash01 = (h: number): number => h / 4294967296;

/** A seeded random function: k -> [0, 1), from the hash of a seed and a salt. */
export const rand =
  (seed: number, salt: number) =>
  (k: number): number =>
    hash01(hash32(seed, k, 0, salt));

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** FNV-1a over raw bytes; pass the previous result as `h` to hash several buffers in sequence. */
export function fnv1a(bytes: Uint8Array, h = FNV_OFFSET): number {
  let out = h;
  for (const b of bytes) {
    out = Math.imul(out ^ b, FNV_PRIME);
  }
  return out >>> 0;
}

const utf8 = new TextEncoder();

/** FNV-1a over the UTF-8 bytes of a string. */
export const fnv1aString = (s: string): number => fnv1a(utf8.encode(s));
