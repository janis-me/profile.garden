// What players can choose for their plot: fence styles and colours, ground styles and decorations, each mapped to
// what worldgen and the asset templates already know. The names are the knownValues of the garden.profile.* lexicons.
import { K, SURF } from '@profile-garden/worldgen';

export interface FenceStyle {
  readonly id: string;
  readonly label: string;
  /** Feature kind of the border, or -1 for none. */
  readonly kind: number;
  readonly height: number;
  /** Whether the fence colour applies. */
  readonly painted: boolean;
}

/** The first style is the default: unknown and missing styles render as it. */
export const FENCE_STYLES: readonly FenceStyle[] = [
  { id: 'picket', label: 'Picket', kind: K.FENCE, height: 1.1, painted: true },
  { id: 'hedge', label: 'Hedge', kind: K.HEDGE, height: 1.05, painted: false },
  { id: 'wall', label: 'Wall', kind: K.WALL, height: 0.45, painted: false },
  { id: 'none', label: 'None', kind: -1, height: 0, painted: false },
];

/** Paint colours offered in the editor, as sRGB. Any colour in a record renders. */
export const FENCE_COLOURS: readonly { r: number; g: number; b: number }[] = [
  { r: 245, g: 242, b: 232 },
  { r: 196, g: 64, b: 52 },
  { r: 236, g: 178, b: 60 },
  { r: 104, g: 150, b: 92 },
  { r: 78, g: 118, b: 170 },
  { r: 150, g: 102, b: 168 },
  { r: 60, g: 60, b: 64 },
  { r: 232, g: 156, b: 170 },
];

export interface GroundStyle {
  readonly id: string;
  readonly label: string;
  readonly surface: number;
}

/** The first style is the default, as for fences. */
export const GROUND_STYLES: readonly GroundStyle[] = [
  { id: 'lawn', label: 'Lawn', surface: SURF.LAWN },
  { id: 'meadow', label: 'Meadow', surface: SURF.MEADOW },
  { id: 'gravel', label: 'Gravel', surface: SURF.GRAVEL },
  { id: 'paved', label: 'Paved', surface: SURF.PAVED },
  { id: 'sand', label: 'Sand', surface: SURF.SAND },
];

export interface Decoration {
  /** The `kind` of a garden.profile.item.decoration. */
  readonly id: string;
  readonly label: string;
  readonly kind: number;
  readonly scale: number;
  /** Grid cells it covers around its own: 0 for one cell, 1 for a 3 x 3 block (grid.ts). */
  readonly footprint: 0 | 1;
  /** Whether the variant varies with the position (tree shapes, flower colours); otherwise 0. */
  readonly varied: boolean;
}

const deco = (
  id: string,
  label: string,
  kind: number,
  scale: number,
  footprint: 0 | 1,
  varied = false,
): Decoration => ({
  id,
  label,
  kind,
  scale,
  footprint,
  varied,
});

export const DECORATIONS: readonly Decoration[] = [
  deco('broadleaf', 'Tree', K.BROADLEAF, 0.5, 1, true),
  deco('conifer', 'Conifer', K.CONIFER, 0.4, 0, true),
  deco('fruit-tree', 'Fruit tree', K.FRUIT_TREE, 0.85, 1, true),
  deco('bush', 'Bush', K.BUSH, 0.8, 0, true),
  deco('flowers', 'Flowers', K.FLOWERS, 1, 0, true),
  deco('rock', 'Rock', K.ROCK, 0.5, 0, true),
  deco('boulder', 'Boulder', K.BOULDER, 0.8, 0, true),
  deco('bench', 'Bench', K.BENCH, 1, 0),
  deco('table', 'Table', K.TABLE, 1, 1),
  deco('lamp', 'Lamp', K.LAMP, 0.7, 0),
  deco('birdbath', 'Birdbath', K.BIRDBATH, 1, 0),
  deco('fountain', 'Fountain', K.FOUNTAIN, 0.4, 1),
  deco('shed', 'Shed', K.SHED, 0.8, 1),
];

export const DECORATION_TYPE = 'garden.profile.item.decoration';

/** The kind of a placement's item, or null if the game does not know the item type or kind. */
export function itemKind(item: unknown): string | null {
  if (typeof item !== 'object' || item === null) {
    return null;
  }
  const { $type, kind } = item as { $type?: unknown; kind?: unknown };
  return $type === DECORATION_TYPE && typeof kind === 'string' && decorationById.has(kind) ? kind : null;
}

/** Template variant of a decoration at a plot position: varied kinds change with it, so a row of trees differs. */
export const variantAt = (d: Decoration, x: number, y: number): number => (d.varied ? (x * 7 + y * 13) & 255 : 0);

export const decorationById = new Map(DECORATIONS.map(d => [d.id, d]));
export const fenceStyle = (id: string | undefined): FenceStyle =>
  FENCE_STYLES.find(f => f.id === id) ?? FENCE_STYLES[0];
export const groundStyle = (id: string | undefined): GroundStyle =>
  GROUND_STYLES.find(g => g.id === id) ?? GROUND_STYLES[0];
