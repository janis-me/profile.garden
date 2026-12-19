// The bake (layer F): contracts C, E and L from the Python layers in, the snapshot out. It knows nothing about how
// accounts were grouped or arranged; it reads only cells, DIDs, group membership and names.
import {
  type BlockRow,
  cellToWorld,
  FORMAT_VERSION,
  type GroupLabel,
  type Labels,
  type Landform,
  type Manifest,
  type P2,
  type Plot,
  plotFront,
  WORLD_SPEC_VERSION,
  writeMacro,
} from '@profile-garden/core';
import { createWorld, spawnOf, spawnStart, WORLDGEN_VERSION } from '@profile-garden/worldgen';
import { buildChunks, type ChunkSet } from './chunks.ts';
import { didIndex, shardCount } from './dids.ts';
import { blockHeights } from './heights.ts';
import type { BakeInput, PlannedLandform } from './input.ts';
import { groupLabels, majorCities } from './labels.ts';
import { layout } from './layout.ts';
import { bakeMacro } from './macro.ts';
import { roadSegments } from './roads.ts';

export interface BakeOptions {
  seed: number;
  snapshotVersion: string;
  /** Fixed for reproducible output in tests; defaults to now. */
  createdAt?: string;
  /** Progress messages. */
  log?: (message: string) => void;
}

export interface Snapshot extends ChunkSet {
  manifest: Manifest;
  macro: Uint8Array;
  labels: Labels;
  shards: ReturnType<typeof didIndex>;
}

/** Without a planned spawn, the player starts at the largest group of this level: cities. */
const SPAWN_LEVEL = 1;

export function bake(input: BakeInput, options: BakeOptions): Snapshot {
  const { seed } = options;
  const log = options.log ?? (() => undefined);
  const timed = <T>(step: string, run: () => T): T => {
    const t = performance.now();
    const out = run();
    log(`${step}: ${Math.round(performance.now() - t)} ms`);
    return out;
  };

  const lay = timed('layout', () => layout(seed, input.cells));
  const { groups, anchors } = timed('labels', () => groupLabels(input, lay.plotWorld));
  const cities = majorCities(input, groups);
  const landforms = input.landforms.map(l => toWorldLandform(seed, l));
  const planned = spawnOf(landforms);
  const { macro, roadLines } = timed('macro raster', () => bakeMacro(seed, lay, cities, planned));
  const world = createWorld(seed, macro, landforms);
  const heights = timed('block heights', () => blockHeights(world, lay.blocks));
  const roads = timed('roads', () => roadSegments(world, roadLines));

  const rows: BlockRow[] = [];
  const { blocks } = lay;
  for (let k = 0; k < heights.length; k++) {
    if (!Number.isNaN(heights[k])) {
      const i = k % blocks.width;
      // decimeters, even (0.2 m steps)
      rows.push([blocks.bx0 + i, blocks.bz0 + (k - i) / blocks.width, Math.round(heights[k] * 5) * 2, blocks.mask[k]]);
    }
  }
  const plots: Plot[] = input.dids.map((did, i) => [input.cells[i * 2], input.cells[i * 2 + 1], did]);
  const chunkSet = timed('chunks', () => buildChunks(lay.bounds, rows, roads, plots, lay.plotWorld));
  const shards = timed('DID index', () => didIndex(input.dids, input.cells, shardCount(input.accounts)));

  const spawn = planned ? spawnStart(planned) : spawnPoint(seed, input, groups, anchors);
  log(
    `${input.accounts} plots, ${rows.length} block rows, ${cities.centres.length} major cities, ${roads.length} road segments`,
  );

  const manifest: Manifest = {
    formatVersion: FORMAT_VERSION,
    snapshotVersion: options.snapshotVersion,
    createdAt: options.createdAt ?? new Date().toISOString(),
    seed,
    worldSpecVersion: WORLD_SPEC_VERSION,
    worldgenVersion: WORLDGEN_VERSION,
    bounds: lay.bounds,
    chunks: chunkSet.grid,
    spawn: { x: spawn.x, z: spawn.z },
    landforms,
    didShards: shards.length,
    accounts: input.accounts,
    attribution: input.attribution,
  };
  return { ...chunkSet, manifest, macro: writeMacro(macro), labels: { groups }, shards };
}

/** A planned landform in world meters. */
function toWorldLandform(seed: number, l: PlannedLandform): Landform {
  const p = cellToWorld(seed, l.cell[0], l.cell[1], { x: 0, z: 0 });
  return { kind: l.kind, x: p.x, z: p.z, radius: l.radius_m };
}

/** In front of the anchor plot of the largest city, or of the first plot. */
function spawnPoint(seed: number, input: BakeInput, groups: GroupLabel[], anchors: number[]): P2 {
  let best = -1;
  groups.forEach((g, i) => {
    if (g.level === SPAWN_LEVEL && (best < 0 || g.size > (groups[best]?.size ?? 0))) {
      best = i;
    }
  });
  const a = best < 0 ? 0 : (anchors[best] ?? 0);
  return plotFront(seed, input.cells[a * 2], input.cells[a * 2 + 1], { x: 0, z: 0 });
}
