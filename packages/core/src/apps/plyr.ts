import { type AtprotoApp, byHandle } from './app.ts';

export const plyr: AtprotoApp = {
  id: 'plyr',
  name: 'plyr.fm',
  about: 'Own music',
  prefixes: ['fm.plyr.'],
  url: byHandle('https://plyr.fm/u/'),
};
