import { type AtprotoApp, byHandle } from './app.ts';

export const bookhive: AtprotoApp = {
  id: 'bookhive',
  name: 'BookHive',
  about: 'Books',
  prefixes: ['buzz.bookhive.'],
  url: byHandle('https://bookhive.buzz/profile/'),
};
