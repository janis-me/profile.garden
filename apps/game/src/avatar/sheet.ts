// A character's sprite sheet as pixels: a grid of frames, one row per direction the character faces, one column per
// step of the walk (the common format of rpg.actor and RPG Maker: 3 columns x 4 rows).

/** One view of one frame, RGBA, row 0 at the top. */
export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export interface SheetLayout {
  columns: number;
  rows: number;
  /** Row of each view: towards the viewer, to the viewer's left, to the right, away. */
  directions: { down: number; left: number; right: number; up: number };
  /** Columns in playing order for walking. */
  order: readonly number[];
  /** Column shown while standing. */
  idle: number;
  /** Milliseconds per column. */
  speed: number;
}

/** The common row order; sheets with more rows add other poses below. */
const DIRECTIONS = { down: 0, left: 1, right: 2, up: 3 };

/** The layout of a sheet with this many columns and rows. Three columns are step, stand, step; other counts a cycle. */
export function sheetLayout(columns: number, rows: number, speed: number): SheetLayout {
  const cycle = columns === 3 ? { order: [0, 1, 2, 1], idle: 1 } : { order: [...Array(columns).keys()], idle: 0 };
  return { columns, rows, directions: DIRECTIONS, speed, ...cycle };
}

/** Which leg is in front in a column of the sheet: 1 the character's left, -1 the right, 0 neither. */
export function strideOf(layout: SheetLayout, column: number): -1 | 0 | 1 {
  if (column === layout.idle) {
    return 0;
  }
  return column < layout.columns / 2 ? 1 : -1;
}

/** The four views of one step of the walk. */
export interface Views {
  front: Frame;
  left: Frame;
  right: Frame;
  back: Frame;
}

/** Frames larger than this are drawn finer than a character needs (and would make very heavy meshes); they shrink. */
const MAX_FRAME = 64;
const ALPHA_CUT = 128;

/** Cuts a frame out of the sheet at `step` source pixels per frame pixel (nearest sample from the middle of each). */
function cut(sheet: Frame, x0: number, y0: number, w: number, h: number, step: number): Frame {
  const width = Math.max(1, Math.floor(w / step));
  const height = Math.max(1, Math.floor(h / step));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = x0 + Math.min(w - 1, Math.floor((x + 0.5) * step));
      const sy = y0 + Math.min(h - 1, Math.floor((y + 0.5) * step));
      const from = (sy * sheet.width + sx) * 4;
      if ((sheet.data[from + 3] ?? 0) >= ALPHA_CUT) {
        data.set(sheet.data.subarray(from, from + 3), (y * width + x) * 4);
        data[(y * width + x) * 4 + 3] = 255;
      }
    }
  }
  return { width, height, data };
}

/** The four views of every column of a sheet. */
export function sheetViews(sheet: Frame, layout: SheetLayout): Views[] {
  const w = Math.floor(sheet.width / layout.columns);
  const h = Math.floor(sheet.height / layout.rows);
  const step = Math.max(1, Math.max(w, h) / MAX_FRAME);
  const at = (column: number, row: number) => cut(sheet, column * w, Math.min(row, layout.rows - 1) * h, w, h, step);
  return Array.from({ length: layout.columns }, (_, c) => ({
    front: at(c, layout.directions.down),
    left: at(c, layout.directions.left),
    right: at(c, layout.directions.right),
    back: at(c, layout.directions.up),
  }));
}
