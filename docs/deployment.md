# Deployment

The game runs at `https://profile.garden` as a Cloudflare Worker without code of its own: it only serves files
(`apps/game/wrangler.jsonc`), the build and the map. Cloudflare does not charge for such requests and does not limit
them, so there is no usage that could cost anything. Workers Builds, the Git integration of Cloudflare, deploys it on
every push to `main`.

The map has about 9,600 files with 250 MB, so it is not in Git. It is an archive in a release of this repository.
`apps/game/src/snapshot/published.ts` names the version the game plays on and the checksum of the archive, and
`apps/game/scripts/add-map.ts` puts it into the build before each deploy, under `/map/<version>/`. So going back to an
older version of the game brings its map back.

The free plan takes 20,000 files with up to 25 MiB each. That is why a chunk file holds 2 x 2 data chunks
(`packages/core/src/snapshot.ts`). Cloudflare compresses JSON on the way; `macro.bin` is stored compressed, because it
does not do that for binary files. A start of the game reads 13 files of the map, 0.8 MB compressed.

## Setup, once

1. Publish the map (below).
2. Free the address `profile.garden` if another Worker or a DNS record has it. The Worker gets it at its first deploy.
3. In the dashboard, under Workers & Pages, create a Worker from the Git repository:

   | Setting                   | Value                                             |
   | ------------------------- | ------------------------------------------------- |
   | Name                      | `profile-garden`, the same as in `wrangler.jsonc` |
   | Production branch         | `main`                                            |
   | Root directory            | empty (the top of the repository)                 |
   | Build command             | `pnpm --filter @profile-garden/game build`        |
   | Deploy command            | `pnpm --filter @profile-garden/game run deploy`   |
   | Builds for other branches | off                                               |

   Node and pnpm come from `.nvmrc` and `packageManager`. No variables or secrets are needed.

Cloudflare does not wait for the checks on GitHub. A push that fails there is deployed all the same if it builds, so
merge only what has passed.

## A new map

Never change the files of a published version: browsers keep them for a year, and markers of players belong to a version
by its name.

1. Pack the snapshot:

   ```sh
   cd packages/map/data
   mkdir -p archives
   tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -C snapshots/2026-12.2 -cf - . \
     | gzip -9n > archives/map-2026-12.2.tar.gz
   sha256sum archives/map-2026-12.2.tar.gz
   ```

2. Publish the archive. The release and the file must have these names:

   ```sh
   gh release create map-2026-12.2 archives/map-2026-12.2.tar.gz --title "Map 2026-12.2" --latest=false \
     --notes "The world the game plays on, see docs/deployment.md."
   ```

3. Write the version and the checksum into `apps/game/src/snapshot/published.ts` and merge that to `main`.

A page that is still open then asks for files of the old map, which are gone, and has to be loaded again.

To try the whole site locally, with the archive from the disk:

```sh
cd apps/game
pnpm build
pnpm add-map ../../packages/map/data/archives/map-2026-12.2.tar.gz
pnpm exec wrangler dev
```

## Sign-in

`oauth-client-metadata.json` is written by the build from `apps/game/src/plot/scopes.ts`. It is only valid for
`https://profile.garden`, so sign-in does not work on any other address of the build.
