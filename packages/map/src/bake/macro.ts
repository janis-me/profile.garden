// The macro raster (contract F, macro.bin): base elevation, distance to dense blocks, hilliness and mountains, plus
// the country roads, which need the cities and keep a corridor free of mountains and lakes. The spawn green
// (landforms) gets calm, dry ground and roads from its nearest cities, so it is the hub of the road network.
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
} from '@profile-garden/core';
import { createNoise, PLAZA_RADIUS, popcount8, type SpawnLandform } from '@profile-garden/worldgen';
import { type BlockGrid, blockIndex, type Layout } from './layout.ts';
import { boxBlur, chamfer, fillRect, type Grid, smoothstep } from './raster.ts';
import { type Point, roadLine, spanningTree } from './roads.ts';

/** Ground level of open land and the range of city ground levels (m). */
const OPEN_LEVEL = 40;
const CITY_LEVEL_MIN = 26;
const CITY_LEVEL_RANGE = 34;
/** Roads from the spawn to this many of its nearest major cities. */
const SPAWN_ROADS = 4;
/** The terrain around the spawn calms down over this distance beyond the green (m). */
const SPAWN_CALM = 300;

export interface MacroResult {
  macro: Macro;
  roadLines: Point[][];
}

/** The major cities: the city of each plot (-1 for plots of minor cities) and a centre per city. */
export interface Cities {
  cityOf: Int32Array;
  centres: Point[];
}

export function bakeMacro(seed: number, layout: Layout, cities: Cities, spawn: SpawnLandform | null): MacroResult {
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
  markDenseBlocks(seed, grid, blocks, dist);
  chamfer(grid, dist);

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

  const roadLines = spanningTree(cities.centres).map(([a, b]) =>
    roadLine(cities.centres[a], cities.centres[b], noise.macro),
  );
  if (spawn) {
    roadLines.push(...spawnRoads(spawn, cities.centres, noise.macro));
  }
  const roadDist = new Float64Array(n).fill(Number.POSITIVE_INFINITY);
  for (const line of roadLines) {
    for (const [x, z] of line) {
      fillRect(grid, roadDist, x, z, x, z, 0);
    }
  }
  chamfer(grid, roadDist);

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
      // under the water plane), by a noise field. Landforms grow with the room available; road corridors stay passable.
      const wild = smoothstep(30, 250, d);
      const calm = spawn
        ? 1 - smoothstep(spawn.radius, spawn.radius + SPAWN_CALM, Math.sqrt((x - spawn.x) ** 2 + (z - spawn.z) ** 2))
        : 0;
      const room = smoothstep(150, 900, d);
      const corridor = smoothstep(40, 260, roadDist[k]);
      const wet = noise.wet(x, z);
      const low = Math.min(1, Math.max(0, wet * 2.5)) * corridor;
      const up = Math.min(1, Math.max(0, 0.5 - wet * 2.5));
      macro.dist[k] = Math.min(255, Math.round(d / DIST_UNIT));
      // cities keep most of the hill relief (terraces), only slightly calmer than open land
      // the spawn keeps a little relief, so the green rolls gently
      macro.hill[k] = Math.round((1 - 0.15 * (1 - smoothstep(0, 400, d))) * (1 - 0.9 * calm) * 255);
      macro.mtn[k] = Math.round(room * up * corridor * (1 - calm) * 255);
      const relief = wild * (up * 0.1 * Math.min(d, 1500) * corridor - low * 50) * (1 - calm);
      macro.baseDm[k] = encodeElev(level[k] + 8 * noise.macro(x, z) + relief);
    }
  }
  return { macro, roadLines };
}

/** Roads from the edge of the spawn plaza to its nearest major cities. */
function spawnRoads(
  spawn: SpawnLandform,
  centres: readonly Point[],
  wobble: (x: number, z: number) => number,
): Point[][] {
  const d = (p: Point) => Math.sqrt((p[0] - spawn.x) ** 2 + (p[1] - spawn.z) ** 2);
  return [...centres]
    .sort((a, b) => d(a) - d(b))
    .slice(0, SPAWN_ROADS)
    .map(c => {
      const t = (PLAZA_RADIUS - 2) / d(c);
      return roadLine([spawn.x + (c[0] - spawn.x) * t, spawn.z + (c[1] - spawn.z) * t], c, wobble);
    });
}

/** Marks the macro cells under every dense block pad (the bounding box of its warped corners) with distance 0. */
function markDenseBlocks(seed: number, grid: Grid, blocks: BlockGrid, dist: Float64Array): void {
  const p: P2 = { x: 0, z: 0 };
  for (let j = 0; j < blocks.height; j++) {
    for (let i = 0; i < blocks.width; i++) {
      const bx = blocks.bx0 + i;
      const bz = blocks.bz0 + j;
      if (popcount8(blocks.mask[blockIndex(blocks, bx, bz)]) < DENSE_BLOCK) {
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
