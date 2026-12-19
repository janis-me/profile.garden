// Layer "terrain": natural height and climate from the seed and the macro raster, before any city, field or road.
import type { Landform, Macro } from '@profile-garden/core';
import { type BiomeBlend, blendBiomes, newBlend } from './biomes.ts';
import { type SpawnLandform, spawnOf } from './landforms.ts';
import { type MacroSample, newMacroSample, sampleMacro } from './macro.ts';
import { clamp01, smooth } from './math.ts';
import { createNoise, type Noise } from './noise.ts';

export interface World {
  readonly seed: number;
  readonly noise: Noise;
  readonly macro: Macro;
  /** Planned land from the manifest (landforms.ts). */
  readonly landforms: readonly Landform[];
  readonly spawn: SpawnLandform | null;
}

export function createWorld(seed: number, macro: Macro, landforms: readonly Landform[]): World {
  return { seed, noise: createNoise(seed), macro, landforms, spawn: spawnOf(landforms) };
}

const HILLS_AMP = 14;
const RIDGE_AMP = 55;
const MOUNTAIN_AMP = 170;
/** Height of one mountain terrace step. */
const TERRACE_STEP = 9;
/** Base elevation range mapped to the biome elevation axis 0..1. */
const ELEVATION_LOW = 20;
const ELEVATION_RANGE = 80;

/** Biome blend at a point. */
export function climate(world: World, x: number, z: number, m: MacroSample, out: BiomeBlend): BiomeBlend {
  const t = world.noise.temperature(x, z);
  const mo = world.noise.moisture(x, z);
  return blendBiomes(t, mo, clamp01((m.base - ELEVATION_LOW) / ELEVATION_RANGE), out);
}

/** Terraces with flat treads and steep risers (cliffs) over the last part of each step. */
function terrace(h: number): number {
  const t = h / TERRACE_STEP;
  const f = Math.floor(t);
  return (f + smooth(clamp01((t - f - 0.55) / 0.45))) * TERRACE_STEP;
}

const warped = { x: 0, y: 0 };

/** Natural height at a point, given its macro sample and the biome's relief amplitude. */
export function naturalWith(noise: Noise, x: number, z: number, m: MacroSample, amp: number): number {
  warped.x = x;
  warped.y = z;
  noise.warp(warped);
  const hills = noise.hills(warped.x, warped.y);
  const r = (noise.ridge(warped.x, warped.y) + 1) * 0.5;
  let h = m.base + m.hill * amp * (HILLS_AMP * hills + RIDGE_AMP * r * r);
  if (m.mtn > 0) {
    // large ridged ranges in open land, terraced into plateaus and cliffs where the terrace noise says so
    const mr = (noise.mountain(warped.x, warped.y) + 1) * 0.5;
    const mh = m.mtn * MOUNTAIN_AMP * mr * mr;
    const tm = smooth(clamp01((noise.terraces(x, z) + 0.05) / 0.3));
    h += mh + (terrace(mh) - mh) * tm;
  }
  return h;
}

const ms = newMacroSample();
const blend = newBlend();

/** Natural terrain without city ground and roads. The bake uses it for block and road heights. */
export function natural(world: World, x: number, z: number): number {
  sampleMacro(world.macro, x, z, ms);
  const amp = climate(world, x, z, ms, blend).amp;
  return naturalWith(world.noise, x, z, ms, amp);
}
