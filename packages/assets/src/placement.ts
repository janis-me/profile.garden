// How a feature instance (worldgen kinds.ts) becomes transformed copies of its asset's template parts. The asset's
// look lives in the game's components; this table says only where its local frame goes:
// - point kinds: local +x faces the instance's direction, local origin on the ground (or on the given base height)
// - edge kinds: the `span` part's x from 0 to 1 runs from the start to the end of the edge, its y from 0 to 1 is the
//   instance height, its z is meters across; `post` parts stand at even steps along the edge
// Variant counts must match the components (the game checks that every variant has a template at startup).
import { type FeatureKindName, FLOWER_COLOURS, paintOf, STRIDE, VEGETABLE_KINDS } from '@profile-garden/worldgen';
import { RAMP_PROFILES, type RampProfile } from './ramps.ts';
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

/**
 * Physics shape of an instance, in the asset's frame and standing on its base; sizes are metres at scale 1.
 * - cylinder, box: scaled by the instance scale
 * - ball: centred `lift` above the base
 * - wall (edge kinds): a box along the edge, as high as the instance
 * - kerb (edge kinds): a wall that a character walks up and over, because its foot slopes out on every side
 * - basin: a round floor inside a wall, to climb into; `inside` is the radius of the wall's inner edge
 * - ramp: a row of wedges under a profile along local +x (ramps.ts); it does not scale
 */
export type Solid =
  | { shape: 'cylinder'; radius: number; height: number }
  | { shape: 'ball'; radius: number; lift: number }
  | { shape: 'box'; size: readonly [x: number, y: number, z: number] }
  | { shape: 'wall' | 'kerb'; thickness: number }
  | { shape: 'basin'; radius: number; inside: number; floor: number; height: number }
  | { shape: 'ramp'; profile: RampProfile };

export interface Placement {
  rule: PointRule | EdgeRule;
  /** Number of template variants the asset component draws. */
  variants: number;
  /** Template variant of an instance. */
  variantOf: (variant: number) => number;
  /** Brightness variation by up to +-amount/2 (0: none). */
  shade: number;
  /** Large enough to be drawn in far tiles, where a metre is less than a pixel. */
  far?: true;
  /** What the player bumps into near them; absent: they walk through it (plants, ponds). */
  solid?: (variant: number) => readonly Solid[];
}

const point = (base: PointRule['base'], variants = 1, shade = 0.25, ...solid: Solid[]): Placement => ({
  rule: { shape: 'point', base },
  variants,
  variantOf: v => v % variants,
  shade,
  ...(solid.length > 0 && { solid: () => solid }),
});

const cylinder = (radius: number, height: number): Solid => ({ shape: 'cylinder', radius, height });
const box = (x: number, y: number, z: number): Solid => ({ shape: 'box', size: [x, y, z] });
const wall = (thickness: number): Solid => ({ shape: 'wall', thickness });

/** worldgen marks field borders with these variants. */
const FIELD_HEDGE = 255;
const RETAINING_WALL = 1;
const FIELD_WALL = 2;

