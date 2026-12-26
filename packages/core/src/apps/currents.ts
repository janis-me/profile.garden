import { type AtprotoApp, byHandle } from './app.ts';

export const currents: AtprotoApp = {
  id: 'currents',
  name: 'Currents',
  about: 'Saved pictures',
  prefixes: ['is.currents.'],
  url: byHandle('https://currents.is/profile/'),
};
