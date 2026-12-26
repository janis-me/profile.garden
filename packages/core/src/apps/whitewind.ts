import { type AtprotoApp, byHandle } from './app.ts';

export const whitewind: AtprotoApp = {
  id: 'whitewind',
  name: 'WhiteWind',
  about: 'Blog',
  prefixes: ['com.whtwnd.'],
  url: byHandle('https://whtwnd.com/'),
};
