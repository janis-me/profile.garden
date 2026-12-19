import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { restoreReturnQuery } from './plot/auth.ts';
import { readUrl, usePrefs } from './settings.ts';

restoreReturnQuery();
const options = readUrl(location.search, location.href);
if (options.debug) {
  usePrefs.getState().setDebug('stats', true);
  usePrefs.getState().setDebug('colliders', true);
}
const root = document.getElementById('root');
if (!root) {
  throw new Error('no #root element');
}
createRoot(root).render(
  <StrictMode>
    <App options={options} />
  </StrictMode>,
);
