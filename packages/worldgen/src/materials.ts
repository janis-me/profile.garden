// Terrain texture weights and tint of a sample: the biome ground, then slope, shore and dirt patches, then the surface
// painted by lots, fields and streets, then the paved strip.
import { WATER_LEVEL } from '@profile-garden/core';
import type { Ctx } from './ctx.ts';
import { clamp01, smooth } from './math.ts';
import type { Sample } from './sample.ts';
import { SURF, SURFACES, type Surface } from './surfaces.ts';

/** Painted surface of a sample: plot pads count as lawn. */
function painted(s: Sample): [Surface, number] {
  return [SURFACES[s.pad > s.cover ? SURF.LAWN : s.surf], Math.max(s.cover, s.pad)];
}

/** Material weights (grass, dirt, stone, path) as bytes that sum to 255, written to out[o..o+3]. */
export function materials(
  ctx: Ctx,
  s: Sample,
  x: number,
  z: number,
  normalY: number,
  out: Uint8Array,
  o: number,
): void {
  let g = s.blend.ground[0];
  let d = s.blend.ground[1];
  let st = s.blend.ground[2];
  const steep = smooth(clamp01((0.93 - normalY) / 0.2));
  st += steep * 2;
  // wet shore: dirt and mud just above the water plane
  d += 2 * (1 - smooth(clamp01((s.h - WATER_LEVEL) / 2.5)));
  d += clamp01(ctx.world.noise.patches(x, z) * 1.6 - 0.35) * (1 - s.cover) * (1 - s.pad);
  const sum = g + d + st;
  g /= sum;
  d /= sum;
  st /= sum;
  const [sf, c] = painted(s);
  g = g * (1 - c) + sf.w[0] * c;
  d = d * (1 - c) + sf.w[1] * c;
  st = st * (1 - c * (1 - steep)) + sf.w[2] * c;
  let p = sf.w[3] * c;
  const paved = clamp01(s.paved);
  const k = (1 - paved) / (g + d + st + p);
  p = p * k + paved;
  const wg = Math.round(g * k * 255);
  const wd = Math.round(d * k * 255);
  const ws = Math.round(st * k * 255);
  out[o] = wg;
  out[o + 1] = wd;
  out[o + 2] = ws;
  out[o + 3] = Math.max(0, 255 - wg - wd - ws);
}

/** Tint of a sample: the biome tint, overlaid by the painted surface's tint. */
export function tintOf(s: Sample, out: number[]): number[] {
  const [sf, c] = painted(s);
  const k = c * sf.tint[3];
  for (let i = 0; i < 3; i++) {
    out[i] = s.blend.tint[i] * (1 - k) + sf.tint[i] * k;
  }
  return out;
}
