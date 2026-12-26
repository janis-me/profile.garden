// Raster helpers for the bake. The bake runs once in Node and its outputs are data, so it is not bound to worldgen's
// determinism subset; it still avoids engine-approximated functions where a result is baked.

/** A row-major grid of cells of `cell` meters, lower corner at (originX, originZ). */
export interface Grid {
  readonly width: number;
  readonly height: number;
  readonly cell: number;
  readonly originX: number;
  readonly originZ: number;
}

/** Sets every cell whose square overlaps the rectangle to `value` (and `label`, if given). */
export function fillRect(
  grid: Grid,
  values: Float64Array,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  value: number,
  labels?: Int32Array,
  label = 0,
): void {
  const i0 = Math.max(0, Math.floor((x0 - grid.originX) / grid.cell));
  const i1 = Math.min(grid.width - 1, Math.floor((x1 - grid.originX) / grid.cell));
  const j0 = Math.max(0, Math.floor((z0 - grid.originZ) / grid.cell));
  const j1 = Math.min(grid.height - 1, Math.floor((z1 - grid.originZ) / grid.cell));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      values[j * grid.width + i] = value;
      if (labels) {
        labels[j * grid.width + i] = label;
      }
    }
  }
}

/**
 * Two-pass 3 x 3 chamfer distance transform in place: cells hold 0 at seeds and Infinity elsewhere on input, the
 * distance in meters on output. With `labels`, each cell also takes the label of its nearest seed (a discrete Voronoi
 * diagram).
 */
export function chamfer(grid: Grid, d: Float64Array, labels?: Int32Array): void {
  const { width: w, height: h, cell } = grid;
  const diag = cell * Math.SQRT2;
  // neighbours already visited in each pass: [di, dj, cost]
  const forward = [
    [-1, 0, cell],
    [0, -1, cell],
    [-1, -1, diag],
    [1, -1, diag],
  ] as const;
  const backward = [
    [1, 0, cell],
    [0, 1, cell],
    [1, 1, diag],
    [-1, 1, diag],
  ] as const;
  const visit = (i: number, j: number, offsets: typeof forward | typeof backward) => {
    const k = j * w + i;
    for (const [di, dj, cost] of offsets) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= w || nj >= h) {
        continue;
      }
      const n = nj * w + ni;
      if (d[n] + cost < d[k]) {
        d[k] = d[n] + cost;
        if (labels) {
          labels[k] = labels[n];
        }
      }
    }
  };
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      visit(i, j, forward);
    }
  }
  for (let j = h - 1; j >= 0; j--) {
    for (let i = w - 1; i >= 0; i--) {
      visit(i, j, backward);
    }
  }
}

/** The cells that are connected to the border of the grid through open cells, as 0 or 1. */
export function floodFromBorder(grid: Grid, open: (k: number) => boolean): Uint8Array {
  const { width: w, height: h } = grid;
  const flooded = new Uint8Array(w * h);
  const stack: number[] = [];
  const visit = (i: number, j: number) => {
    const k = j * w + i;
    if (i >= 0 && j >= 0 && i < w && j < h && !flooded[k] && open(k)) {
      flooded[k] = 1;
      stack.push(k);
    }
  };
  for (let i = 0; i < w; i++) {
    visit(i, 0);
    visit(i, h - 1);
  }
  for (let j = 0; j < h; j++) {
    visit(0, j);
    visit(w - 1, j);
  }
  for (let k = stack.pop(); k !== undefined; k = stack.pop()) {
    const i = k % w;
    const j = (k - i) / w;
    visit(i - 1, j);
    visit(i + 1, j);
    visit(i, j - 1);
    visit(i, j + 1);
  }
  return flooded;
}

/** Separable box blur with clamped edges, radius r cells. */
export function boxBlur(grid: Grid, src: Float64Array, r: number): Float64Array<ArrayBuffer> {
  const { width: w, height: h } = grid;
  const tmp = new Float64Array(src.length);
  const out = new Float64Array(src.length);
  const k = 2 * r + 1;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let t = -r; t <= r; t++) {
        s += src[j * w + Math.min(w - 1, Math.max(0, i + t))];
      }
      tmp[j * w + i] = s / k;
    }
  }
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let t = -r; t <= r; t++) {
        s += tmp[Math.min(h - 1, Math.max(0, j + t)) * w + i];
      }
      out[j * w + i] = s / k;
    }
  }
  return out;
}

export const smoothstep = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
