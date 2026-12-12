import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// One project per package with a `tests/` folder, named after the package (`--project @profile-garden/core`).
// A package's own `vitest.config.ts` is the base of its project.
const packages = ['packages', 'apps'].flatMap(group =>
  (existsSync(group) ? readdirSync(group) : [])
    .map(name => `${group}/${name}`)
    .filter(dir => existsSync(`${dir}/tests`) && existsSync(`${dir}/package.json`)),
);

export default defineConfig({
  test: {
    projects: packages.map(dir => ({
      ...(existsSync(`${dir}/vitest.config.ts`) ? { extends: `./${dir}/vitest.config.ts` } : {}),
      root: dir,
      test: {
        name: JSON.parse(readFileSync(`${dir}/package.json`, 'utf8')).name,
        include: ['tests/**/*.test.ts'],
      },
    })),
  },
});
