// The macro raster (contract F, macro.bin): base elevation, distance to dense blocks, hilliness and mountains. The
// spawn green (landforms) gets calm, dry ground, rivers run between the towns, and a sea surrounds all land.
import {
  AXIS_X,
  AXIS_Z,
  blockStart,
  DENSE_BLOCK,
  DIST_UNIT,
  encodeElev,
  hash01,
  hash32,
  MACRO_CELL,
  type Macro,
  type P2,
  PAD_X,
  PAD_Z,
  toWorld,
  WATER_LEVEL,
} from '@profile-garden/core';
import { createNoise, type Noise, popcount8, type SpawnLandform } from '@profile-garden/worldgen';
import { type BlockGrid, blockIndex, type Layout } from './layout.ts';
import { boxBlur, chamfer, fillRect, floodFromBorder, type Grid, smoothstep } from './raster.ts';
import { riverBanks, VALLEY } from './rivers.ts';

/** Ground level of open land and the range of city ground levels (m). */
const OPEN_LEVEL = 40;
const CITY_LEVEL_MIN = 26;
const CITY_LEVEL_RANGE = 34;
/** The terrain around the spawn calms down over this distance beyond the green (m). */
const SPAWN_CALM = 300;
/**
 * The sea begins this far from every plot (m), more or less by COAST_VARIES, so the coast has bays and headlands. It
 * reaches in from the edge of the world through gaps wider than twice this, and leaves gaps closed off by towns alone.
 */
const COAST = 420;
const COAST_VARIES = 160;
/** Hills and heights run out towards the shore over this distance (m). Less than the nearest coast, so towns keep theirs. */
const BEACH = 240;
const SHORE_LEVEL = WATER_LEVEL + 1;
/** The sea floor falls to SEA_DEPTH below the water over SHELF meters from the shore. */
const SEA_DEPTH = 30;
const SHELF = 700;
/** The bed of a river falls this steeply from its banks, down to RIVER_DEPTH below them (m). */
const RIVER_SLOPE = 0.3;
const RIVER_DEPTH = 9;

/** The major cities: the city of each plot (-1 for plots of minor cities) and how many there are. */
export interface Cities {
  cityOf: Int32Array;
  count: number;
}

export function bakeMacro(seed: number, layout: Layout, cities: Cities, spawn: SpawnLandform | null): Macro {
  const { bounds, blocks } = layout;
  const grid: Grid = {
    width: (bounds.maxX - bounds.minX) / MACRO_CELL,
    height: (bounds.maxZ - bounds.minZ) / MACRO_CELL,
    cell: MACRO_CELL,
    originX: bounds.minX,
    originZ: bounds.minZ,
  };
  const n = grid.width * grid.height;
  const noise = createNoise(seed);

  const dist = new Float64Array(n).fill(Number.POSITIVE_INFINITY);
  markBlocks(seed, grid, blocks, DENSE_BLOCK, dist);
  chamfer(grid, dist);
  const { toSea, toLand, toRiver } = waters(seed, grid, blocks, noise, spawn);

  // Each major city gets its own ground level, spread to the land around it by a labelled distance transform and
  // blurred, so neighbouring communities sit on different levels with slopes and terraces between them.
  const levelDist = new Float64Array(n).fill(Number.POSITIVE_INFINITY);
  const levelLabel = new Int32Array(n).fill(-1);
  for (let a = 0; a < cities.cityOf.length; a++) {
    const c = cities.cityOf[a];
    if (c >= 0) {
      const x = layout.plotWorld[a * 2];
      const z = layout.plotWorld[a * 2 + 1];
      fillRect(grid, levelDist, x, z, x, z, 0, levelLabel, c);
    }
  }
  chamfer(grid, levelDist, levelLabel);
  let level = Float64Array.from(levelLabel, l =>
    l < 0 ? OPEN_LEVEL : CITY_LEVEL_MIN + CITY_LEVEL_RANGE * hash01(hash32(seed, l, 0, 21)),
  );
  for (let pass = 0; pass < 3; pass++) {
    level = boxBlur(grid, level, 4);
  }

  const macro: Macro = {
    width: grid.width,
    height: grid.height,
    cell: MACRO_CELL,
    originX: bounds.minX,
    originZ: bounds.minZ,
    baseDm: new Uint16Array(n),
    dist: new Uint8Array(n),
    hill: new Uint8Array(n),
    mtn: new Uint8Array(n),
  };
  for (let j = 0; j < grid.height; j++) {
    for (let i = 0; i < grid.width; i++) {
      const k = j * grid.width + i;
      const x = bounds.minX + (i + 0.5) * MACRO_CELL;
      const z = bounds.minZ + (j + 0.5) * MACRO_CELL;
      const d = dist[k];
      // Open land is upland (ridged mountains, a broad rise towards the middle of a gap) or lowland (basins that dip
      // under the water plane), by a noise field. Landforms grow with the room available.
      const wild = smoothstep(30, 250, d);
      const calm = spawn
        ? 1 - smoothstep(spawn.radius, spawn.radius + SPAWN_CALM, Math.sqrt((x - spawn.x) ** 2 + (z - spawn.z) ** 2))
        : 0;
      const room = smoothstep(150, 900, d);
      const wet = noise.wet(x, z);
      const low = Math.min(1, Math.max(0, wet * 2.5));
      const up = Math.min(1, Math.max(0, 0.5 - wet * 2.5));
      macro.dist[k] = Math.min(255, Math.round(d / DIST_UNIT));
      // cities keep most of the hill relief (terraces), only slightly calmer than open land
      // the spawn keeps a little relief, so the green rolls gently
      const inland = Math.min(smoothstep(0, BEACH, toSea[k]), smoothstep(0, VALLEY, toRiver[k]));
      macro.hill[k] = Math.round((1 - 0.15 * (1 - smoothstep(0, 400, d))) * (1 - 0.9 * calm) * inland * 255);
      macro.mtn[k] = Math.round(room * up * (1 - calm) * inland * 255);
      const relief = wild * (up * 0.1 * Math.min(d, 1500) - low * 50) * (1 - calm);
      const land = level[k] + 8 * noise.macro(x, z) + relief;
      const depth = Math.max(
        SEA_DEPTH * Math.min(1, toLand[k] / SHELF),
        Math.min(RIVER_DEPTH, -RIVER_SLOPE * Math.min(0, toRiver[k])),
      );
      macro.baseDm[k] = encodeElev(SHORE_LEVEL + (land - SHORE_LEVEL) * inland - depth);
    }
  }
  return macro;
}

