# Handoff

What is not verified, what is missing for a public release, and what could come next. Architecture and decisions are in
`docs/architecture.md`.

The current map is build `2026-12` (2.29 million plots, 1,139 named groups), baked as snapshot `2026-12.2`. After a new
build, run `pnpm --filter @profile-garden/map about`, and check the month in `AboutWindow.tsx` and the four cards in
`NameCards.tsx`, which are copied from the build.

## Not verified yet

- A real phone. A Radeon 610M is the stand-in for the measurements in `docs/architecture.md`.
- Sign-in, saving a plot, a like and a marker, and chat with the narrow scope, on a real account and a public address.
- Posting a picture and the permission for it, on a real account: only tested against a faked server. The share sheet of
  a real phone, and pictures in Safari and Firefox.
- The golden hash in WebKit: it does not start on the dev machine (NixOS library paths), CI runs it.
- The mix of the sounds, and the names of the groups: the owner has to hear and read them.

## Left for a public release

1. Hosting for the game and the 250 MB snapshot (21k chunk files), with compression, and the production
   `oauth-client-metadata.json`, which must list the permissions in `CLIENT_SCOPE` (`plot/auth.ts`).
2. Publish the lexicons before the first release (`docs/lexicons.md`): a project account, two DNS records, `goat`.
3. What an account without a plot gets: most visitors who sign in own nothing on the map.
4. A decision of the owner: whether adult places are shown.
5. After that: the backend with multiplayer, and activity data from Jetstream.

## Next steps

1. Check on real accounts and a phone: likes, markers, a screen on a plot, and posting a picture. Nothing of it was
   written to a real account yet.
2. The next integrations, listed in `docs/integrations.md`: blogs as a newspaper stand, Grain photos as picture frames,
   a radio.
