import { type AtprotoApp, byHandle } from './app.ts';

export const teal: AtprotoApp = {
  id: 'teal',
  name: 'teal.fm',
  about: 'Music',
  prefixes: ['fm.teal.'],
  url: byHandle('https://teal.fm/profile/'),
};
