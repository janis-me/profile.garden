import { type AtprotoApp, byHandle } from './app.ts';

export const blento: AtprotoApp = {
  id: 'blento',
  name: 'Blento',
  about: 'Personal page',
  prefixes: ['app.blento.'],
  url: byHandle('https://blento.app/'),
};
