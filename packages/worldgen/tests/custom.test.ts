import {
  AXIS_X,
  AXIS_Z,
  CELL,
  cellStart,
  cellToWorld,
  encodeElev,
  type Macro,
  type P2,
  plotToWorld,
  RENDER_CHUNK,
  toWorld,
} from '@profile-garden/core';
import { describe, expect, it } from 'vitest';
import {
  type ChunkTerrainData,
  type CustomPlot,
  cellKey,
  chunkFeatures,
  createCtx,
  createWorld,
  K,
  newSample,
  paintedVariant,
  paintOf,
  STRIDE,
  SURF,
  sample,
} from '../src/index.ts';

const SEED = 20261209;

/** A flat city: every macro cell at the centre of a city. */
function flatMacro(): Macro {
  const width = 8;
  const height = 8;
  const n = width * height;
  return {
    width,
    height,
    cell: 64,
    originX: -256,
    originZ: -256,
    baseDm: new Uint16Array(n).fill(encodeElev(40)),
    dist: new Uint8Array(n),
    hill: new Uint8Array(n).fill(128),
    mtn: new Uint8Array(n),
  };
}

// block (0, 0) is all plots; cell (0, 0) is in its south row, cell (0, 1) in its north row
const data: ChunkTerrainData = { blocks: [[0, 0, 400, 0xff]], roads: [] };
const world = createWorld(SEED, flatMacro(), []);

const CUSTOM: CustomPlot = {
  ground: SURF.GRAVEL,
  border: -1,
  borderHeight: 0,
  borderVariant: 0,
  // a bench at the centre facing the street, a lamp at the front-left corner
  props: [K.BENCH, 500, 500, 0, -1, 1, 0, K.LAMP, 100, 100, 1, 0, 0.7, 0],
};

/** Features of the render chunk that owns cell (cx, cz), and the instances that stand in that cell. */
function cellFeatures(cx: number, cz: number, custom?: Map<number, CustomPlot>) {
  const centre = cellToWorld(SEED, cx, cz, { x: 0, z: 0 });
  const x0 = Math.floor(centre.x / RENDER_CHUNK) * RENDER_CHUNK;
  const z0 = Math.floor(centre.z / RENDER_CHUNK) * RENDER_CHUNK;
  const f = chunkFeatures(createCtx(world, data, undefined, custom), x0, z0, RENDER_CHUNK, () => 0);
  const inCell: number[][] = [];
  for (let k = 0; k < f.length; k += STRIDE) {
    if (Math.abs(f[k + 1] - centre.x) < 8 && Math.abs(f[k + 3] - centre.z) < 8) {
      inCell.push([...f.subarray(k, k + STRIDE)]);
    }
  }
  return { all: f, inCell };
}

