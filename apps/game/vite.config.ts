import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { clientMetadata, METADATA_FILE } from './src/plot/scopes.ts';

const ORIGIN = 'https://profile.garden';

/**
 * Built files have a hash in their name and the map has a version, so they never change. The others are checked on every
 * visit, which is the default.
 */
const HEADERS = `/assets/*
  Cache-Control: public, max-age=31536000, immutable
/map/*
  Cache-Control: public, max-age=31536000, immutable
`;

/** Files of the published site that are not part of the page: the OAuth client and Cloudflare's header rules. */
const siteFiles: Plugin = {
  name: 'site-files',
  apply: 'build',
  generateBundle() {
    const metadata = JSON.stringify(clientMetadata(ORIGIN), null, 2);
    this.emitFile({ type: 'asset', fileName: METADATA_FILE, source: metadata });
    this.emitFile({ type: 'asset', fileName: '_headers', source: HEADERS });
  },
};

export default defineConfig({
  plugins: [react(), siteFiles],
  // atproto OAuth's loopback client redirects to 127.0.0.1, never to localhost (src/plot/auth.ts)
  server: { host: '127.0.0.1' },
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    // public/ holds only local snapshots for the dev server; scripts/add-map.ts adds the published one
    copyPublicDir: false,
    // the credits window links to it
    license: { fileName: 'licenses.md' },
  },
});
