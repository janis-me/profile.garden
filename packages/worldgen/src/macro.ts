// Sampling of the macro raster (format in @profile-garden/core, macro.ts).
import { DIST_UNIT, decodeElev, type Macro } from '@profile-garden/core';

export interface MacroSample {
  /** Base elevation in meters. */
  base: number;
  /** Distance to the nearest dense block in meters. */
  dist: number;
  hill: number;
  mtn: number;
}

export const newMacroSample = (): MacroSample => ({ base: 0, dist: 0, hill: 0, mtn: 0 });

/** Bilinear sample between cell centres, clamped at the edges. */
export function sampleMacro(m: Macro, x: number, z: number, out: MacroSample): MacroSample {
  const gx = Math.min(Math.max((x - m.originX) / m.cell - 0.5, 0), m.width - 1);
  const gz = Math.min(Math.max((z - m.originZ) / m.cell - 0.5, 0), m.height - 1);
  const i0 = Math.min(Math.floor(gx), m.width - 2);
  const j0 = Math.min(Math.floor(gz), m.height - 2);
  const fx = gx - i0;
  const fz = gz - j0;
  const a = j0 * m.width + i0;
  const b = a + 1;
  const c = a + m.width;
  const d = c + 1;
  const w00 = (1 - fx) * (1 - fz);
  const w10 = fx * (1 - fz);
  const w01 = (1 - fx) * fz;
  const w11 = fx * fz;
  out.base = decodeElev(m.baseDm[a] * w00 + m.baseDm[b] * w10 + m.baseDm[c] * w01 + m.baseDm[d] * w11);
  out.dist = (m.dist[a] * w00 + m.dist[b] * w10 + m.dist[c] * w01 + m.dist[d] * w11) * DIST_UNIT;
  out.hill = (m.hill[a] * w00 + m.hill[b] * w10 + m.hill[c] * w01 + m.hill[d] * w11) / 255;
  out.mtn = (m.mtn[a] * w00 + m.mtn[b] * w10 + m.mtn[c] * w01 + m.mtn[d] * w11) / 255;
  return out;
}
