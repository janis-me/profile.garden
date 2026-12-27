// The road from the start to the nearest town: a straight one from the middle of the green to a street crossing at the
// edge of the town, over land that belongs to nobody.
import {
  AXIS_X,
  AXIS_Z,
  type BlockRow,
  blockCenterX,
  blockCenterZ,
  blockStart,
  gapKind,
  gapWidth,
  type LatticeAxis,
  locate,
  newLocated,
  type P2,
  streetKind,
  toLattice,
  toWorld,
} from '@profile-garden/core';
import { createCtx, LOT, lotAt, ROAD_HALF, type Spawn, type World } from '@profile-garden/worldgen';

/** Towns farther than this from the start get no road (m). */
const FAR = 500;
/** A crossing without a paved street has to be nearer by this much to be chosen (m). */
const UNPAVED = 25;
const STEP = 1;

/** The gaps before and after a block: the lattice position of their middle, and whether a paved street runs there. */
const gapsOf = (axis: LatticeAxis, b: number): { at: number; paved: boolean }[] =>
  [b - 1, b].map(k => ({
    at: blockStart(axis, k + 1) - gapWidth(axis, k) / 2,
    paved: streetKind(gapKind(axis, k)).surface === 'path',
  }));

/** Where the road ends, in world meters; null when no town can be reached. */
export function planRoad(world: World, spawn: Spawn, rows: readonly BlockRow[]): P2 | null {
  const away = (p: P2) => Math.hypot(p.x - spawn.x, p.z - spawn.z);
  const near = rows.filter(
    ([bx, bz]) => away(toWorld(world.seed, blockCenterX(bx), blockCenterZ(bz), { x: 0, z: 0 })) < FAR,
  );
  const ctx = createCtx(world, { blocks: near });
  const crossings = near
    .filter(([bx, bz]) => lotAt(ctx, bx, bz) === LOT.HOUSES)
    .flatMap(([bx, bz]) =>
      gapsOf(AXIS_X, bx).flatMap(x =>
        gapsOf(AXIS_Z, bz).map(z => {
          const p = toWorld(world.seed, x.at, z.at, { x: 0, z: 0 });
          return { p, cost: away(p) + (x.paved || z.paved ? 0 : UNPAVED) };
        }),
      ),
    )
    .sort((a, b) => a.cost - b.cost);

  const lattice: P2 = { x: 0, z: 0 };
  const [column, row] = [newLocated(), newLocated()];
  const built = (x: number, z: number): boolean => {
    toLattice(world.seed, x, z, lattice);
    locate(AXIS_X, lattice.x, column);
    locate(AXIS_Z, lattice.z, row);
    return column.inPad && row.inPad && lotAt(ctx, column.block, row.block) !== LOT.NONE;
  };
  const free = (p: P2): boolean => {
    const length = away(p);
    const [ux, uz] = [(p.x - spawn.x) / length, (p.z - spawn.z) / length];
    for (let d = 0; d <= length; d += STEP) {
      for (const side of [-ROAD_HALF, 0, ROAD_HALF]) {
        if (built(spawn.x + ux * d - uz * side, spawn.z + uz * d + ux * side)) {
          return false;
        }
      }
    }
    return true;
  };
  return crossings.find(({ p }) => free(p))?.p ?? null;
}
