import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // atproto OAuth's loopback client redirects to 127.0.0.1, never to localhost (src/plot/auth.ts)
  server: { host: '127.0.0.1' },
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    // public/ holds only local snapshots for the dev server; snapshots are deployed on their own
    copyPublicDir: false,
    // the credits window links to it
    license: { fileName: 'licenses.md' },
  },
});
