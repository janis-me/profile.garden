import { type AtprotoApp, byHandle } from './app.ts';

export const rpgactor: AtprotoApp = {
  id: 'rpgactor',
  name: 'rpg.actor',
  about: 'Game character',
  prefixes: ['actor.rpg.'],
  url: byHandle('https://rpg.actor/'),
};
