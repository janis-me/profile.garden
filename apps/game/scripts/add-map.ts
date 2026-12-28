// `node scripts/add-map.ts [archive]`: puts the published map into the build (docs/deployment.md). The map is not in
// Git, so its archive comes from the releases of the repository, unless a file is given.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PUBLISHED_MAP, PUBLISHED_MAP_PATH } from '../src/snapshot/published.ts';

const RELEASES = 'https://github.com/janis-me/profile.garden/releases/download';

async function download(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`${res.status} ${url}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

const { version, sha256 } = PUBLISHED_MAP;
const name = `map-${version}`;
const [local] = process.argv.slice(2);
const archive = local ? readFileSync(local) : await download(`${RELEASES}/${name}/${name}.tar.gz`);
const found = createHash('sha256').update(archive).digest('hex');
if (found !== sha256) {
  throw new Error(`the archive of map ${version} has the checksum ${found}, expected ${sha256}`);
}

const target = join(import.meta.dirname, '../dist', PUBLISHED_MAP_PATH);
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
const temporary = mkdtempSync(join(tmpdir(), 'map-'));
try {
  const file = join(temporary, 'map.tar.gz');
  writeFileSync(file, archive);
  execFileSync('tar', ['-xzf', file, '-C', target]);
} finally {
  rmSync(temporary, { recursive: true });
}
console.info(`added map ${version} (${(archive.length / 1e6).toFixed(0)} MB packed)`);
