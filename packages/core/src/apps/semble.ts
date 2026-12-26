import { type AtprotoApp, byHandle } from './app.ts';

export const semble: AtprotoApp = {
  id: 'semble',
  name: 'Semble',
  about: 'Collections',
  prefixes: ['network.cosmik.'],
  url: byHandle('https://semble.so/profile/'),
};