/** Distance of every cell to the sea (0 in it), to the land (0 on it) and to the banks of the rivers, in meters. */
function waters(
  seed: number,
  grid: Grid,
  blocks: BlockGrid,
  noise: Noise,
  spawn: SpawnLandform | null,
): { toSea: Float64Array; toLand: Float64Array; toRiver: Float64Array } {
  const n = grid.width * grid.height;
  const toPlots = new Float64Array(n).fill(Number.POSITIVE_INFINITY);
  markBlocks(seed, grid, blocks, 1, toPlots);
  chamfer(grid, toPlots);
  const sea = floodFromBorder(grid, k => {
    const x = grid.originX + ((k % grid.width) + 0.5) * grid.cell;
    const z = grid.originZ + (Math.floor(k / grid.width) + 0.5) * grid.cell;
    return toPlots[k] > COAST + COAST_VARIES * noise.macro(x, z);
  });
  const toSea = Float64Array.from(sea, s => (s ? 0 : Number.POSITIVE_INFINITY));
  const toLand = Float64Array.from(sea, s => (s ? Number.POSITIVE_INFINITY : 0));
  chamfer(grid, toSea);
  chamfer(grid, toLand);
  return { toSea, toLand, toRiver: riverBanks(grid, toPlots, sea, noise, spawn) };
}

/** Marks the macro cells under every block pad with at least `plots` plots (the box of its warped corners) with 0. */
function markBlocks(seed: number, grid: Grid, blocks: BlockGrid, plots: number, dist: Float64Array): void {
  const p: P2 = { x: 0, z: 0 };
  for (let j = 0; j < blocks.height; j++) {
    for (let i = 0; i < blocks.width; i++) {
      const bx = blocks.bx0 + i;
      const bz = blocks.bz0 + j;
      if (popcount8(blocks.mask[blockIndex(blocks, bx, bz)]) < plots) {
        continue;
      }
      let x0 = Number.POSITIVE_INFINITY;
      let z0 = Number.POSITIVE_INFINITY;
      let x1 = Number.NEGATIVE_INFINITY;
      let z1 = Number.NEGATIVE_INFINITY;
      for (const [ox, oz] of [
        [0, 0],
        [PAD_X, 0],
        [0, PAD_Z],
        [PAD_X, PAD_Z],
      ] as const) {
        toWorld(seed, blockStart(AXIS_X, bx) + ox, blockStart(AXIS_Z, bz) + oz, p);
        x0 = Math.min(x0, p.x);
        z0 = Math.min(z0, p.z);
        x1 = Math.max(x1, p.x);
        z1 = Math.max(z1, p.z);
      }
      fillRect(grid, dist, x0, z0, x1, z1, 0);
    }
  }
}
