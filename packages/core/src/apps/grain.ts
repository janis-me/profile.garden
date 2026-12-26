import { type AtprotoApp, byHandle } from './app.ts';

export const grain: AtprotoApp = {
  id: 'grain',
  name: 'Grain',
  about: 'Photos',
  prefixes: ['social.grain.'],
  url: byHandle('https://grain.social/profile/'),
};
