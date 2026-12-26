import { type AtprotoApp, byHandle } from './app.ts';

export const frontpage: AtprotoApp = {
  id: 'frontpage',
  name: 'Frontpage',
  about: 'Links',
  prefixes: ['fyi.unravel.frontpage.', 'fyi.frontpage.'],
  url: byHandle('https://frontpage.fyi/profile/'),
};
