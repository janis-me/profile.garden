// Ground material and tint of a sample: the biome ground, then slope, shore and dirt patches, then the surface painted
// by lots, fields and streets, then the paved strip. The result is one control map texel (ground.ts).
import { WATER_LEVEL } from '@profile-garden/core';
import type { Ctx } from './ctx.ts';
import { encodeControl, G, GROUND } from './ground.ts';
import { clamp01, smooth } from './math.ts';
import type { Sample } from './sample.ts';
import { SURF, SURFACES, type Surface } from './surfaces.ts';

/** Painted surface of a sample: plot pads count as lawn. */
function painted(s: Sample): [Surface, number] {
  return [SURFACES[s.pad > s.cover ? SURF.LAWN : s.surf], Math.max(s.cover, s.pad)];
}

const w = new Float64Array(GROUND.length);

/** Ground materials of a sample as a control map texel, written to out[o..o+3]. */
export function materials(
  ctx: Ctx,
  s: Sample,
  x: number,
  z: number,
  normalY: number,
  out: Uint8Array,
  o: number,
): void {
  w.fill(0);
  const steep = smooth(clamp01((0.93 - normalY) / 0.2));
  w[G.GRASS] = s.blend.ground[0];
  w[G.DIRT] = s.blend.ground[1] + clamp01(ctx.world.noise.patches(x, z) * 1.6 - 0.35) * (1 - s.cover) * (1 - s.pad);
  w[G.ROCK] = s.blend.ground[2] + steep * 2;
  // wet shore: sand just above the water plane
  w[G.SAND] = 2 * (1 - smooth(clamp01((s.h - WATER_LEVEL) / 2.5)));
  let sum = 0;
  for (let i = 0; i < w.length; i++) {
    sum += w[i];
  }
  const [sf, c] = painted(s);
  for (let i = 0; i < w.length; i++) {
    // painted surfaces cover rock only where it is not steep: cliffs stay rock inside the city too
    const keep = i === G.ROCK ? 1 - c * (1 - steep) : 1 - c;
    w[i] = (w[i] / sum) * keep + sf.w[i] * c;
  }
  const mark = SURFACES[s.mark];
  const m = clamp01(s.markCover);
  for (let i = 0; i < w.length; i++) {
    w[i] = w[i] * (1 - m) + mark.w[i] * m;
  }
  const paved = clamp01(s.paved);
  sum = 0;
  for (let i = 0; i < w.length; i++) {
    sum += w[i];
  }
  for (let i = 0; i < w.length; i++) {
    w[i] = (w[i] / sum) * (1 - paved);
  }
  w[G.COBBLE] += paved;
  encodeControl(w, out, o);
}

/** Tint of a sample: the biome tint, overlaid by the painted surface's tint, then by the mark's. */
export function tintOf(s: Sample, out: number[]): number[] {
  const [sf, c] = painted(s);
  const k = c * sf.tint[3];
  const mark = SURFACES[s.mark];
  const km = clamp01(s.markCover) * mark.tint[3];
  for (let i = 0; i < 3; i++) {
    const t = s.blend.tint[i] * (1 - k) + sf.tint[i] * k;
    out[i] = t * (1 - km) + mark.tint[i] * km;
  }
  return out;
}
