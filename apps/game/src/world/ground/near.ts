// The ground around the player as textures, for GPU ground cover: heights (1 m texels) and, per texel, the biome tint
// and how much of it is grass. Covers the 3 x 3 render chunks at LOD 0 around the player's chunk; rebuilt when that
// set changes. Chunks that have not arrived yet read as bare ground.
import { LODS } from '@profile-garden/assets';
import { RENDER_CHUNK } from '@profile-garden/core';
import { G } from '@profile-garden/worldgen';
import { uniform } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { ChunkManager } from '../ChunkManager.ts';

const SEGS = LODS[0];
/** Texels per side: three chunks of SEGS segments, sharing their border texels. */
export const NEAR_SIZE = 3 * SEGS + 1;

/** A data texture read texel by texel: no filtering, no mipmaps. */
export function nearestTexture(
  data: Float32Array | Uint8Array,
  width: number,
  height: number,
  format: THREE.PixelFormat = THREE.RGBAFormat,
  type: THREE.TextureDataType = THREE.UnsignedByteType,
) {
  const tex = new THREE.DataTexture(data, width, height, format, type);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export class NearGround {
  /** Terrain height per texel (m). */
  public readonly height = nearestTexture(
    new Float32Array(NEAR_SIZE * NEAR_SIZE),
    NEAR_SIZE,
    NEAR_SIZE,
    THREE.RedFormat,
    THREE.FloatType,
  );
  /** Biome tint (rgb) and grass share (a) per texel. */
  public readonly cover = nearestTexture(new Uint8Array(NEAR_SIZE * NEAR_SIZE * 4), NEAR_SIZE, NEAR_SIZE);
  /** World x, z of texel (0, 0). */
  public readonly origin = uniform(new THREE.Vector2());
  private state = '';

  /** Call every frame; rebuilds only when the player changes chunk or a nearby chunk arrives or leaves. */
  public update(manager: ChunkManager, x: number, z: number): void {
    const cx = Math.floor(x / RENDER_CHUNK);
    const cz = Math.floor(z / RENDER_CHUNK);
    const state = `${cx},${cz},${manager.nearVersion}`;
    if (state === this.state) {
      return;
    }
    this.state = state;
    this.origin.value.set((cx - 1) * RENDER_CHUNK, (cz - 1) * RENDER_CHUNK);
    const height = this.height.image.data as Float32Array;
    const cover = this.cover.image.data as Uint8Array;
    cover.fill(0);
    for (let dz = 0; dz < 3; dz++) {
      for (let dx = 0; dx < 3; dx++) {
        const c = manager.nearChunk(cx + dx - 1, cz + dz - 1);
        if (c) {
          this.write(c, dx * SEGS, dz * SEGS, height, cover);
        }
      }
    }
    this.height.needsUpdate = true;
    this.cover.needsUpdate = true;
  }

  private write(
    c: NonNullable<ReturnType<ChunkManager['nearChunk']>>,
    x0: number,
    z0: number,
    height: Float32Array,
    cover: Uint8Array,
  ): void {
    const n = SEGS + 1;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const t = (z0 + j) * NEAR_SIZE + x0 + i;
        const v = j * n + i;
        height[t] = c.heightfield[j + i * n] ?? 0;
        const base = c.control[v * 4];
        const overlay = c.control[v * 4 + 1];
        const share = (c.control[v * 4 + 2] ?? 0) / 255;
        const grass = (base === G.GRASS ? 1 - share : 0) + (overlay === G.GRASS ? share : 0);
        cover[t * 4] = c.tint[v * 4] ?? 0;
        cover[t * 4 + 1] = c.tint[v * 4 + 1] ?? 0;
        cover[t * 4 + 2] = c.tint[v * 4 + 2] ?? 0;
        cover[t * 4 + 3] = Math.round(grass * 255);
      }
    }
  }

  public dispose(): void {
    this.height.dispose();
    this.cover.dispose();
  }
}
