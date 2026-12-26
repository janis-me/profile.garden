import { type AtprotoApp, byHandle } from './app.ts';

export const rocksky: AtprotoApp = {
  id: 'rocksky',
  name: 'Rocksky',
  about: 'Music',
  prefixes: ['app.rocksky.'],
  url: byHandle('https://rocksky.app/profile/'),
};
