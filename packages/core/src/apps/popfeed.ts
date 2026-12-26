import { type AtprotoApp, byHandle } from './app.ts';

export const popfeed: AtprotoApp = {
  id: 'popfeed',
  name: 'Popfeed',
  about: 'Films, books and games',
  prefixes: ['social.popfeed.'],
  url: byHandle('https://popfeed.social/profile/'),
};