describe('customized plots', () => {
  it('leave the world unchanged when there are none', () => {
    expect(cellFeatures(0, 0, new Map()).all).toEqual(cellFeatures(0, 0).all);
  });

  it('replace the generated garden and border with the chosen props', () => {
    for (const [cx, cz] of [
      [0, 0],
      [1, 1],
    ] as const) {
      const before = cellFeatures(cx, cz).inCell;
      expect(before.some(f => f[0] === K.FENCE || f[0] === K.HEDGE || f[0] === K.WALL)).toBe(true);
      const after = cellFeatures(cx, cz, new Map([[cellKey(cx, cz), CUSTOM]])).inCell;
      // only the plot anchor and the two props remain (the flat pad needs no retaining walls)
      expect(after.map(f => f[0]).sort((a, b) => a - b)).toEqual(
        [K.PLOT_ANCHOR, K.LAMP, K.BENCH].sort((a, b) => a - b),
      );
      const p: P2 = { x: 0, z: 0 };
      const bench = after.find(f => f[0] === K.BENCH) ?? [];
      plotToWorld(SEED, cx, cz, 500, 500, p);
      expect(bench[1]).toBeCloseTo(p.x, 3);
      expect(bench[3]).toBeCloseTo(p.z, 3);
      // facing the street: towards the frame's y = 0 edge
      const front: P2 = { x: 0, z: 0 };
      plotToWorld(SEED, cx, cz, 500, 0, front);
      const dot = (bench[4] ?? 0) * (front.x - p.x) + (bench[5] ?? 0) * (front.z - p.z);
      expect(dot).toBeGreaterThan(0);
      const lamp = after.find(f => f[0] === K.LAMP) ?? [];
      plotToWorld(SEED, cx, cz, 100, 100, p);
      expect(lamp[1]).toBeCloseTo(p.x, 3);
      expect(lamp[3]).toBeCloseTo(p.z, 3);
    }
  });

  it('put the plot anchor on the gate post on the lattice +x side, as high as the border', () => {
    const FENCED: CustomPlot = { ...CUSTOM, border: K.FENCE, borderHeight: 1.2 };
    // the gate is 1.5 m right of the centre of the front edge; the front edge is 0.6 m inside the cell
    for (const [cz, south] of [
      [0, true],
      [1, false],
    ] as const) {
      const z0 = cellStart(AXIS_Z, cz);
      const at = toWorld(SEED, cellStart(AXIS_X, 0) + CELL / 2 + 1.5, south ? z0 + 0.6 : z0 + CELL - 0.6, {
        x: 0,
        z: 0,
      });
      for (const [custom, height] of [
        [FENCED, 1.2],
        [CUSTOM, 0],
      ] as const) {
        const { inCell } = cellFeatures(0, cz, new Map([[cellKey(0, cz), custom]]));
        const anchor = inCell.find(f => f[0] === K.PLOT_ANCHOR) ?? [];
        expect(anchor[1]).toBeCloseTo(at.x, 3);
        expect(anchor[3]).toBeCloseTo(at.z, 3);
        expect(anchor[6]).toBeCloseTo(height, 5);
        // facing out of the plot, towards its street: -z for the south row, +z for the north row
        expect(Math.sign(anchor[5] ?? 0)).toBe(south ? -1 : 1);
      }
    }
  });

  it('draw an edge kind as a row from its position along its direction', () => {
    // a row of beans from the plot frame's (300, 400) to (700, 400), 1 m high
    const BEANS: CustomPlot = { ...CUSTOM, props: [K.VEG_ROW, 300, 400, 400, 0, 1, 2] };
    const { inCell } = cellFeatures(0, 0, new Map([[cellKey(0, 0), BEANS]]));
    const row = inCell.find(f => f[0] === K.VEG_ROW) ?? [];
    const a: P2 = { x: 0, z: 0 };
    const b: P2 = { x: 0, z: 0 };
    plotToWorld(SEED, 0, 0, 300, 400, a);
    plotToWorld(SEED, 0, 0, 700, 400, b);
    expect(row[1]).toBeCloseTo(a.x, 2);
    expect(row[3]).toBeCloseTo(a.z, 2);
    expect(row[4]).toBeCloseTo(b.x - a.x, 2);
    expect(row[5]).toBeCloseTo(b.z - a.z, 2);
    expect(row[6]).toBe(1);
    expect(row[7]).toBe(2);
  });

  it('paint their ground with the chosen surface', () => {
    const centre = cellToWorld(SEED, 0, 0, { x: 0, z: 0 });
    const s = sample(createCtx(world, data), centre.x, centre.z, newSample());
    expect(s.surf).toBe(SURF.LAWN);
    const custom = new Map([[cellKey(0, 0), CUSTOM]]);
    const c = sample(createCtx(world, data, undefined, custom), centre.x, centre.z, newSample());
    expect(c.surf).toBe(SURF.GRAVEL);
    expect(c.markCover).toBe(0);
    expect(c.h).toBe(s.h);
  });

  it('encode paint colours in negative variants', () => {
    for (const rgb of [0, 0xffffff, 0x3a7bd5]) {
      const v = paintedVariant(rgb);
      expect(v).toBeLessThan(0);
      expect(paintOf(Math.fround(v))).toBe(rgb);
    }
    expect(paintOf(0)).toBe(-1);
    expect(paintOf(17)).toBe(-1);
  });
});
