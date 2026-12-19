// Writes CREDITS.md from the manifest. Usage: pnpm --filter @profile-garden/assets credits
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ASSETS } from '../src/manifest.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

const rows = ASSETS.map(
  a => `| ${a.id} | [${a.source} ${a.sourceId}](${a.url}) | ${a.author} | ${a.license} | ${a.changes} |`,
);

writeFileSync(
  `${root}CREDITS.md`,
  [
    '# Art credits',
    '',
    'Third-party assets in this package. Generated from `src/manifest.ts` by `pnpm --filter @profile-garden/assets credits`;',
    'do not edit by hand.',
    '',
    '| Asset | Source | Author | Licence | Changes |',
    '| ----- | ------ | ------ | ------- | ------- |',
    ...rows,
    '',
  ].join('\n'),
);
console.log(`wrote CREDITS.md with ${ASSETS.length} assets`);
