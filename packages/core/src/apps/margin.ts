import { type AtprotoApp, byHandle } from './app.ts';

export const margin: AtprotoApp = {
  id: 'margin',
  name: 'Margin',
  about: 'Notes on the web',
  prefixes: ['at.margin.'],
  url: byHandle('https://margin.at/profile/'),
};
