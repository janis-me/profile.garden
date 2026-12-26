import { type AtprotoApp, byHandle } from './app.ts';

export const linkat: AtprotoApp = {
  id: 'linkat',
  name: 'Linkat',
  about: 'Links',
  prefixes: ['blue.linkat.'],
  url: byHandle('https://linkat.blue/'),
};
