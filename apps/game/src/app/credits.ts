// What the game is made of and whose work it is, for the credits window. The art comes from the list beside the files
// (packages/assets/src/manifest.ts); a test keeps CODE complete against the packages the game depends on.

export interface Credit {
  name: string;
  /** What the game uses it for, or who made it. */
  detail: string;
  license: string;
  url: string;
}

/** Art that is not a file of ours: drawn by others and loaded while playing, or part of a font. */
export const ART: readonly Credit[] = [
  {
    name: 'rpg.actor',
    detail:
      'Characters of players and of the visitors at the start. The art of its character generator is by @isilme.reverie.house',
    license: 'CC BY 4.0',
    url: 'https://rpg.actor',
  },
  {
    name: 'Jersey 10 and Jersey 15',
    detail: 'Fonts, by the Soft Type Project Authors',
    license: 'OFL 1.1',
    url: 'https://github.com/scfried/soft-type-jersey',
  },
];

export const SERVICES: readonly Credit[] = [
  {
    name: 'AT Protocol and Bluesky',
    detail: 'Accounts, names, pictures and messages',
    license: '',
    url: 'https://atproto.com',
  },
  {
    name: 'Streamplace',
    detail: 'Live streams and their player on screens',
    license: '',
    url: 'https://stream.place',
  },
  {
    name: 'Tangled',
    detail: 'Repositories on screens',
    license: '',
    url: 'https://tangled.org',
  },
  {
    name: 'bluesky-follow-graph',
    detail: 'The dataset of who follows whom that places every garden, by the ArtaQuest Foundation',
    license: 'CC BY 4.0',
    url: 'https://huggingface.co/datasets/artaquest/bluesky-follow-graph',
  },
];

export interface CodeCredit extends Credit {
  packages: readonly string[];
}

export const CODE: readonly CodeCredit[] = [
  {
    name: 'three.js',
    detail: '3D graphics',
    license: 'MIT',
    url: 'https://threejs.org',
    packages: ['three'],
  },
  {
    name: 'React',
    detail: 'User interface',
    license: 'MIT',
    url: 'https://react.dev',
    packages: ['react', 'react-dom'],
  },
  {
    name: 'React Three Fiber and Drei',
    detail: 'three.js in React, by Poimandres',
    license: 'MIT',
    url: 'https://github.com/pmndrs/react-three-fiber',
    packages: ['@react-three/fiber', '@react-three/drei'],
  },
  {
    name: 'React Three Rapier',
    detail: 'Physics in React, by Poimandres',
    license: 'MIT',
    url: 'https://github.com/pmndrs/react-three-rapier',
    packages: ['@react-three/rapier'],
  },
  {
    name: 'Rapier',
    detail: 'Physics engine, by Dimforge',
    license: 'Apache 2.0',
    url: 'https://rapier.rs',
    packages: [],
  },
  {
    name: 'ecctrl',
    detail: 'Walking and jumping',
    license: 'MIT',
    url: 'https://github.com/pmndrs/ecctrl',
    packages: ['ecctrl'],
  },
  {
    name: 'zustand',
    detail: 'State',
    license: 'MIT',
    url: 'https://github.com/pmndrs/zustand',
    packages: ['zustand'],
  },
  {
    name: 'Comlink',
    detail: 'Background workers, by Google Chrome Labs',
    license: 'Apache 2.0',
    url: 'https://github.com/GoogleChromeLabs/comlink',
    packages: ['comlink'],
  },
  {
    name: 'atcute',
    detail: 'AT Protocol client and sign-in, by mary-ext',
    license: '0BSD',
    url: 'https://github.com/mary-ext/atcute',
    packages: [
      '@atcute/atproto',
      '@atcute/bluesky',
      '@atcute/client',
      '@atcute/identity',
      '@atcute/identity-resolver',
      '@atcute/lexicons',
      '@atcute/oauth-browser-client',
      '@atcute/tid',
    ],
  },
  {
    name: 'Zod',
    detail: 'Checks of the data we load',
    license: 'MIT',
    url: 'https://zod.dev',
    packages: ['zod'],
  },
  {
    name: 'FastNoise Lite',
    detail: 'Noise for the landscape, by Jordan Peck',
    license: 'MIT',
    url: 'https://github.com/Auburn/FastNoiseLite',
    packages: [],
  },
];
