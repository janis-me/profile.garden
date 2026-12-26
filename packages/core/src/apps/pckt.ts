import { type AtprotoApp, byHandle } from './app.ts';

export const pckt: AtprotoApp = {
  id: 'pckt',
  name: 'pckt',
  about: 'Blog',
  prefixes: ['blog.pckt.'],
  url: byHandle('https://pckt.blog/@'),
};
