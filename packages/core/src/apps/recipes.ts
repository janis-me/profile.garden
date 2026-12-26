import { type AtprotoApp, byHandle } from './app.ts';

export const recipes: AtprotoApp = {
  id: 'recipes',
  name: 'Recipe Exchange',
  about: 'Recipes',
  prefixes: ['exchange.recipe.'],
  url: byHandle('https://recipe.exchange/profiles/'),
};
