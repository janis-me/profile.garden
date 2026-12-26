// Reads the hand-off of the Python layers (`garden-map <build> export`, python/garden_map/export.py).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BLOCK_X, BLOCK_Z, CELL_PITCH_X, CELL_PITCH_Z } from '@profile-garden/core';
import { z } from 'zod';

const exportMetaSchema = z.object({
  accounts: z.number().int().nonnegative(),
  attribution: z.array(z.string()),
  placement: z.looseObject({
    cell_pitch: z.tuple([z.number(), z.number()]),
    block: z.tuple([z.number(), z.number()]),
  }),
});

const groupSchema = z.object({
  id: z.string().regex(/^L[0-2]-\d+$/),
  level: z.number().int().min(0).max(2),
  parent: z.string().nullable(),
  size: z.number().int().nonnegative(),
  name: z.string(),
  keywords: z.array(z.string()),
  description: z.string(),
  adult: z.boolean(),
});
type GroupRow = z.infer<typeof groupSchema>;

/** Placement's landforms (contract E, landforms.json), in lattice cells; the bake turns them into world meters. */
const plannedSchema = z.object({
  landforms: z.array(
    z.discriminatedUnion('kind', [
      z.object({
        kind: z.literal('spawn'),
        cell: z.tuple([z.number().int(), z.number().int()]),
        radius_m: z.number().positive(),
      }),
    ]),
  ),
});
export type PlannedLandform = z.infer<typeof plannedSchema>['landforms'][number];

export interface BakeInput {
  accounts: number;
  /** Lattice cells, x and z interleaved; row i is account i. */
  cells: Int32Array;
  dids: string[];
  /** Group number per level (region, city, neighbourhood), interleaved; the group id is `L<level>-<number>`. */
  membership: Int32Array;
  groups: GroupRow[];
  attribution: string[];
  landforms: PlannedLandform[];
}

const readInt32 = (file: string): Int32Array => {
  const buf = readFileSync(file);
  return new Int32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
};

export function readExport(dir: string): BakeInput {
  const meta = exportMetaSchema.parse(JSON.parse(readFileSync(join(dir, 'export.json'), 'utf8')));
  const [px, pz] = meta.placement.cell_pitch;
  if (px !== CELL_PITCH_X || pz !== CELL_PITCH_Z) {
    throw new Error(
      `placement used a cell pitch of ${px} x ${pz} m, the world spec has ${CELL_PITCH_X} x ${CELL_PITCH_Z} m; rerun placement`,
    );
  }
  const [bx, bz] = meta.placement.block;
  if (bx !== BLOCK_X || bz !== BLOCK_Z) {
    throw new Error(
      `placement used blocks of ${bx} x ${bz} cells, the world spec has ${BLOCK_X} x ${BLOCK_Z}; rerun placement`,
    );
  }
  const n = meta.accounts;
  const cells = readInt32(join(dir, 'plots.i32'));
  const membership = readInt32(join(dir, 'membership.i32'));
  const dids = readFileSync(join(dir, 'dids.txt'), 'utf8').split('\n');
  if (dids.at(-1) === '') {
    dids.pop();
  }
  if (cells.length !== n * 2 || membership.length !== n * 3 || dids.length !== n) {
    throw new Error(`export rows do not match ${n} accounts`);
  }
  const groups = z.array(groupSchema).parse(JSON.parse(readFileSync(join(dir, 'groups.json'), 'utf8')));
  const { landforms } = plannedSchema.parse(JSON.parse(readFileSync(join(dir, 'landforms.json'), 'utf8')));
  return { accounts: n, cells, dids, membership, groups, attribution: meta.attribution, landforms };
}
