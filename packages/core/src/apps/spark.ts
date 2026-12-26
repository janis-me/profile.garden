import { type AtprotoApp, byHandle } from './app.ts';

export const spark: AtprotoApp = {
  id: 'spark',
  name: 'Spark',
  about: 'Videos',
  prefixes: ['so.sprk.'],
  url: byHandle('https://sprk.so/profile/'),
};
