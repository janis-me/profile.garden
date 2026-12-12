import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    // public/ holds only local snapshots for the dev server; snapshots are deployed on their own
    copyPublicDir: false,
  },
});
