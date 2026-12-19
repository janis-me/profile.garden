/**
 * World geometry shared by the bake, worldgen and the game. All lengths are meters.
 *
 * Placement (contract E) gives every account an integer cell. Cells map to an unwarped "lattice space": blocks of
 * BLOCK_X x BLOCK_Z cells (two plots deep, so every plot fronts a street) separated by gaps, and the gap after each
 * block has a street kind from a periodic table. World space is the lattice bent by a smooth warp of at most WARP_AMP
 * per axis. Data chunks, render chunks and the macro raster are plain world-space squares; they do not align with
 * blocks.
 *
 * Everything here is part of worldgen's determinism contract: only `+ - * /`, `sqrt`, the floor family, `fround` and
 * `imul`.
 */
import { hash01, hash32 } from './hash.ts';

export const WORLD_SPEC_VERSION = 2;

/** Side of one plot cell. */
export const CELL = 16;
/** Cells per block along x and z. */
export const BLOCK_X = 4;
export const BLOCK_Z = 2;
/** Size of the pad that holds one block of plots. */
export const PAD_X = CELL * BLOCK_X;
export const PAD_Z = CELL * BLOCK_Z;

/** A data chunk is one file of the snapshot. */
export const DATA_CHUNK = 288;
/** A render chunk is one mesh in the game. */
export const RENDER_CHUNK = 72;
/** Cell of the coarse global raster (macro.bin). */
export const MACRO_CELL = 72;

/** The lattice warp: smooth value noise on a WARP_CELL grid, displacing by at most WARP_AMP per axis. */
export const WARP_AMP = 9;
export const WARP_CELL = 240;

export const ROAD_HALF_WIDTH = 3;
export const ROAD_FALLOFF = 10;

/**
 * A height sample reads lattice data within LATTICE_READ of its warped point (one block pitch plus a cell, for
 * terraces, street surfaces and the city fade) and roads within ROAD_HALF_WIDTH + ROAD_FALLOFF. The warp moves the
 * lattice point by at most WARP_AMP * sqrt(2) < 1.5 * WARP_AMP.
 */
export const LATTICE_READ = 100;
export const LOCALITY_RADIUS = Math.max(LATTICE_READ + WARP_AMP * 1.5, ROAD_HALF_WIDTH + ROAD_FALLOFF);
/** Each data chunk file holds every block row whose lattice rectangle lies within this distance of its bounds. */
export const CHUNK_RING = LATTICE_READ + 2 * WARP_AMP * 1.5;

/** Global water plane. The bake keeps city ground above it. */
export const WATER_LEVEL = 20;
/** Blocks with at least this many plots get full streets; sparser blocks are homesteads. */
export const DENSE_BLOCK = 3;

// ---- street kinds ----

/**
 * A kind of gap between blocks. width: the gap between pads; paved: the surfaced strip in its middle; surface: the
 * ground of that strip; trees, lamps: spacing of street furniture (0 = none); rank: which kind wins at a crossing.
 */
export interface StreetKind {
  readonly name: string;
  readonly width: number;
  readonly paved: number;
  readonly surface: 'path' | 'dirt';
  readonly trees: number;
  readonly lamps: number;
  readonly rank: number;
}

export const STREET = { FOOTPATH: 0, LANE: 1, STREET: 2, MAIN: 3, TRACK: 4 } as const;

export const STREET_KINDS: readonly StreetKind[] = [
  { name: 'footpath', width: 5, paved: 1.8, surface: 'dirt', trees: 0, lamps: 0, rank: 0 },
  { name: 'lane', width: 6, paved: 3.5, surface: 'dirt', trees: 0, lamps: 0, rank: 1 },
  { name: 'street', width: 8, paved: 5.5, surface: 'path', trees: 0, lamps: 24, rank: 2 },
  { name: 'main', width: 14, paved: 8, surface: 'path', trees: 11, lamps: 22, rank: 3 },
  // Not in the gap tables: a street between sparse blocks only (city edge) is downgraded to this.
  { name: 'track', width: 0, paved: 2.6, surface: 'dirt', trees: 0, lamps: 0, rank: -1 },
];

export function streetKind(kind: number): StreetKind {
  return item(STREET_KINDS, kind);
}

// ---- lattice ----

/** One axis of the lattice: block size and the periodic table of gap kinds after each block. */
export interface LatticeAxis {
  readonly cells: number;
  readonly pad: number;
  readonly gaps: readonly number[];
  /** Block starts within one period. */
  readonly starts: readonly number[];
  /** Length of one period in lattice meters. */
  readonly period: number;
}

function latticeAxis(cells: number, gaps: readonly number[]): LatticeAxis {
  const pad = cells * CELL;
  const starts: number[] = [];
  let s = 0;
  for (const g of gaps) {
    starts.push(s);
    s += pad + streetKind(g).width;
  }
  return { cells, pad, gaps, starts, period: s };
}

