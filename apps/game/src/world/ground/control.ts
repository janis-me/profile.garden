// Every loaded chunk's ground control map lives in one slot of a shared atlas texture, so all terrain keeps one
// material. Near chunks (LOD 0 and 1, up to 73 x 73 texels) and far chunks (LOD 2, 19 x 19) get slots of their own size.
import { LODS, type Lod } from '@profile-garden/assets';
import { RENDER_CHUNK } from '@profile-garden/core';
import * as THREE from 'three/webgpu';
import { nearestTexture } from './near.ts';

const WIDTH = 2048;
const HEIGHT = 512;

interface Region {
  size: number;
  y0: number;
  rows: number;
  free: number[];
}

/** Where a chunk's control map lives: atlas texel origin and metres per texel (the chunk's grid step). */
export type ControlSlot = THREE.Vector3;

export class GroundControl {
  public readonly texture: THREE.DataTexture;
  private readonly regions: Region[];
  private readonly staging = new Map<number, THREE.DataTexture>();

  public constructor() {
    this.texture = nearestTexture(new Uint8Array(WIDTH * HEIGHT * 4), WIDTH, HEIGHT);
    const near = LODS[0] + 1;
    const far = LODS[2] + 1;
    // two rows of near slots (56) are more than the 7 x 7 chunks of LOD 0 and 1; the rest is far slots
    const nearRows = 2;
    const farRows = Math.floor((HEIGHT - nearRows * near) / far);
    this.regions = [this.region(near, 0, nearRows), this.region(far, nearRows * near, farRows)];
  }

  private region(size: number, y0: number, rows: number): Region {
    const perRow = Math.floor(WIDTH / size);
    return { size, y0, rows, free: Array.from({ length: perRow * rows }, (_, i) => perRow * rows - 1 - i) };
  }

  private regionFor(lod: Lod): Region {
    const r = this.regions[lod === 2 ? 1 : 0];
    if (!r) {
      throw new Error('ground control regions missing');
    }
    return r;
  }

  /** Copies a chunk's control map into a free slot and returns the slot, or null when the atlas is full. */
  public upload(renderer: THREE.WebGPURenderer, lod: Lod, control: Uint8Array): ControlSlot | null {
    const r = this.regionFor(lod);
    const index = r.free.pop();
    if (index === undefined) {
      return null;
    }
    const n = LODS[lod] + 1;
    const perRow = Math.floor(WIDTH / r.size);
    const x = (index % perRow) * r.size;
    const y = r.y0 + Math.floor(index / perRow) * r.size;
    const stage = this.stage(n);
    (stage.image.data as Uint8Array).set(control);
    stage.needsUpdate = true;
    renderer.copyTextureToTexture(stage, this.texture, null, new THREE.Vector2(x, y));
    return new THREE.Vector3(x, y, RENDER_CHUNK / LODS[lod]);
  }

  public release(lod: Lod, slot: ControlSlot): void {
    const r = this.regionFor(lod);
    const perRow = Math.floor(WIDTH / r.size);
    r.free.push(((slot.y - r.y0) / r.size) * perRow + slot.x / r.size);
  }

  public dispose(): void {
    this.texture.dispose();
    for (const t of this.staging.values()) {
      t.dispose();
    }
  }

  /** One reusable upload texture per map size; each copy is submitted before the next upload overwrites it. */
  private stage(n: number): THREE.DataTexture {
    let t = this.staging.get(n);
    if (!t) {
      t = new THREE.DataTexture(new Uint8Array(n * n * 4), n, n);
      t.generateMipmaps = false;
      this.staging.set(n, t);
    }
    return t;
  }
}
