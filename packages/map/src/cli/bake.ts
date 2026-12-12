// `pnpm --filter @profile-garden/map bake <build>/export <snapshot-dir> [--seed n] [--version name]`
import { parseArgs } from 'node:util';
import { bake } from '../bake/index.ts';
import { readExport } from '../bake/input.ts';
import { writeSnapshot } from '../bake/write.ts';

const DEFAULT_SEED = 20261209;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { seed: { type: 'string' }, version: { type: 'string' } },
});
const [exportDir, outDir] = positionals;
if (!(exportDir && outDir)) {
  console.error('usage: bake <build>/export <snapshot-dir> [--seed n] [--version name]');
  process.exit(2);
}
const seed = values.seed === undefined ? DEFAULT_SEED : Number(values.seed);
const started = performance.now();
const input = readExport(exportDir);
const snap = bake(input, {
  seed,
  snapshotVersion: values.version ?? new Date().toISOString().slice(0, 10),
  log: message => console.info(message),
});
const bytes = writeSnapshot(outDir, snap);
console.info(
  `wrote ${snap.chunks.size} chunk files and ${snap.shards.length} DID shards, ${(bytes / 1e6).toFixed(1)} MB, in ${Math.round(performance.now() - started)} ms -> ${outDir}`,
);