const { FOOTPATH, LANE, MAIN } = STREET;
/** Along x the 4-cell blocks pair up into long rows with a footpath through the middle. */
export const AXIS_X = latticeAxis(BLOCK_X, [
  FOOTPATH,
  STREET.STREET,
  FOOTPATH,
  MAIN,
  FOOTPATH,
  STREET.STREET,
  FOOTPATH,
  LANE,
]);
/** Along z every gap is a street that plots front onto. */
export const AXIS_Z = latticeAxis(BLOCK_Z, [LANE, STREET.STREET, LANE, STREET.STREET, LANE, MAIN, LANE, STREET.STREET]);

/** Mean lattice meters per cell. Placement uses them to keep the arrangement's proportions in meters. */
export const CELL_PITCH_X = AXIS_X.period / (AXIS_X.gaps.length * BLOCK_X);
export const CELL_PITCH_Z = AXIS_Z.period / (AXIS_Z.gaps.length * BLOCK_Z);

const mod = (b: number, n: number): number => b - Math.floor(b / n) * n;

/** Lattice position of the start of block b. */
export function blockStart(a: LatticeAxis, b: number): number {
  const n = a.gaps.length;
  const q = Math.floor(b / n);
  return q * a.period + item(a.starts, b - q * n);
}

/** Street kind of the gap after block b. */
export const gapKind = (a: LatticeAxis, b: number): number => item(a.gaps, mod(b, a.gaps.length));
export const gapWidth = (a: LatticeAxis, b: number): number => streetKind(gapKind(a, b)).width;

/** Lattice position of the start of cell c. */
export function cellStart(a: LatticeAxis, c: number): number {
  const b = Math.floor(c / a.cells);
  return blockStart(a, b) + (c - b * a.cells) * CELL;
}

/** Where a lattice coordinate falls: its block, the offset from the block start, and whether that is on the pad. */
export interface Located {
  block: number;
  /** Offset from the block start; below `pad` it is on the pad, otherwise in the gap after the block. */
  off: number;
  inPad: boolean;
}

export const newLocated = (): Located => ({ block: 0, off: 0, inPad: false });

export function locate(a: LatticeAxis, p: number, out: Located): Located {
  const n = a.gaps.length;
  const q = Math.floor(p / a.period);
  const r = p - q * a.period;
  let i = n - 1;
  while (i > 0 && item(a.starts, i) > r) {
    i--;
  }
  out.block = q * n + i;
  out.off = r - item(a.starts, i);
  out.inPad = out.off < a.pad;
  return out;
}

export const blockOfCellX = (cx: number): number => Math.floor(cx / BLOCK_X);
export const blockOfCellZ = (cz: number): number => Math.floor(cz / BLOCK_Z);
/** Block pad centres in lattice space. */
export const blockCenterX = (bx: number): number => blockStart(AXIS_X, bx) + PAD_X / 2;
export const blockCenterZ = (bz: number): number => blockStart(AXIS_Z, bz) + PAD_Z / 2;
/** Cell centres in lattice space. */
export const cellCenterX = (cx: number): number => cellStart(AXIS_X, cx) + CELL / 2;
export const cellCenterZ = (cz: number): number => cellStart(AXIS_Z, cz) + CELL / 2;
/** Bit of a cell in a block's plot mask: (cx mod BLOCK_X) + BLOCK_X * (cz mod BLOCK_Z). */
export const cellBit = (cx: number, cz: number): number => mod(cx, BLOCK_X) + BLOCK_X * mod(cz, BLOCK_Z);

// ---- warp ----

