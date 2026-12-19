// Downloads the ground textures listed in the manifest (1K JPG from ambientCG) and packs two 512 px images per
// material: `<id>.color.jpg` (colour with ambient occlusion multiplied in) and `<id>.data.jpg` (normal x and y in red
// and green, OpenGL convention, height in blue). Needs ffmpeg and unzip on the PATH; downloads are cached in .cache/.
// Usage: pnpm --filter @profile-garden/assets pack:ground [id ...]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ASSETS } from '../src/manifest.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const SIZE = 512;
const AO_STRENGTH = 0.7;
const only = process.argv.slice(2);

async function download(sourceId: string): Promise<string> {
  const dir = `${root}.cache/${sourceId}`;
  if (existsSync(dir) && readdirSync(dir).some(f => f.endsWith('_Color.jpg'))) {
    return dir;
  }
  mkdirSync(dir, { recursive: true });
  const res = await fetch(`https://ambientcg.com/get?file=${sourceId}_1K-JPG.zip`);
  if (!res.ok) {
    throw new Error(`${sourceId}: HTTP ${res.status}`);
  }
  writeFileSync(`${dir}/source.zip`, new Uint8Array(await res.arrayBuffer()));
  execFileSync('unzip', ['-qo', 'source.zip', '-x', '*.blend', '*.usdc', '*.mtlx', '*.tres'], { cwd: dir });
  return dir;
}

function map(dir: string, name: string): string {
  const file = readdirSync(dir).find(f => f.endsWith(`_${name}.jpg`));
  if (!file) {
    throw new Error(`${dir} has no ${name} map`);
  }
  return `${dir}/${file}`;
}

const ffmpeg = (args: string[]) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]);
const scale = `scale=${SIZE}:${SIZE}:flags=lanczos`;

mkdirSync(`${root}ground`, { recursive: true });
for (const asset of ASSETS.filter(a => a.kind === 'ground-texture' && (!only.length || only.includes(a.id)))) {
  const dir = await download(asset.sourceId);
  const out = `${root}ground/${asset.id}`;
  ffmpeg([
    ...['-i', map(dir, 'Color'), '-i', map(dir, 'AmbientOcclusion')],
    '-filter_complex',
    `[0:v]${scale},format=gbrp[c];[1:v]${scale},format=gbrp[a];` +
      `[c][a]blend=all_mode=multiply:all_opacity=${AO_STRENGTH},format=yuvj444p`,
    ...['-q:v', '2', `${out}.color.jpg`],
  ]);
  // gbrp planes are g, b, r: g from the normal's g, b from the height, r from the normal's r
  const planes = 'map0s=0:map0p=0:map1s=1:map1p=0:map2s=0:map2p=2:format=gbrp';
  ffmpeg([
    ...['-i', map(dir, 'NormalGL'), '-i', map(dir, 'Displacement')],
    '-filter_complex',
    `[0:v]${scale},format=gbrp[n];[1:v]${scale},format=gray[h];[n][h]mergeplanes=${planes},format=yuvj444p`,
    ...['-q:v', '2', `${out}.data.jpg`],
  ]);
  console.log(`packed ${asset.id} from ${asset.sourceId}`);
}
