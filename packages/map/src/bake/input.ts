// Reads the hand-off of the Python layers (`garden-map <build> export`, python/garden_map/export.py).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CELL_PITCH_X, CELL_PITCH_Z } from '@profile-garden/core';
import { z } from 'zod';

const exportMetaSchema = z.object({
  accounts: z.number().int().nonnegative(),
  attribution: z.array(z.string()),
  placement: z.looseObject({ cell_pitch: z.tuple([z.number(), z.number()]) }),
});

const groupSchema = z.object({
  id: z.string().regex(/^L[0-2]-\d+$/),
  level: z.number().int().min(0).max(2),
  parent: z.string().nullable(),
  size: z.number().int().nonnegative(),
  name: z.string(),
  keywords: z.array(z.string()),
});
type GroupRow = z.infer<typeof groupSchema>;

export interface BakeInput {
  accounts: number;
  /** Lattice cells, x and z interleaved; row i is account i. */
  cells: Int32Array;
  dids: string[];
  /** Group number per level (region, city, neighbourhood), interleaved; the group id is `L<level>-<number>`. */
  membership: Int32Array;
  groups: GroupRow[];
  attribution: string[];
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
  return { accounts: n, cells, dids, membership, groups, attribution: meta.attribution };
}
