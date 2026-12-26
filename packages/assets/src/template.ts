// Asset templates: the geometry of one asset part as non-indexed triangles, in the part's local frame. The game makes
// them once at startup by rendering its asset components (apps/game/src/assets); workers stamp them into the merged
// mesh of a chunk with an affine transform per instance.

export interface TemplatePart {
  position: Float32Array;
  normal: Float32Array;
  /** Linear rgb bytes, 3 per vertex. */
  color: Uint8Array;
  /** One byte per vertex from `surfaceByte`. Absent: rigid and plain. */
  surface?: Uint8Array;
}

/**
 * What a surface is made of: the prop shader draws its grain (apps/game/src/world/materials.ts). TUFT is a shell around
 * leaves with gaps in it, which gives a crown its ragged outline. BASIN is stone under water.
 */
export const SURFACE = { PLAIN: 0, LEAVES: 1, BARK: 2, WOOD: 3, STONE: 4, BASIN: 5, FALL: 6, TUFT: 7 } as const;
export type SurfaceKind = (typeof SURFACE)[keyof typeof SURFACE];

/** The depth of water (m) that a BASIN vertex of weight 1 lies under. */
export const BASIN_DEPTH = 0.6;

/**
 * The fourth colour byte of a vertex: a weight in the upper 4 bits, the kind of surface in the lower 4. The weight is
 * the sway (0 rigid to 1 a crown's top), or on a BASIN the depth of the water over it (in BASIN_DEPTH).
 */
export function surfaceByte(weight: number, surface: SurfaceKind): number {
  return (Math.round(Math.min(1, Math.max(0, weight)) * 15) << 4) | surface;
}

/**
 * Parts of one variant of an asset at one detail level. Point kinds have `body`; edge kinds have `span` (stretched from
 * the start to the end of the edge, x from 0 to 1) and optionally `post` (repeated along the edge, not stretched).
 * `water` is the surface of a pond or a basin next to a `body`; it is drawn see-through, so it has a mesh of its own.
 */
export interface VariantTemplate {
  body?: TemplatePart;
  span?: TemplatePart;
  post?: TemplatePart;
  water?: TemplatePart;
}

export type PartName = keyof VariantTemplate;
export const PART_NAMES: readonly PartName[] = ['body', 'span', 'post', 'water'];

/** Templates of every feature kind, indexed by kind number, then detail (0 near, 1 mid, 2 far), then variant. */
export type TemplateSet = readonly (readonly (readonly VariantTemplate[])[])[];

/** An affine transform: the images of the local x, y and z axes and the translation, 12 numbers. */
export type Affine = Float64Array;

export const newAffine = (): Affine => new Float64Array(12);

const WHITE: readonly number[] = [1, 1, 1];

/**
 * Appends transformed copies of template parts to one merged, vertex-coloured triangle list. The colour's fourth byte
 * is the vertex's `surfaceByte` for the prop shader. Water surfaces go to a list of their own (positions only).
 */
export class MeshWriter {
  public readonly pos: number[] = [];
  public readonly nor: number[] = [];
  public readonly col: number[] = [];
  public readonly water: number[] = [];
  private readonly n = new Float64Array(9);

  /** Appends `part` transformed by `m`, colours multiplied by `tint` and, per channel, by `paint` (linear rgb). */
  public stamp(part: TemplatePart, m: Affine, tint: number, paint: readonly number[] = WHITE): void {
    this.normalMatrix(m);
    const { position: p, normal: q, color: c, surface } = part;
    const n = this.n;
    for (let v = 0; v < p.length / 3; v++) {
      const x = p[v * 3];
      const y = p[v * 3 + 1];
      const z = p[v * 3 + 2];
      this.pos.push(
        m[0] * x + m[3] * y + m[6] * z + m[9],
        m[1] * x + m[4] * y + m[7] * z + m[10],
        m[2] * x + m[5] * y + m[8] * z + m[11],
      );
      const a = q[v * 3];
      const b = q[v * 3 + 1];
      const d = q[v * 3 + 2];
      const nx = n[0] * a + n[3] * b + n[6] * d;
      const ny = n[1] * a + n[4] * b + n[7] * d;
      const nz = n[2] * a + n[5] * b + n[8] * d;
      const l = Math.hypot(nx, ny, nz) || 1;
      this.nor.push(nx / l, ny / l, nz / l);
      this.col.push(
        Math.min(255, Math.round(c[v * 3] * tint * paint[0])),
        Math.min(255, Math.round(c[v * 3 + 1] * tint * paint[1])),
        Math.min(255, Math.round(c[v * 3 + 2] * tint * paint[2])),
        surface ? surface[v] : 0,
      );
    }
  }

  /** Appends the triangles of a water surface transformed by `m`. */
  public flood({ position: p }: TemplatePart, m: Affine): void {
    for (let v = 0; v < p.length; v += 3) {
      this.water.push(
        m[0] * p[v] + m[3] * p[v + 1] + m[6] * p[v + 2] + m[9],
        m[1] * p[v] + m[4] * p[v + 1] + m[7] * p[v + 2] + m[10],
        m[2] * p[v] + m[5] * p[v + 1] + m[8] * p[v + 2] + m[11],
      );
    }
  }

  /** Inverse transpose of the linear part (up to scale), so normals stay perpendicular under shear and stretch. */
  private normalMatrix(m: Affine): void {
    const n = this.n;
    // columns of the cofactor matrix: cross products of the other two axes
    n[0] = m[4] * m[8] - m[5] * m[7];
    n[1] = m[5] * m[6] - m[3] * m[8];
    n[2] = m[3] * m[7] - m[4] * m[6];
    n[3] = m[7] * m[2] - m[8] * m[1];
    n[4] = m[8] * m[0] - m[6] * m[2];
    n[5] = m[6] * m[1] - m[7] * m[0];
    n[6] = m[1] * m[5] - m[2] * m[4];
    n[7] = m[2] * m[3] - m[0] * m[5];
    n[8] = m[0] * m[4] - m[1] * m[3];
    // a mirroring transform would flip normals; the placement rules never mirror, but keep them outward if one does
    const det = m[0] * n[0] + m[1] * n[1] + m[2] * n[2];
    if (det < 0) {
      for (let i = 0; i < 9; i++) {
        n[i] = -n[i];
      }
    }
  }
}
