import { type AtprotoApp, byHandle } from './app.ts';

export const sifa: AtprotoApp = {
  id: 'sifa',
  name: 'Sifa',
  about: 'Work',
  prefixes: ['id.sifa.'],
  url: byHandle('https://sifa.id/p/'),
};
