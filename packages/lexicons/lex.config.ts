import { defineLexiconConfig } from '@atcute/lex-cli';

export default defineLexiconConfig({
  lexicons: ['lexicons/**/*.json'],
  dependencies: {
    outdir: 'lexicons-vendor/',
    clean: true,
    // only the sprite: actor.rpg.stats is currently published in a form the resolver rejects
    sources: [{ type: 'atproto', mode: 'nsids', nsids: ['actor.rpg.sprite'] }],
  },
  generate: {
    outdir: 'src/generated/',
    clean: true,
    imports: ['@atcute/atproto'],
    // the repo imports with .ts extensions so plain Node (the bake) can run the sources
    modules: { importSuffix: '.ts' },
  },
});
