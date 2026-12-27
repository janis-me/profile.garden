// Props of the spawn (landforms.ts): a fountain in the middle of the plaza, benches and lamps around it, flower beds at
// its edge, old trees on the green, benches along the ring path, wildflowers in the meadow, lamps along the road and a
// skate park. Positions are in the spawn's local frame; each prop belongs to the chunk that contains it.
import { hash32, type P2, rand, toLattice } from '@profile-garden/core';
import type { Ctx } from '../ctx.ts';
import { FLOWER_COLOURS, K } from '../kinds.ts';
import { fromSpawn, PLAZA_RADIUS, RING_RADIUS, ROAD_DIRECTION, ROAD_HALF, SKATE_GROUND, STAGE } from '../landforms.ts';
import { RING } from '../math.ts';
import { height } from '../sample.ts';
import type { Emitter } from './emitter.ts';
import { skatePark } from './skate.ts';

const SALT = 1001;
/** Metres between the lamps of the road, which stand on both sides in turn. */
const LAMPS = 13;
const lp: P2 = { x: 0, z: 0 };

/** Whether trees, flowers and benches would stand on the road, in the skate park or before the public screen. */
const inTheWay = (x: number, z: number): boolean => {
  const { x: rx, z: rz } = ROAD_DIRECTION;
  const beside = Math.abs(x * rz - z * rx);
  const { x: sx, z: sz, halfX, halfZ } = SKATE_GROUND;
  const stage = (x - STAGE.x) * (x - STAGE.x) + (z - STAGE.z) * (z - STAGE.z);
  return (
    (x * rx + z * rz > 0 && beside < ROAD_HALF + 2.5) ||
    (Math.abs(x - sx) < halfX + 1.5 && Math.abs(z - sz) < halfZ + 1.5) ||
    stage < STAGE.radius * STAGE.radius
  );
};

export function spawnFeatures(ctx: Ctx, e: Emitter): void {
  const sp = ctx.world.spawn;
  if (!sp) {
    return;
  }
  const { seed } = ctx.world;
  const h = hash32(seed, Math.floor(sp.x), Math.floor(sp.z), SALT);
  const r = rand(h, 3);
  /** A prop at (ox, oz) from the centre, facing (fx, fz), all in the local frame. */
  const put = (kind: number, ox: number, oz: number, fx: number, fz: number, scale: number, variant: number) => {
    const { x, z } = fromSpawn(sp, { x: ox, z: oz });
    if (!e.owns(x, z)) {
      return;
    }
    toLattice(seed, x, z, lp);
    const y = height(ctx, x, z);
    e.point(kind, lp.x, lp.z, y, fx * sp.cos - fz * sp.sin, fx * sp.sin + fz * sp.cos, scale, variant, true);
  };
  const plant = (kind: number, ox: number, oz: number, fx: number, fz: number, scale: number, variant: number) => {
    if (!inTheWay(ox, oz)) {
      put(kind, ox, oz, fx, fz, scale, variant);
    }
  };

  put(K.FOUNTAIN, 0, 0, 1, 0, 1.5, h & 255);
  for (const [k, [dx, dz]] of RING.entries()) {
    if (k % 2 === 1) {
      plant(K.BENCH, dx * 8.5, dz * 8.5, -dx, -dz, 1, 0);
    }
    // lamps off the axes, so none stands between the start point and the fountain
    if (k % 3 === 2) {
      plant(K.LAMP, dx * (PLAZA_RADIUS - 1.5), dz * (PLAZA_RADIUS - 1.5), 1, 0, 1, 0);
    }
    // flower beds just outside the plaza, between the directions of the benches
    const [bx, bz] = RING[(k + 1) % RING.length];
    const f = PLAZA_RADIUS + 2;
    plant(K.FLOWERS, (dx + bx) * 0.5 * f, (dz + bz) * 0.5 * f, 1, 0, 1.2, (h + k) % FLOWER_COLOURS);
    // benches on the ring path, looking in
    if (k % 3 === 1) {
      plant(K.BENCH, dx * (RING_RADIUS + 2), dz * (RING_RADIUS + 2), -dx, -dz, 1, 0);
    }
  }
  // old trees on the green between the playground and the ring path, in a few of the twelve directions
  for (const [k, [dx, dz]] of RING.entries()) {
    if (r(k) < 0.75) {
      const d = 25.5 + 5 * r(k + 20);
      const t = (r(k + 40) - 0.5) * 0.5;
      plant(K.BROADLEAF, (dx - dz * t) * d, (dz + dx * t) * d, 1, 0, 1.3 + 0.5 * r(k + 60), (h >>> k) & 255);
    }
  }
  // wildflower patches in the meadow beyond the ring path
  for (let j = 0; j < 2; j++) {
    for (const [k, [dx, dz]] of RING.entries()) {
      const i = j * RING.length + k;
      if (r(i + 100) < 0.7) {
        const d = RING_RADIUS + 4 + 8 * (j + r(i + 120));
        const t = (r(i + 140) - 0.5) * 0.5;
        plant(K.FLOWERS, (dx - dz * t) * d, (dz + dx * t) * d, 1, 0, 0.9 + 0.5 * r(i + 160), (h + i) % FLOWER_COLOURS);
      }
    }
  }
  for (let k = 0; PLAZA_RADIUS + 6 + k * LAMPS < sp.road - 6; k++) {
    const along = PLAZA_RADIUS + 6 + k * LAMPS;
    const side = (k % 2 === 0 ? 1 : -1) * (ROAD_HALF + 0.8);
    const { x, z } = ROAD_DIRECTION;
    put(K.LAMP, x * along - z * side, z * along + x * side, 1, 0, 1, 0);
  }
  // its length runs along local z, with the benches at the far side
  skatePark((kind, x, z, fx, fz, variant) => {
    put(kind, SKATE_GROUND.x - z, SKATE_GROUND.z + x, -fz, fx, 1, variant);
  });
}
