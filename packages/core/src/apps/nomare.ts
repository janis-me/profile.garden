import type { AtprotoApp } from './app.ts';

/** A dating app, called DateSky before. */
export const nomare: AtprotoApp = {
  id: 'nomare',
  name: 'Nomare',
  about: 'Dating',
  prefixes: ['app.nomare.', 'app.datesky.'],
  url: ({ did }) => `https://nomare.net/profile/${encodeURIComponent(did)}`,
  sensitive: true,
};
