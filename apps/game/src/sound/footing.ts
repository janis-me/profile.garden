// What a character stands on, for how its steps and its board sound.
import { RENDER_CHUNK, WATER_LEVEL } from '@profile-garden/core';
import { CONTROL_STRIDE, G } from '@profile-garden/worldgen';
import type { Point } from '../avatar/ground.ts';
import { onRamp } from '../playground/layout.ts';

export type Footing = 'grass' | 'dirt' | 'sand' | 'gravel' | 'stone' | 'wood' | 'water';

/** By ground material (worldgen's GROUND). */
const FOOTINGS: Readonly<Record<number, Footing>> = {
  [G.GRASS]: 'grass',
  [G.DIRT]: 'dirt',
  [G.SOIL]: 'dirt',
  [G.ROCK]: 'stone',
  [G.COBBLE]: 'stone',
  [G.SAND]: 'sand',
  [G.GRAVEL]: 'gravel',
};

/** Feet this far below the water splash (m). */
const WET = 0.06;

/** The material of the ground at a point, from the control map of its chunk (packages/worldgen ground.ts). */
export function materialAt(control: Uint8Array, { x, z }: Point): Footing {
  const n = Math.sqrt(control.length / CONTROL_STRIDE);
  const texel = (v: number) => Math.round((v / RENDER_CHUNK - Math.floor(v / RENDER_CHUNK)) * (n - 1));
  const at = (texel(z) * n + texel(x)) * CONTROL_STRIDE;
  const [base, overlay, share] = control.subarray(at, at + CONTROL_STRIDE);
  return FOOTINGS[share > 127 ? overlay : base] ?? 'grass';
}

interface Ground {
  nearChunk(cx: number, cz: number): { control: Uint8Array } | null;
}

/** `green` is the middle of the playground, whose ramps are not part of the terrain. */
export function footingAt(ground: Ground, green: Point | null, at: Point & { y: number }): Footing {
  if (at.y < WATER_LEVEL - WET) {
    return 'water';
  }
  if (green && onRamp({ x: at.x - green.x, z: at.z - green.z })) {
    return 'wood';
  }
  const chunk = ground.nearChunk(Math.floor(at.x / RENDER_CHUNK), Math.floor(at.z / RENDER_CHUNK));
  return chunk ? materialAt(chunk.control, at) : 'grass';
}
