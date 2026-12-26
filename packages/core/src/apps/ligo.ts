import { type AtprotoApp, byHandle } from './app.ts';

export const ligo: AtprotoApp = {
  id: 'ligo',
  name: 'ligo.at',
  about: 'Links',
  prefixes: ['at.ligo.'],
  url: byHandle('https://ligo.at/@'),
};
