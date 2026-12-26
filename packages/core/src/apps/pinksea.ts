import { type AtprotoApp, byHandle } from './app.ts';

export const pinksea: AtprotoApp = {
  id: 'pinksea',
  name: 'PinkSea',
  about: 'Drawings',
  prefixes: ['com.shinolabs.pinksea.'],
  url: byHandle('https://pinksea.art/'),
};
