import { type AtprotoApp, byHandle } from './app.ts';

export const postgame: AtprotoApp = {
  id: 'postgame',
  name: 'Postgame',
  about: 'Video games',
  prefixes: ['at.postgame.'],
  url: byHandle('https://postgame.at/'),
};
