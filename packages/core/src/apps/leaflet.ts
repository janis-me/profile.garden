import { type AtprotoApp, byHandle } from './app.ts';

export const leaflet: AtprotoApp = {
  id: 'leaflet',
  name: 'Leaflet',
  about: 'Blog',
  prefixes: ['pub.leaflet.'],
  url: byHandle('https://leaflet.pub/p/'),
};
