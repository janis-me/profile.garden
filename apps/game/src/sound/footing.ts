// What a character stands on, for how its steps and its board sound.
import { RAMP_WIDTH, SOLID, SOLID_STRIDE } from '@profile-garden/assets';
import { RENDER_CHUNK } from '@profile-garden/core';
import { CONTROL_STRIDE, G } from '@profile-garden/worldgen';
import type { Point } from '../avatar/ground.ts';
import { type WaterSource, waterLevel } from '../world/waterLevel.ts';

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

interface Ground extends WaterSource {
  nearChunk(cx: number, cz: number): { control: Uint8Array } | null;
  solids(cx: number, cz: number): Float32Array | null;
}

/** A ramp belongs to the chunk of its middle, and no ramp is longer than this from there (m). */
const RAMP_REACH = 5;

/** Whether a point is over a piece of a ramp (packages/assets solids.ts). */
export function onRamp(ground: Pick<Ground, 'solids'>, p: Point): boolean {
  const chunk = (v: number) => Math.floor(v / RENDER_CHUNK);
  for (let cz = chunk(p.z - RAMP_REACH); cz <= chunk(p.z + RAMP_REACH); cz++) {
    for (let cx = chunk(p.x - RAMP_REACH); cx <= chunk(p.x + RAMP_REACH); cx++) {
      const s = ground.solids(cx, cz) ?? [];
      for (let i = 0; i < s.length; i += SOLID_STRIDE) {
        if (s[i] !== SOLID.WEDGE) {
          continue;
        }
        const [dx, dz, half, yaw] = [p.x - (s[i + 1] ?? 0), p.z - (s[i + 3] ?? 0), s[i + 4] ?? 0, s[i + 7] ?? 0];
        // local +x is (cos yaw, -sin yaw)
        const along = dx * Math.cos(yaw) - dz * Math.sin(yaw);
        const across = dx * Math.sin(yaw) + dz * Math.cos(yaw);
        if (Math.abs(along) <= half && Math.abs(across) <= RAMP_WIDTH / 2) {
          return true;
        }
      }
    }
  }
  return false;
}

export function footingAt(ground: Ground, feet: Point & { y: number }): Footing {
  if (feet.y < waterLevel(ground, feet) - WET) {
    return 'water';
  }
  if (onRamp(ground, feet)) {
    return 'wood';
  }
  const chunk = ground.nearChunk(Math.floor(feet.x / RENDER_CHUNK), Math.floor(feet.z / RENDER_CHUNK));
  return chunk ? materialAt(chunk.control, feet) : 'grass';
}