/** A point in the ground plane, world or lattice space. */
export interface P2 {
  x: number;
  z: number;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
const WARP_SALT_X = 901;
const WARP_SALT_Z = 902;

/** Value noise in [-1, 1] on the WARP_CELL grid, smoothstep interpolation (C1). */
function warpNoise(seed: number, x: number, z: number, salt: number): number {
  const gx = x / WARP_CELL;
  const gz = z / WARP_CELL;
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  const fx = smooth(gx - i);
  const fz = smooth(gz - j);
  const v = (a: number, b: number): number => hash01(hash32(seed, i + a, j + b, salt)) * 2 - 1;
  const v00 = v(0, 0);
  const v01 = v(0, 1);
  const t = v00 + (v(1, 0) - v00) * fx;
  const u = v01 + (v(1, 1) - v01) * fx;
  return t + (u - t) * fz;
}

/** World space to lattice space: p = w + D(w). */
export function toLattice(seed: number, x: number, z: number, out: P2): P2 {
  out.x = x + WARP_AMP * warpNoise(seed, x, z, WARP_SALT_X);
  out.z = z + WARP_AMP * warpNoise(seed, x, z, WARP_SALT_Z);
  return out;
}

/**
 * Lattice space to world space by fixed-point iteration of w = p - D(w). The warp's slope is at most
 * 1.5 * 2 * WARP_AMP / WARP_CELL (about 0.11), so 5 steps leave an error below 0.2 mm.
 */
const INVERSE_STEPS = 5;
const scratch: P2 = { x: 0, z: 0 };
export function toWorld(seed: number, px: number, pz: number, out: P2): P2 {
  let x = px;
  let z = pz;
  for (let k = 0; k < INVERSE_STEPS; k++) {
    toLattice(seed, x, z, scratch);
    x = px - (scratch.x - x);
    z = pz - (scratch.z - z);
  }
  out.x = x;
  out.z = z;
  return out;
}

/** How far in front of its plot (m) a visitor stands: outside the pad, on the street the plot fronts onto. */
const FRONT = 3;

/**
 * World position on the street in front of a plot. The south row of a block (cz mod BLOCK_Z = 0) fronts onto the
 * street at -z, the north row onto the street at +z.
 */
export function plotFront(seed: number, cx: number, cz: number, out: P2): P2 {
  const z0 = cellStart(AXIS_Z, cz);
  const pz = mod(cz, BLOCK_Z) === 0 ? z0 - FRONT : z0 + CELL + FRONT;
  return toWorld(seed, cellCenterX(cx), pz, out);
}

// ---- plot frame ----

/**
 * Units of the plot frame of `garden.profile.plot` records: x and y run from 0 to PLOT_UNITS across the whole cell.
 * The origin is the plot's front-left corner as seen from the street, x points to the right and y to the back. The
 * frame is rigid (no mirroring), so rotations keep their sense.
 */
export const PLOT_UNITS = 1000;

/**
 * Origin and axes of a cell's plot frame in lattice space: the frame point (x, y) is the lattice point
 * (ox + xx * x * s, oz + yz * y * s) with s = CELL / PLOT_UNITS.
 */
export interface PlotAxes {
  ox: number;
  oz: number;
  /** Lattice direction of the frame's x axis (only along lattice x). */
  xx: number;
  /** Lattice direction of the frame's y axis (only along lattice z). */
  yz: number;
}

export function plotAxes(cx: number, cz: number): PlotAxes {
  const x0 = cellStart(AXIS_X, cx);
  const z0 = cellStart(AXIS_Z, cz);
  // south row: the street is at -z, so a visitor looks towards +z and has +x on their left
  return mod(cz, BLOCK_Z) === 0 ? { ox: x0 + CELL, oz: z0, xx: -1, yz: 1 } : { ox: x0, oz: z0 + CELL, xx: 1, yz: -1 };
}

/** World position of the point (x, y) of a plot's frame. */
export function plotToWorld(seed: number, cx: number, cz: number, x: number, y: number, out: P2): P2 {
  const a = plotAxes(cx, cz);
  const s = CELL / PLOT_UNITS;
  return toWorld(seed, a.ox + a.xx * x * s, a.oz + a.yz * y * s, out);
}

/** Plot-frame coordinates (out.x, out.z = frame x, y) of a world point; outside the plot they leave 0..PLOT_UNITS. */
export function worldToPlot(seed: number, cx: number, cz: number, wx: number, wz: number, out: P2): P2 {
  const a = plotAxes(cx, cz);
  const p = toLattice(seed, wx, wz, out);
  const s = PLOT_UNITS / CELL;
  const x = (p.x - a.ox) * a.xx * s;
  const y = (p.z - a.oz) * a.yz * s;
  out.x = x;
  out.z = y;
  return out;
}

/** The cell whose pad contains a world point, or null on a street. Does not know whether the cell holds a plot. */
export function cellAt(seed: number, wx: number, wz: number): { cx: number; cz: number } | null {
  const p = toLattice(seed, wx, wz, { x: 0, z: 0 });
  const lx = locate(AXIS_X, p.x, newLocated());
  const lz = locate(AXIS_Z, p.z, newLocated());
  if (!(lx.inPad && lz.inPad)) {
    return null;
  }
  return { cx: lx.block * BLOCK_X + Math.floor(lx.off / CELL), cz: lz.block * BLOCK_Z + Math.floor(lz.off / CELL) };
}

/** World position of a cell centre. */
export const cellToWorld = (seed: number, cx: number, cz: number, out: P2): P2 =>
  toWorld(seed, cellCenterX(cx), cellCenterZ(cz), out);

// ---- chunks ----

export const chunkKey = (cx: number, cz: number): string => `${cx}_${cz}`;

/** Index into a table whose bounds are guaranteed by construction; throws instead of returning undefined. */
function item<T>(table: readonly T[], i: number): T {
  const v = table[i];
  if (v === undefined) {
    throw new RangeError(`index ${i} outside a table of ${table.length}`);
  }
  return v;
}
