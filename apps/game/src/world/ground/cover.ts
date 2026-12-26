// Ground cover near the player: the near-ground textures and what grows on them (grass for now; flowers, pebbles and
// small plants later use the same textures). The second render path next to the merged chunk meshes.
import type { ChunkManager } from '../ChunkManager.ts';
import { type Clearing, createGrass, type GrassOptions } from './grass.ts';
import type { GroundTextures } from './material.ts';
import { NearGround } from './near.ts';

export class GroundCover {
  public readonly near = new NearGround();
  public readonly grass;

  public constructor(textures: GroundTextures, grass: GrassOptions, clearings: readonly Clearing[]) {
    this.grass = createGrass(this.near, textures, grass, clearings);
  }

  public update(manager: ChunkManager, x: number, z: number): void {
    this.near.update(manager, x, z);
  }

  public dispose(): void {
    this.near.dispose();
    this.grass.geometry.dispose();
    (this.grass.material as { dispose(): void }).dispose();
  }
}