export const PLACEMENTS: Readonly<Record<FeatureKindName, Placement>> = {
  conifer: { ...point('ground', 2, 0.3, cylinder(0.32, 3)), far: true },
  broadleaf: { ...point('ground', 4, 0.25, cylinder(0.32, 3)), far: true },
  fruit_tree: { ...point('ground', 2, 0.2, cylinder(0.18, 3)), far: true },
  bush: point('ground', 3, 0.3, cylinder(0.75, 1.1)),
  rock: point('ground', 2, 0.25, { shape: 'ball', radius: 0.65, lift: 0.1 }),
  boulder: point('ground', 2, 0.25, { shape: 'ball', radius: 0.75, lift: 0.15 }),
  plot_anchor: point('given', 1, 0),
  lamp: point('ground', 1, 0, cylinder(0.12, 4)),
  bench: point('ground', 1, 0, box(0.6, 0.9, 2.2)),
  // the pool, and the column with the bowl on it, whose falling water is in the way too
  fountain: point(
    'given',
    1,
    0,
    { shape: 'basin', radius: 3.2, inside: 2.8, floor: 0.2, height: 0.6 },
    cylinder(1, 2.7),
  ),
  pond: { rule: { shape: 'point', base: 'given', stretch: true }, variants: 1, variantOf: () => 0, shade: 0 },
  barn: { ...point('ground', 1, 0.15, box(14, 6, 9)), far: true },
  shed: { ...point('ground', 1, 0.2, box(3.2, 2.4, 2.4)), far: true },
  // flower colours and vegetable kinds are the variant itself (features/gardens.ts in worldgen)
  flowers: point('ground', FLOWER_COLOURS, 0.2),
  table: point('ground', 3, 0, box(2.5, 0.7, 1.2)),
  birdbath: point('ground', 1, 0.1, cylinder(0.35, 0.8)),
  screen: point('ground', 1, 0, box(0.6, 1.9, 2.1)),
  ramp: {
    ...point('ground', Object.keys(RAMP_PROFILES).length, 0),
    solid: v => [{ shape: 'ramp', profile: RAMP_PROFILES[v] }],
  },
  reeds: point('ground', 2, 0.2),
  flower_row: {
    rule: { shape: 'edge', follow: () => false, postSpacing: 0.45 },
    variants: FLOWER_COLOURS,
    variantOf: v => v % FLOWER_COLOURS,
    shade: 0.2,
  },
  veg_row: {
    rule: { shape: 'edge', follow: () => false, postSpacing: 0.55 },
    variants: VEGETABLE_KINDS,
    variantOf: v => v % VEGETABLE_KINDS,
    shade: 0.2,
  },
  fence: {
    rule: { shape: 'edge', follow: () => false, postSpacing: 3.7 },
    variants: 2,
    // a third of the fences are painted white; fences a player painted (negative variants) start from white too
    variantOf: v => (v < 0 || v % 3 === 0 ? 1 : 0),
    shade: 0.2,
    solid: () => [wall(0.18)],
  },
  hedge: {
    rule: { shape: 'edge', follow: v => v === FIELD_HEDGE, postSpacing: 0 },
    variants: 2,
    variantOf: v => (v === FIELD_HEDGE ? 1 : 0),
    shade: 0.15,
    solid: v => [wall(v === FIELD_HEDGE ? 1.4 : 0.7)],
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
    // Retaining walls run along the whole edge of a terrace, across its gate too. The step is about half a metre
    // everywhere, so a kerb is the way in and out.
    solid: v => (v === RETAINING_WALL ? [{ shape: 'kerb', thickness: 0.6 }] : [wall(v === FIELD_WALL ? 0.7 : 0.44)]),
  },
};

const m = newAffine();
const WHITE: readonly number[] = [1, 1, 1];
const painted = [1, 1, 1];

/** sRGB channel (0-255) to linear (0-1); template colours are linear. */
const linear = (c: number): number => {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};

/** Per-channel factors that turn a white template into the sRGB colour 0xRRGGBB. The result is reused. */
function paintFactors(rgb: number): readonly number[] {
  painted[0] = linear((rgb >> 16) & 255);
  painted[1] = linear((rgb >> 8) & 255);
  painted[2] = linear(rgb & 255);
  return painted;
}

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
  const rgb = paintOf(i.variant);
  const tint = rgb < 0 ? 1 + placement.shade * ((i.variant & 255) / 255 - 0.5) : 1;
  const paint = rgb < 0 ? WHITE : paintFactors(rgb);
  const { rule } = placement;
  if (rule.shape === 'point') {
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
    if (t.body) {
      out.stamp(t.body, m, tint, paint);
    }
    if (t.water) {
      out.flood(t.water, m);
    }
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
    out.stamp(t.span, m, tint, paint);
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
      out.stamp(t.post, m, tint, paint);
    }
  }
}

/**
 * Appends all instances of a chunk (world coordinates, worldgen layout) to the writer, in chunk-local coordinates. A kind
 * without a placement is left out.
 */
export function stampFeatures(
  out: MeshWriter,
  templates: TemplateSet,
  placements: readonly (Placement | null)[],
  inst: Float32Array,
  originX: number,
  originZ: number,
  detail: number,
  ground: Ground,
): number {
  const before = out.pos.length + out.water.length;
  const it: Instance = { x: 0, y: 0, z: 0, ax: 0, az: 0, scale: 0, variant: 0 };
  for (let k = 0; k < inst.length; k += STRIDE) {
    const placement = placements[inst[k]];
    if (!placement) {
      continue;
    }
    it.x = inst[k + 1] - originX;
    it.y = inst[k + 2];
    it.z = inst[k + 3] - originZ;
    it.ax = inst[k + 4];
    it.az = inst[k + 5];
    it.scale = inst[k + 6];
    it.variant = inst[k + 7];
    stampInstance(out, templates, inst[k], placement, it, ground, detail);
  }
  return (out.pos.length + out.water.length - before) / 9;
}
