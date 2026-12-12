import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { readSettings } from './settings.ts';

const root = document.getElementById('root');
if (!root) {
  throw new Error('no #root element');
}
createRoot(root).render(
  <StrictMode>
    <App settings={readSettings(location.search, location.href)} />
  </StrictMode>,
);
