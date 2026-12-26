import type { AtprotoApp } from './app.ts';

/** Its events and answers are in the shared calendar lexicon, which other event apps write too. */
export const smokesignal: AtprotoApp = {
  id: 'smokesignal',
  name: 'Smoke Signal',
  about: 'Events',
  prefixes: ['events.smokesignal.', 'community.lexicon.calendar.'],
  url: ({ did }) => `https://smokesignal.events/${encodeURIComponent(did)}`,
};
