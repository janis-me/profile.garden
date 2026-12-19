// Props of the spawn green (landforms.ts): a fountain in the middle of the plaza, benches and lamps around it, flower
// beds at its edge, old trees on the green, benches along the ring path and wildflowers in the meadow. Positions are
// world offsets from the spawn centre; each prop belongs to the chunk that contains it.
import { hash32, type P2, rand, toLattice } from '@profile-garden/core';
import type { Ctx } from '../ctx.ts';
import { FLOWER_COLOURS, K } from '../kinds.ts';
import { PLAZA_RADIUS, RING_RADIUS } from '../landforms.ts';
import { RING } from '../math.ts';
import type { RuleGrid } from '../rulegrid.ts';
import { height } from '../sample.ts';
import type { Emitter } from './emitter.ts';

const SALT = 1001;
const lp: P2 = { x: 0, z: 0 };

export function spawnFeatures(ctx: Ctx, e: Emitter, rules: RuleGrid): void {
  const sp = ctx.world.spawn;
  if (!sp) {
    return;
  }
  const { seed } = ctx.world;
  const h = hash32(seed, Math.floor(sp.x), Math.floor(sp.z), SALT);
  const r = rand(h, 3);
  /** A prop at offset (ox, oz) from the centre, facing (fx, fz); kept off the roads that lead in. */
  const put = (kind: number, ox: number, oz: number, fx: number, fz: number, scale: number, variant: number) => {
    const x = sp.x + ox;
    const z = sp.z + oz;
    if (!e.owns(x, z)) {
      return;
    }
    const q = rules.at(x, z);
    if (kind !== K.FOUNTAIN && q.road > 0) {
      return;
    }
    toLattice(seed, x, z, lp);
    e.point(kind, lp.x, lp.z, height(ctx, x, z), fx, fz, scale, variant, true);
  };

  put(K.FOUNTAIN, 0, 0, 1, 0, 1.5, h & 255);
  for (const [k, [dx, dz]] of RING.entries()) {
    if (k % 2 === 1) {
      put(K.BENCH, dx * 8.5, dz * 8.5, -dx, -dz, 1, 0);
    }
    // lamps off the axes, so none stands between the start point (south) and the fountain
    if (k % 3 === 2) {
      put(K.LAMP, dx * (PLAZA_RADIUS - 1.5), dz * (PLAZA_RADIUS - 1.5), 1, 0, 1, 0);
    }
    // flower beds just outside the plaza, between the directions of the benches
    const [bx, bz] = RING[(k + 1) % RING.length];
    const f = PLAZA_RADIUS + 2;
    put(K.FLOWERS, (dx + bx) * 0.5 * f, (dz + bz) * 0.5 * f, 1, 0, 1.2, (h + k) % FLOWER_COLOURS);
    // benches on the ring path, looking in
    if (k % 3 === 1) {
      put(K.BENCH, dx * (RING_RADIUS + 2), dz * (RING_RADIUS + 2), -dx, -dz, 1, 0);
    }
  }
  // old trees on the green between plaza and ring path, in a few of the twelve directions
  for (const [k, [dx, dz]] of RING.entries()) {
    if (r(k) < 0.75) {
      const d = 23 + 14 * r(k + 20);
      const t = (r(k + 40) - 0.5) * 0.5;
      put(K.BROADLEAF, (dx - dz * t) * d, (dz + dx * t) * d, 1, 0, 1.3 + 0.5 * r(k + 60), (h >>> k) & 255);
    }
  }
  // wildflower patches in the meadow beyond the ring path
  for (let j = 0; j < 3; j++) {
    for (const [k, [dx, dz]] of RING.entries()) {
      const i = j * RING.length + k;
      if (r(i + 100) < 0.6) {
        const d = RING_RADIUS + 8 + (sp.radius - RING_RADIUS - 16) * ((j + r(i + 120)) / 3);
        const t = (r(i + 140) - 0.5) * 0.5;
        put(K.FLOWERS, (dx - dz * t) * d, (dz + dx * t) * d, 1, 0, 0.9 + 0.5 * r(i + 160), (h + i) % FLOWER_COLOURS);
      }
    }
  }
}
