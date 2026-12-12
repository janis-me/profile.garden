// How a feature instance (worldgen kinds.ts) becomes transformed copies of its asset's template parts. The asset's
// look lives in the game's components; this table says only where its local frame goes:
// - point kinds: local +x faces the instance's direction, local origin on the ground (or on the given base height)
// - edge kinds: the `span` part's x from 0 to 1 runs from the start to the end of the edge, its y from 0 to 1 is the
//   instance height, its z is meters across; `post` parts stand at even steps along the edge
// Variant counts must match the components (the game checks that every variant has a template at startup).
import { type FeatureKindName, STRIDE } from '@profile-garden/worldgen';
import { type Affine, type MeshWriter, newAffine, type TemplateSet } from './template.ts';

/** One feature instance in chunk-local coordinates. */
export interface Instance {
  x: number;
  y: number;
  z: number;
  ax: number;
  az: number;
  scale: number;
  variant: number;
}

export type Ground = (x: number, z: number) => number;

interface PointRule {
  shape: 'point';
  /** Base height: rendered ground under the instance, or the instance's own y (pads, squares, ponds). */
  base: 'ground' | 'given';
  /** Pond: x and z radii come from the direction vector, no rotation. */
  stretch?: boolean;
}

interface EdgeRule {
  shape: 'edge';
  /** Whether both ends follow the rendered ground (field borders) or sit at the instance's y (plots, terraces). */
  follow: (variant: number) => boolean;
  /** Distance between posts (m), 0 for none. */
  postSpacing: number;
}

export interface Placement {
  rule: PointRule | EdgeRule;
  /** Number of template variants the asset component draws. */
  variants: number;
  /** Template variant of an instance. */
  variantOf: (variant: number) => number;
  /** Brightness variation by up to +-amount/2 (0: none). */
  shade: number;
}

const point = (base: PointRule['base'], variants = 1, shade = 0.25): Placement => ({
  rule: { shape: 'point', base },
  variants,
  variantOf: v => v % variants,
  shade,
});

/** worldgen marks field borders with these variants. */
const FIELD_HEDGE = 255;
const RETAINING_WALL = 1;
const FIELD_WALL = 2;

export const PLACEMENTS: Readonly<Record<FeatureKindName, Placement>> = {
  conifer: point('ground', 2, 0.3),
  broadleaf: point('ground', 4),
  fruit_tree: point('ground', 2, 0.2),
  bush: point('ground', 3, 0.3),
  rock: point('ground', 2),
  boulder: point('ground', 2),
  sign: point('given', 1, 0),
  lamp: point('ground', 1, 0),
  bench: point('ground', 1, 0),
  fountain: point('given', 1, 0),
  pond: { rule: { shape: 'point', base: 'given', stretch: true }, variants: 1, variantOf: () => 0, shade: 0 },
  barn: point('ground', 1, 0.15),
  shed: point('ground', 1, 0.2),
  fence: {
    rule: { shape: 'edge', follow: () => false, postSpacing: 3.7 },
    variants: 2,
    // a third of the fences are painted white
    variantOf: v => (v % 3 === 0 ? 1 : 0),
    shade: 0.2,
  },
  hedge: {
    rule: { shape: 'edge', follow: v => v === FIELD_HEDGE, postSpacing: 0 },
    variants: 2,
    variantOf: v => (v === FIELD_HEDGE ? 1 : 0),
    shade: 0.15,
  },
  wall: {
    rule: { shape: 'edge', follow: v => v === FIELD_WALL, postSpacing: 0 },
    variants: 3,
    variantOf: v => {
      if (v === RETAINING_WALL) {
        return 1;
      }
      return v === FIELD_WALL ? 2 : 0;
    },
    shade: 0.1,
  },
};

const m = newAffine();

function set(a: Affine, ex: readonly number[], ey: readonly number[], ez: readonly number[], t: readonly number[]) {
  a.set(ex, 0);
  a.set(ey, 3);
  a.set(ez, 6);
  a.set(t, 9);
}

/** Appends the parts of one instance to the writer. */
export function stampInstance(
  out: MeshWriter,
  templates: TemplateSet,
  kind: number,
  placement: Placement,
  i: Instance,
  ground: Ground,
  detail: number,
): void {
  const t = templates[kind]?.[detail]?.[placement.variantOf(i.variant)];
  if (!t) {
    return;
  }
  const tint = 1 + placement.shade * ((i.variant & 255) / 255 - 0.5);
  const { rule } = placement;
  if (rule.shape === 'point') {
    if (!t.body) {
      return;
    }
    const y = rule.base === 'ground' ? ground(i.x, i.z) : i.y;
    if (rule.stretch) {
      set(m, [Math.abs(i.ax), 0, 0], [0, 1, 0], [0, 0, Math.abs(i.az)], [i.x, y, i.z]);
    } else {
      const l = Math.hypot(i.ax, i.az) || 1;
      const fx = i.ax / l;
      const fz = i.az / l;
      const s = i.scale;
      set(m, [fx * s, 0, fz * s], [0, s, 0], [-fz * s, 0, fx * s], [i.x, y, i.z]);
    }
    out.stamp(t.body, m, tint);
    return;
  }
  const bx = i.x + i.ax;
  const bz = i.z + i.az;
  const follow = rule.follow(i.variant);
  const ya = follow ? ground(i.x, i.z) : i.y;
  const yb = follow ? ground(bx, bz) : i.y;
  const len = Math.hypot(i.ax, i.az) || 1;
  const px = -i.az / len;
  const pz = i.ax / len;
  if (t.span) {
    set(m, [i.ax, yb - ya, i.az], [0, i.scale, 0], [px, 0, pz], [i.x, ya, i.z]);
    out.stamp(t.span, m, tint);
  }
  if (t.post && rule.postSpacing > 0) {
    const steps = Math.max(1, Math.round(len / rule.postSpacing));
    for (let k = 0; k <= steps; k++) {
      const f = k / steps;
      set(
        m,
        [i.ax / len, 0, i.az / len],
        [0, i.scale, 0],
        [px, 0, pz],
        [i.x + i.ax * f, ya + (yb - ya) * f, i.z + i.az * f],
      );
      out.stamp(t.post, m, tint);
    }
  }
}

/** Appends all instances of a chunk (world coordinates, worldgen layout) to the writer, in chunk-local coordinates. */
export function stampFeatures(
  out: MeshWriter,
  templates: TemplateSet,
  placements: readonly Placement[],
  inst: Float32Array,
  originX: number,
  originZ: number,
  detail: number,
  ground: Ground,
): number {
  const before = out.pos.length;
  const it: Instance = { x: 0, y: 0, z: 0, ax: 0, az: 0, scale: 0, variant: 0 };
  for (let k = 0; k < inst.length; k += STRIDE) {
    it.x = inst[k + 1] - originX;
    it.y = inst[k + 2];
    it.z = inst[k + 3] - originZ;
    it.ax = inst[k + 4];
    it.az = inst[k + 5];
    it.scale = inst[k + 6];
    it.variant = inst[k + 7];
    stampInstance(out, templates, inst[k], placements[inst[k]], it, ground, detail);
  }
  return (out.pos.length - before) / 9;
}
