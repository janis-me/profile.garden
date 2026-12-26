// Downloads the packs of recordings in the manifest and writes sounds/<id>-<n>.mp3: one channel, silence cut at both
// ends, and all equally loud, so the game alone decides how loud a sound is. MP3, because every browser plays it.
// Needs ffmpeg and unzip on the PATH; downloads are cached in .cache/. Usage:
// pnpm --filter @profile-garden/assets pack:sounds
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ASSETS, SOUND_PACKS } from '../src/manifest.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const RATE = 44_100;
/** Loudness (RMS) of the loudest 50 ms, and the most a single sample may reach. */
const LOUDNESS = 0.2;
const PEAK = 0.9;
/** Quieter than this share of the loudest sample is silence. */
const SILENCE = 0.02;
/** The end fades out over this many samples, so the cut does not click. */
const FADE = 400;

type Pack = (typeof SOUND_PACKS)[keyof typeof SOUND_PACKS];

async function unpack(name: string, { archive }: Pack): Promise<string> {
  const dir = `${root}.cache/sounds-${name}`;
  if (!existsSync(dir)) {
    const res = await fetch(archive);
    if (!res.ok) {
      throw new Error(`${archive}: HTTP ${res.status}`);
    }
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/source.zip`, new Uint8Array(await res.arrayBuffer()));
    execFileSync('unzip', ['-qoj', 'source.zip', '*.ogg'], { cwd: dir });
  }
  return dir;
}

function decode(file: string): Float32Array {
  const raw = execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-i',
    file,
    '-ac',
    '1',
    '-ar',
    `${RATE}`,
    '-f',
    'f32le',
    '-',
  ]);
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
}

function loudness(samples: Float32Array): number {
  const window = RATE / 20;
  let most = 0;
  for (let from = 0; from === 0 || from + window <= samples.length; from += window / 2) {
    const part = samples.subarray(from, from + window);
    most = Math.max(most, Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length));
  }
  return most;
}

function master(samples: Float32Array): Float32Array {
  const peak = samples.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  const heard = (v: number) => Math.abs(v) > peak * SILENCE;
  const cut = samples.slice(samples.findIndex(heard), samples.findLastIndex(heard) + 1);
  const gain = Math.min(LOUDNESS / loudness(cut), PEAK / peak);
  return cut.map((v, i) => v * gain * Math.min(1, (cut.length - i) / FADE));
}

mkdirSync(`${root}sounds`, { recursive: true });
for (const [name, pack] of Object.entries(SOUND_PACKS)) {
  const dir = await unpack(name, pack);
  const files = readdirSync(dir);
  for (const a of ASSETS.filter(x => x.kind === 'sound' && x.url === pack.url)) {
    a.sourceId.split(', ').forEach((recording, i) => {
      if (!files.includes(`${recording}.ogg`)) {
        throw new Error(`${pack.source} has no ${recording}`);
      }
      execFileSync(
        'ffmpeg',
        [
          '-loglevel',
          'error',
          '-y',
          '-f',
          'f32le',
          '-ar',
          `${RATE}`,
          '-ac',
          '1',
          '-i',
          '-',
          '-b:a',
          '64k',
          `${root}${a.files[i]}`,
        ],
        { input: new Uint8Array(master(decode(`${dir}/${recording}.ogg`)).buffer) },
      );
    });
  }
}
console.log('wrote sounds/');
