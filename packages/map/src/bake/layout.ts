// Where everything is: plot positions in world space, the world bounds, and the grid of blocks with their plot masks.
import {
  AXIS_X,
  AXIS_Z,
  blockOfCellX,
  blockOfCellZ,
  cellBit,
  cellToWorld,
  DATA_CHUNK,
  locate,
  newLocated,
  type P2,
} from '@profile-garden/core';

/** Open land around the outermost plots (m). */
const MARGIN = 1500;
/** Blocks this far outside the bounds still get a cell in the block grid (m), for heights near the edge. */
const BLOCK_MARGIN = 100;

export interface Bounds {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

/** All blocks whose coordinates fall in a rectangle of block coordinates, row major. */
export interface BlockGrid {
  bx0: number;
  bz0: number;
  width: number;
  height: number;
  /** Plot mask per block (cellBit); 0 for blocks without plots. */
  mask: Uint8Array;
}

export const blockIndex = (g: BlockGrid, bx: number, bz: number): number => {
  const i = bx - g.bx0;
  const j = bz - g.bz0;
  return i < 0 || j < 0 || i >= g.width || j >= g.height ? -1 : j * g.width + i;
};

export interface Layout {
  /** World position of every plot's cell centre, x and z interleaved. */
  plotWorld: Float64Array;
  bounds: Bounds;
  blocks: BlockGrid;
}

export function layout(seed: number, cells: Int32Array): Layout {
  const n = cells.length / 2;
  if (n === 0) {
    throw new Error('no plots to bake');
  }
  const plotWorld = new Float64Array(n * 2);
  const p: P2 = { x: 0, z: 0 };
  let minX = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < n; i++) {
    cellToWorld(seed, cells[i * 2], cells[i * 2 + 1], p);
    plotWorld[i * 2] = p.x;
    plotWorld[i * 2 + 1] = p.z;
    minX = Math.min(minX, p.x);
    minZ = Math.min(minZ, p.z);
    maxX = Math.max(maxX, p.x);
    maxZ = Math.max(maxZ, p.z);
  }
  const bounds = {
    minX: Math.floor((minX - MARGIN) / DATA_CHUNK) * DATA_CHUNK,
    minZ: Math.floor((minZ - MARGIN) / DATA_CHUNK) * DATA_CHUNK,
    maxX: Math.ceil((maxX + MARGIN) / DATA_CHUNK) * DATA_CHUNK,
    maxZ: Math.ceil((maxZ + MARGIN) / DATA_CHUNK) * DATA_CHUNK,
  };
  // The warp moves lattice and world by under 13 m, well inside BLOCK_MARGIN.
  const loc = newLocated();
  const bx0 = locate(AXIS_X, bounds.minX - BLOCK_MARGIN, loc).block;
  const bx1 = locate(AXIS_X, bounds.maxX + BLOCK_MARGIN, loc).block;
  const bz0 = locate(AXIS_Z, bounds.minZ - BLOCK_MARGIN, loc).block;
  const bz1 = locate(AXIS_Z, bounds.maxZ + BLOCK_MARGIN, loc).block;
  const blocks: BlockGrid = {
    bx0,
    bz0,
    width: bx1 - bx0 + 1,
    height: bz1 - bz0 + 1,
    mask: new Uint8Array((bx1 - bx0 + 1) * (bz1 - bz0 + 1)),
  };
  for (let i = 0; i < n; i++) {
    const cx = cells[i * 2];
    const cz = cells[i * 2 + 1];
    const k = blockIndex(blocks, blockOfCellX(cx), blockOfCellZ(cz));
    if (k < 0) {
      throw new Error(`plot cell ${cx},${cz} outside the block grid`);
    }
    blocks.mask[k] |= 1 << cellBit(cx, cz);
  }
  return { plotWorld, bounds, blocks };
}
