// Customized plots: what players chose for their plot (garden.profile.plot records), as an explicit worldgen input.
// The game turns records into this resolved form (directions as vectors, kinds as feature kinds), so worldgen stays a
// pure function of (seed, macro raster, chunk file, custom plots) and needs no trigonometry. A customized plot
// replaces the generated garden (gardens.ts): its ground is one surface and its props are exactly the listed ones.
// With no customized plots, worldgen output does not change.

export interface CustomPlot {
  /** Surface (SURF) of the whole pad. */
  readonly ground: number;
  /** Border feature kind (K.FENCE, K.HEDGE or K.WALL), or -1 for none. */
  readonly border: number;
  readonly borderHeight: number;
  readonly borderVariant: number;
  /**
   * Props, CUSTOM_STRIDE numbers each: feature kind, x, y (plot frame units, core PLOT_UNITS), a direction in the plot
   * frame (dx, dy), scale, variant. A point kind faces the direction (any length); an edge kind (a row of flowers or
   * vegetables) runs from (x, y) to (x + dx, y + dy), and its scale is its height.
   */
  readonly props: readonly number[];
}

export const CUSTOM_STRIDE = 7;

/** Customized plots by cell key. */
export type CustomPlots = ReadonlyMap<number, CustomPlot>;

/** Map key of a cell; cell coordinates stay within +-2^20. */
export const cellKey = (cx: number, cz: number): number => (cx + 1048576) * 2097152 + (cz + 1048576);

/**
 * Variant of a feature painted in an sRGB colour (0xRRGGBB). Painted variants are negative, so they never collide
 * with generated ones; float32 holds them exactly.
 */
export const paintedVariant = (rgb: number): number => -1 - rgb;

/** The sRGB colour of a painted variant, or -1 if the variant is not painted. */
export const paintOf = (variant: number): number => (variant < 0 ? -1 - variant : -1);
