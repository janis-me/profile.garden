// Collects the feature instances of one render chunk (layout in kinds.ts). Positions are given in lattice space and
// warped to world space here.
import { type P2, toWorld } from '@profile-garden/core';

export class Emitter {
  public readonly out: number[] = [];
  private readonly a: P2 = { x: 0, z: 0 };
  private readonly b: P2 = { x: 0, z: 0 };

  public readonly seed: number;
  private readonly x0: number;
  private readonly z0: number;
  private readonly size: number;

  public constructor(seed: number, x0: number, z0: number, size: number) {
    this.seed = seed;
    this.x0 = x0;
    this.z0 = z0;
    this.size = size;
  }

  /** Whether a world point lies in this chunk; every feature belongs to exactly one chunk. */
  public owns(x: number, z: number): boolean {
    return x >= this.x0 && x < this.x0 + this.size && z >= this.z0 && z < this.z0 + this.size;
  }

  /** World position of a lattice point. The result is reused by the next call. */
  public world(px: number, pz: number): Readonly<P2> {
    return toWorld(this.seed, px, pz, this.a);
  }

  /**
   * A point feature at a lattice point, facing a lattice direction. Unless `owned`, it is skipped when its world
   * position lies outside the chunk. Returns whether it was emitted.
   */
  public point(
    kind: number,
    px: number,
    pz: number,
    y: number,
    fx: number,
    fz: number,
    scale: number,
    variant: number,
    owned = false,
  ): boolean {
    const w = toWorld(this.seed, px, pz, this.a);
    if (!(owned || this.owns(w.x, w.z))) {
      return false;
    }
    const f = toWorld(this.seed, px + fx, pz + fz, this.b);
    this.out.push(kind, w.x, y, w.z, f.x - w.x, f.z - w.z, scale, variant);
    return true;
  }

  /** An edge feature from lattice point a to b with base height y. Ownership as for `point`, by the start point. */
  public edge(
    kind: number,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    y: number,
    height: number,
    variant: number,
    owned = false,
  ): boolean {
    const a = toWorld(this.seed, ax, az, this.a);
    if (!(owned || this.owns(a.x, a.z))) {
      return false;
    }
    const b = toWorld(this.seed, bx, bz, this.b);
    this.out.push(kind, a.x, y, a.z, b.x - a.x, b.z - a.z, height, variant);
    return true;
  }
}
