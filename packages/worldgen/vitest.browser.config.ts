// The golden hash in real browser engines: world generation must give the same bytes in every engine, or players see
// different worlds. Needs Playwright's browsers (PLAYWRIGHT_BROWSERS_PATH; on NixOS also LD_LIBRARY_PATH for them).
// Run: pnpm --filter @profile-garden/worldgen test:browser [--project firefox]
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

const engine = (name: 'chromium' | 'firefox' | 'webkit') => ({
  test: {
    name,
    include: ['tests/golden.test.ts'],
    browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: name }] },
  },
});

export default defineConfig({
  test: { projects: [engine('chromium'), engine('firefox'), engine('webkit')] },
});
