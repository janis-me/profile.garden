# 21 - atproto app integration: login, own records, lexicons, integrations, rpg.actor

Status: research, 2026-12-19. Builds on `00-brief.md`, `20-atproto-data.md` and the backend decision in
`docs/architecture.md`. Where this file and section 8 or 9 of `20-atproto-data.md` disagree, this file is newer.
"Measured" means queried by us on 2026-12-19. "Unverified" and "speculation" are marked.

## TL;DR (decisions for the builder)

1. **Client first, with a small indexer later.** The browser does everything that is about one account: sign in,
   write the player's own records, read any account's records from its PDS, read Bluesky data from the public
   AppView. Only three things need a server: knowing *which* of 2.4M plots have a customization (an index),
   multiplayer, and per-chunk batching. That matches the planned hono backend.
2. **Sign-in: atproto OAuth as a public browser client** with `@atcute/oauth-browser-client` 6.0.1. Browsing stays
   anonymous. Login is asked for only when a player wants to customize or play with others. Request granular scopes
   (`repo:garden.profile.*` records, later one `rpc:` scope for the backend), never `transition:generic`.
3. **Our data lives in the player's repo** as one public record, `garden.profile.plot` (rkey `self`), with plot
   style and a list of placed items. No character record: the game uses the player's `actor.rpg.sprite` directly.
   No blobs in v1. **Superseded in detail by `22-lexicon-design.md`**, which replaces the three-record draft in
   section 3 below.
4. **Consent is placement.** A data-bound item (a post board, a blog shelf) shows the owner's public data only because
   the owner placed it on the plot. Only the account can write that record. Removing the item or deleting the record
   revokes it at once. No other path, and no defaults that show anything.
5. **Lexicons**: JSON in a `packages/lexicons` package, TypeScript types generated with `@atcute/lex-cli` 4.0.0,
   untrusted records validated with `safeParse` from `@atcute/lexicons`. Published as `com.atproto.lexicon.schema`
   records in the project account's repo plus DNS TXT `_lexicon.profile.garden`. Only additive changes. A breaking
   change gets a new NSID.
6. **Integrations are read in the browser, lazily**: only when a player opens or stands on a plot, never for every
   plot in view. stream.place, standard.site blogs, Bluesky posts and teal.fm all have a CORS-open read path
   (measured).
7. **rpg.actor works as a player character**: read `actor.rpg.sprite/self` and its blob from the player's PDS (CORS
   `*`, measured), render a camera-facing quad inside `<Ecctrl>`, drive the walk cycle from ecctrl's animation state.
   Generator sprites are CC BY 4.0 and need a credit line.
8. **Multiplayer auth: service auth JWTs.** The browser asks its PDS for a short JWT
   (`com.atproto.server.getServiceAuth`, `aud` = our backend's `did:web`), the backend verifies it with
   `@atcute/xrpc-server` and opens a WebSocket session. Positions and other live state never go to a repo.
9. **Indexer (backend phase)**: Tap with `TAP_SIGNAL_COLLECTION=garden.profile.plot` backfills and follows exactly
   the accounts that use profile.garden. It can also replace the planned Jetstream consumer for account status and
   the exclusion list.

---

## 1. How an atproto app is built, and where profile.garden fits

The standard model (Statusphere tutorial, backfilling guide):

```
browser --OAuth--> user's PDS (writes records)
user's PDS --> relay (firehose) --> app's ingester (Tap / Jetstream) --> app's own index --> app's reads
```

- Writes always go to the user's PDS through OAuth. The app never stores a "copy first, sync later" version.
- Reads in big apps come from the app's own index, not from PDSes. The Statusphere tutorial reads only its own DB and
  shows a new write only after its ingester saw it. So **indexing lag is normal**, and the UI shows the player's own
  pending write optimistically until the index catches up.
- Apps without their own index exist. Red Dwarf (reddwarf.app) reads every account's records straight from its PDS
  through Slingshot, and uses Constellation for backlinks. The cost: no global queries, many small requests, and
  dependence on PDS uptime and on community infrastructure (microcosm).

What this means for us. Everything we need about **one** account can be read from the client:

| Need | Read path (all CORS `*`, measured) | Notes |
| --- | --- | --- |
| Bluesky profile, handle, avatar, labels | `public.api.bsky.app` `app.bsky.actor.getProfiles` | already in `@profile-garden/core` |
| Our records of an account | `com.atproto.repo.getRecord` on its PDS, or Slingshot `getRecord` | needs DID -> PDS resolution |
| Other apps' records | `com.atproto.repo.listRecords` on its PDS | newest first |
| Which apps an account uses | `com.atproto.repo.describeRepo` on its PDS | lists collections; the AppView returns 501 |
| Backlinks ("who visited this plot") | Constellation `blue.microcosm.links.getBacklinks` | community service |

What the client **cannot** do alone:

1. **Know which plots have a `garden.profile.plot` record**, cheaply. Asking each owner's PDS works but costs about
   64 mostly empty requests per view. Better: `com.atproto.sync.listReposByCollection?collection=garden.profile.plot`
   on the relay is CORS `*` (tested 2026-12-19; it returned all 1,449 `actor.rpg.sprite` DIDs in one call), so the
   client loads the full list at startup while adoption is small. The client fetches records only for those plots,
   and always for the logged-in player. Phase 2: the backend serves per-chunk batches from its index.
2. **Multiplayer**, and any shared live state.
3. **Ranking or counting across accounts** (popular plots, visit counts). Constellation can count backlinks per
   record from the client, but that puts a community service in our critical path (speculation on its limits).

Fresh customizations between bakes: a player who customizes appears for others only after the next bake (phase 1)
or within seconds (phase 2, indexer). The player's own plot always shows their newest record, because their client
reads it directly after writing.

### Good-citizen rules

- Respect account status everywhere (`deleted`, `deactivated`, `takendown`, `suspended`): hide at once. Already
  handled for profiles; apply the same to our records and integrations.
- Respect `!no-unauthenticated` for logged-out viewers, for **all** content of that account, integrations included.
  Bluesky asks apps to honor it wherever they render content for logged-out users. Open question 3 covers logged-in
  viewers.
- Do not hammer PDSes. Bluesky PDS hosts allow 3000 requests per 5 minutes per IP (measured in `20`); small
  self-hosted PDSes may allow far less. Cache by DID with a TTL, prefer Slingshot for single records, and load
  integrations only on interaction.
- User-generated text that other players see (a sign on a plot) makes us an app with user-generated content. The
  Bluesky Developer Guidelines then ask for a way to report content and a contact address. Plan a "report this plot"
  link and a hide list before sign text ships.

## 2. Sign-in (OAuth)

Facts from the OAuth spec (atproto.com/specs/oauth):

- PKCE (S256), PAR and DPoP are mandatory for every client. Access tokens live 5 to 30 minutes and are refreshed by
  the library.
- **Public client** (a static SPA): no secret. Session and refresh tokens limited to **2 weeks**. After that the
  player signs in again.
- **Confidential client** (a backend holding a key, "BFF"): `token_endpoint_auth_method: private_key_jwt`, `jwks_uri`.
  Refresh tokens up to 180 days, total session may be unlimited.
- `client_id` is the https URL of the client metadata JSON. Required fields: `client_id`, `grant_types` (with
  `authorization_code`, plus `refresh_token`), `scope` (every scope we will ever request), `response_types` (`code`),
  `redirect_uris`, `dpop_bound_access_tokens: true`. For a browser app: `application_type: "web"`,
  `token_endpoint_auth_method: "none"`.
- Local development: the loopback client `http://localhost` (no port in the `client_id`, redirect via
  `http://127.0.0.1:<port>/`), which needs no hosted metadata.
- bsky.social's authorization server lists `prompt_values_supported` including `create` (measured). So "Sign in"
  can offer "create an account" for people without an atproto account.

### Recommendation

- **Phase 1: public client in the browser**, `@atcute/oauth-browser-client` 6.0.1 (it plugs into the `@atcute/client`
  we already use; `@atproto/oauth-client-browser` 0.6.1 is the official alternative and about three times larger
  unpacked). Flow: `configureOAuth({ metadata, identityResolver })`, `createAuthorizationUrl({ target, scope })`,
  redirect, `finalizeAuthorization(params)` on return, `getStoredSession(did)` on later visits, `OAuthUserAgent` as the
  handler for a `Client`. Host `https://profile.garden/oauth-client-metadata.json`.
- Two weeks per session is fine for a game you open now and then. Move to a BFF (`@atcute/oauth-node-client` 3.1.0 in
  the hono backend) only if re-login turns out to annoy players, or if the backend must write records for players
  when they are offline. We know of no feature that needs that.
- Handle resolution in the browser cannot use DNS. Use an XRPC resolver against `public.api.bsky.app` (Bluesky sees
  the lookups) or Slingshot.

### Scopes

Syntax from atproto.com/specs/permission. Request only what is needed, and add scopes progressively (the
permission-requests guide describes upgrading a session later).

```
atproto
repo:garden.profile.plot repo:garden.profile.showcase repo:garden.profile.character
rpc:garden.profile.game.join?aud=did:web:profile.garden%23garden_game   (later, multiplayer)
```

- Once the three records are stable, publish a **permission set** `garden.profile.authPlayer` (a lexicon of type
  `permission-set`, published like any lexicon) and request `include:garden.profile.authPlayer`. The consent screen
  then shows our own title and description instead of a list of NSIDs.
- `blob:` scopes cannot be part of a permission set and are not needed while we store no blobs.
- bsky.social's metadata lists only `atproto` and the `transition:*` scopes in `scopes_supported` (measured). The
  official Statusphere tutorial requests `repo:xyz.statusphere.status`, and the guides call granular scopes the
  normal path. **Verify with a real login on a bsky.social account and one third-party PDS before relying on it.**

## 3. Our records

### Rules from the spec and style guide

- NSIDs: `garden.profile.<name>`, singular nouns, lowerCamelCase fields, no `.record` suffix. Shared types in
  `garden.profile.defs`.
- Record keys: `literal:self` for "one per account" records. `tid` for many-per-account records.
- `knownValues` (open list) instead of `enum` for every style or kind, so a newer client can add values without
  making old records invalid for old clients. Old clients render an unknown value as the default.
- Open unions (`type: union`, not `closed`) for lists of variants, each variant with `$type`. New variants can be
  added later.
- `maxGraphemes` for user-visible text, plus `maxLength` in bytes.
- All fields optional except `createdAt`/`updatedAt` where wanted. Off-schema fields must be ignored and passed
  through, never rejected.
- Records are public. Nothing secret, nothing that only makes sense privately, goes into them. atproto "spaces"
  (permissioned data) are in alpha since 2026-08-20 and not for production.

### Proposed records (shapes, not final)

`garden.profile.plot` (key `literal:self`): the look of the plot.

```jsonc
{
  "$type": "garden.profile.plot",
  "layout": "cottage",            // knownValues: cottage, kitchenGarden, orchard, patio, rockery, meadow
  "fence": { "style": "picket", "color": "#c8a27a" },
  "ground": "lawn",               // knownValues
  "sign": { "text": "Welcome!" }, // maxGraphemes 40
  "decorations": [{ "kind": "birdbath", "slot": 3 }], // maxLength 16, slot 0-15
  "updatedAt": "2026-12-19T12:00:00Z"
}
```

`garden.profile.showcase` (key `literal:self`): the opt-in list. Each item is a variant of an open union in
`garden.profile.defs`, so new integrations are new variants.

```jsonc
{
  "$type": "garden.profile.showcase",
  "items": [
    { "$type": "garden.profile.defs#bskyPosts", "filter": "posts_no_replies", "count": 3 },
    { "$type": "garden.profile.defs#livestream" },                       // stream.place
    { "$type": "garden.profile.defs#blog", "publication": "at://did:plc:.../site.standard.publication/3l..." },
    { "$type": "garden.profile.defs#music" }                             // teal.fm
  ],
  "updatedAt": "2026-12-19T12:00:00Z"
}
```

`garden.profile.character` (key `literal:self`): how the player looks to others.

```jsonc
{
  "$type": "garden.profile.character",
  "appearance": { "$type": "garden.profile.defs#rpgActorSprite" }, // or #basic { "color": "#d9663c" }
  "updatedAt": "2026-12-19T12:00:00Z"
}
```

Why three records instead of one: they change for different reasons, and the showcase is the consent record, which
should be easy to read, audit and delete on its own. This is the "sidecar" pattern from the lexicon guide.
`#rpgActorSprite` has no fields and means "read my `actor.rpg.sprite/self`". It does not use a `strongRef`, because a
strongRef pins one version (CID), and a player who edits the sprite on rpg.actor expects the new one.

Later ideas, not designed: `garden.profile.visit` (key `tid`, `subject` = a plot owner's DID, written when a logged-in
player signs a guest book). It is public, so it is a social act like a like, and the UI must say so.

### Validation of other people's records

Every record we read was written by someone else, so treat it as untrusted:

1. Check `$type`, then `safeParse` with the generated schema.
2. An invalid record counts as absent (spec: do not repair it). Render the default plot.
3. Clamp what the schema cannot express (colours from a palette, decoration count), and render all text as text,
   never as HTML.

### Evolution and migration

- Allowed: add optional fields, add `knownValues` entries, add variants to open unions.
- Not allowed: rename or remove fields, change a type, change limits, change a closed union. Bluesky's pinned-posts
  post shows the cost of getting this wrong: changing a field from string to strongRef made old records invalid.
- A breaking change gets a new NSID (`garden.profile.plotV2`). The client reads the new NSID first and falls back to
  the old one. The record is rewritten in the new format the next time the player saves, never silently in the
  background (we only hold a session while the player is there anyway). Leaflet's move from `pub.leaflet.*` to
  `site.standard.*` worked this way: old records stay readable, active users migrate first.
- Because there is no way to update every record on the network, design the first version small and flat, and add
  fields rather than restructure.

### Tooling

- `packages/lexicons`: `lexicons/garden/profile/*.json`, generated TypeScript via `@atcute/lex-cli` 4.0.0
  (`lex.config.ts` with `defineLexiconConfig`, commands `generate`, `pull`, `check`). `lex-cli pull` fetches
  third-party lexicons that have no npm package (rpg.actor, stream.place, teal.fm).
- Ready-made type packages: `@atcute/bluesky` 5.0.2, `@atcute/standard-site` 3.0.0, `@atcute/tangled` 4.0.2,
  `@atcute/leaflet` 3.0.1, `@atcute/whitewind` 5.0.0, `@atcute/frontpage` 4.0.0.
- Publishing: `goat lex publish` (Bluesky's CLI; it also lints and checks evolution). goat has to come from nix.
  Then DNS TXT `_lexicon.profile.garden` = `did=<project account DID>`. Check the exact TXT name against the
  publishing guide before setting it.

## 4. Integrations (opt-in, public data only)

General rules:

- Show an integration only if the account's `garden.profile.showcase` lists it, the account is visible (status and
  `!no-unauthenticated` checks), and the data source returns it.
- Load on interaction (the plot panel opens, or the player stands on the plot), at most a few items, cached per DID
  for minutes. Never for every plot in view.
- Respect labels on content. `getAuthorFeed` returns post labels; hide labeled media and adult content in v1.
- Never put HTML from a record or an oEmbed response into our DOM. Use text, or the provider's iframe.

Read paths (measured 2026-12-19; activity = UFOs default window, last 7 days):

| Integration | NSID / endpoint | Read path | Week: creates / DIDs |
| --- | --- | --- | --- |
| Bluesky posts | `app.bsky.feed.getAuthorFeed?actor=&filter=posts_no_replies&limit=3` | public AppView, CORS `*` | 23.8M / 1.26M |
| Bluesky post embed | `embed.bsky.app/oembed?url=...` | iframe only; returns 403 for `!no-unauthenticated` | |
| stream.place live now | `stream.place/xrpc/place.stream.live.getLiveUsers?limit=100` | CORS `*`, one call per minute for the whole game; filter by DID | 3 streams live at test time |
| stream.place playback | `place.stream.playback.getLivePlaylist?streamer=<did>` (HLS), or iframe `stream.place/embed/<handle>` | CORS `*` (GET only) | |
| Blog (standard.site) | `site.standard.document` via `listRecords`; URL = publication `url` + document `path` | PDS, CORS `*` | 164.8k / 4,784 |
| Blog (Leaflet legacy) | `pub.leaflet.document` | PDS | 132 / 6 |
| Blog (WhiteWind) | `com.whtwnd.blog.entry` | PDS | 718 / 93 |
| Music (teal.fm) | `fm.teal.feed.play` (not `fm.teal.alpha.*`) | PDS | 3.06M / 544 |
| Events (Smoke Signal) | `community.lexicon.calendar.event` | PDS | 5,545 / 91 |
| Books (Bookhive) | `buzz.bookhive.book` | PDS | 6,724 / 138 |
| Photos (Grain) | `social.grain.gallery`, `social.grain.photo` | PDS | 904 / 96 |
| Short video (Spark) | `so.sprk.feed.post` | PDS | 48.3k / 5,823 |
| Code (Tangled) | `sh.tangled.repo` | PDS | 4 / 15 |

Notes:

- A stream.place livestream record has `title`, `createdAt`, optional `endedAt` and `lastSeenAt`. "Live now" comes from
  `getLiveUsers`, not from the record. Show a "live" marker over the plot from that one global list. That marker is
  the only integration worth showing at a distance.
- `describeRepo` can prefill the showcase editor: show only the integrations whose collections exist in the player's
  repo. That needs no extra lookups for other players.
- Start with four: Bluesky posts, stream.place live, standard.site blog, teal.fm. They cover most activity and each
  needs one request. Add others as new union variants.

## 5. rpg.actor as the player character

Measured and read from the lexicons (`rpg.actor/lexicons/*.json`, record of a real account):

- `actor.rpg.sprite`, key `literal:self`. Required `spriteSheet` (PNG blob, at most 10 MB) and `createdAt`. Common
  sheet: 144 x 192 px, 3 columns x 4 rows, 48 x 48 frames. Optional geometry and playback: `rows`, `columns`,
  `frameWidth`, `frameHeight`, `directionRows` (down 0, left 1, right 2, up 3), `frameOrder` (default `[0,1,2,1]`),
  `idleFrame`, `animationSpeed` (ms per frame, lexicon default 200), `loop`, `anchor` (default x 0.5, y 1 = feet),
  `displayScale`. Extras: named `animations` with their own geometry, `emoteSheets` (the tested record had 16+
  emotes), `source` (AT-URI of the generator record), `isCustom`.
- Read path: `getRecord` on the player's PDS, then `com.atproto.sync.getBlob?did=&cid=`. On Bluesky PDSes getBlob
  answers 307 to a presigned R2 URL that lives 60 s and sends `Access-Control-Allow-Origin: *` (measured). So
  `fetch` -> `createImageBitmap` -> texture works in WebGL and WebGPU. Cache by blob CID.
- rpg.actor's own API (`rpg.actor/api/...`) has per-IP rate limits (90/min for lists) and asks bigger projects to
  run their own consumer. We do not need it; the PDS read is enough.
- Adoption: `rpg.actor/api/stats` reports 1,771 actors. It is small, but it is the player's own choice, so coverage
  does not matter as much as it did for decorating every plot (`20`, section 9).
- License: generator sprites are "free to use ... under the CC BY 4.0 license", credit "@isilme.reverie.house".
  Uploaded custom sprites (`isCustom`) are the uploader's responsibility. Add the credit to the game's credits page,
  and treat custom sprites like any other user content (report path).
- No 3D format exists. The Godot add-on also renders the 2D sheet as a billboard in 3D.

### With ecctrl (installed 2.0.2)

- ecctrl moves a Rapier capsule. Whatever is a child of `<Ecctrl>` is the visible body, so the sprite replaces the
  capsule mesh in `apps/game/src/player/Walker.tsx`.
- ecctrl ships `EcctrlAnimationStateController` and `useEcctrlAnimationStore` with the states `IDLE`, `WALK`, `RUN`,
  `JUMP_START`, `JUMP_IDLE`, `JUMP_FALL`, `JUMP_LAND`. The handle also exposes `movingDirection`, `moveSpeed`,
  `isOnGround` and `currQuat`.
- Rendering: a quad that turns around Y only (cylindrical billboard), so it stands upright on slopes. ecctrl rotates
  its body toward the movement, so the quad cancels that rotation every frame. Row = the direction of
  `movingDirection` relative to the camera. Column = `frameOrder` at `animationSpeed`, faster when running. `IDLE`
  uses `idleFrame`. Jump states use a named animation if the record has one, otherwise the idle frame.
  `NearestFilter`, sRGB, height from `displayScale` and frame size, feet at `anchor`.
- Remote players later use the same component, fed from the backend's position messages instead of ecctrl.
- **Shadows**: a camera-facing quad casts a thin shadow when the sun comes from the side. Options, cheapest first:
  (a) a soft blob shadow under the feet, (b) alpha-tested material so the shadow has the character's outline,
  (c) an extra shadow-only quad that faces the sun. It is unverified how three's WebGPU renderer handles alpha test
  and shadow-only materials in the shadow pass. **Prototype this before committing.**

## 6. Multiplayer and our own backend

- Live state (positions, chat, presence) does not belong in repos: repos are permanent, public and replicated to every
  relay. Only things a player would want to keep (customization, a guest-book entry) are records.
- **Auth with service JWTs**:
  1. The backend has a DID: `did:web:profile.garden`, served at `https://profile.garden/.well-known/did.json` with a
     service entry `#garden_game` pointing at the backend URL.
  2. The OAuth session includes `rpc:garden.profile.game.join?aud=did:web:profile.garden%23garden_game`.
  3. The browser calls `com.atproto.server.getServiceAuth` on its PDS (`aud`, `lxm`, short `exp`) and sends the JWT to
     the backend once.
  4. The backend verifies it with `ServiceJwtVerifier` from `@atcute/xrpc-server` 3.0.1 (checks signature against the
     user's DID document, `aud`, `lxm`, age, `jti` replay) and issues its own short-lived session for the WebSocket.
- This keeps the backend stateless about atproto tokens and needs no BFF. The JWT lifetime is short (60 s suggested)
  and cannot be revoked, which is fine for a one-time handshake.
- Not now: atproto spaces (alpha), Leaf (Roomy's realtime server). Interesting for private rooms later.

## 7. Backend indexer (when the backend exists)

- **Tap** (`indigo/cmd/tap`, Go binary, SQLite or Postgres) with `TAP_SIGNAL_COLLECTION=garden.profile.plot` and
  `TAP_COLLECTION_FILTERS=garden.profile.*`. It finds every repo with a plot record, backfills it, verifies MST and
  signatures, and streams live changes with per-repo ordering and at-least-once delivery (ack per event, or a
  webhook).
- It also delivers account status and identity events, so it can produce the exclusion list that `20` planned for a
  Jetstream consumer.
- The backend then serves `GET chunk/<id>/plots`: the validated plot, showcase flags and character records of the
  plots in one data chunk, cached. The client keeps the direct PDS read as fallback and for the logged-in player.
- Write path stays client to PDS. The backend learns about the write from Tap a few seconds later.

## 8. Code layout proposal

- `@profile-garden/core`: `identity.ts` (DID -> PDS and handle, `@atcute/identity-resolver`, cached), `records.ts`
  (`getRecord`/`listRecords` against PDS with Slingshot as optional cache, always validated), `integrations/*.ts` (one
  small reader per showcase variant, returning plain view models). All behind interfaces like `ProfileSource`, so a
  backend source can replace them (see the layer-independence rule in `50-layer-contracts.md`).
- `packages/lexicons`: our JSON lexicons, generated types, pulled third-party lexicons.
- `apps/game`: `auth/` (OAuth setup, session store, login UI), plot editor UI, the sprite character component.
- Hosting: `oauth-client-metadata.json` and `.well-known/did.json` are static files on Cloudflare Pages.

## 9. Order of work

1. Project account on Bluesky, `profile.garden` handle, DNS `_lexicon` TXT, contact email.
2. `packages/lexicons` with `plot`, `showcase`, `character`; codegen; publish.
3. OAuth login (loopback client in dev), write and read the player's own `garden.profile.plot`. Test scopes on
   bsky.social and one third-party PDS.
4. Bake the `hasPlot` bit; client reads records of nearby flagged plots.
5. Showcase editor plus the four first integrations, lazily loaded in a plot panel.
6. rpg.actor sprite prototype inside ecctrl, including the shadow test.
7. Backend: Tap indexer, chunk batches, then service-auth handshake and WebSocket rooms.

## Open questions for the owner

1. Is a two-week login (public client) acceptable, or should login go through the backend from the start?
2. Is "customizations of others appear after the next bake" acceptable until the indexer exists?
3. `!no-unauthenticated` accounts that sign in and fill a showcase: show their plot content only to logged-in viewers,
   or never? Recommended: only to logged-in viewers, which is what the label asks for.
4. Sign text means user-generated content. Ship it with a report link and a hide list, or leave it out of the first
   version?
5. Should rpg.actor sprites also stand on the owner's plot (a figure in the garden), or only walk as the player?

## Sources

- OAuth: https://atproto.com/specs/oauth , https://atproto.com/guides/oauth-tutorial ,
  https://atproto.com/blog/oauth-atproto , https://atproto.com/blog/network-account-management ,
  https://bsky.social/.well-known/oauth-authorization-server (measured)
- Permissions: https://atproto.com/specs/permission , https://atproto.com/guides/permission-sets ,
  https://atproto.com/guides/permission-requests
- Libraries: https://github.com/mary-ext/atcute (oauth-browser-client, oauth-node-client, xrpc-server, lex-cli,
  lexicons, lexicon-resolver READMEs), https://github.com/bluesky-social/atproto/tree/main/packages/oauth , npm
  registry entries for all named packages (2026-12-19)
- Lexicons: https://atproto.com/specs/lexicon , https://atproto.com/specs/record-key ,
  https://atproto.com/guides/lexinomicon , https://atproto.com/guides/publishing-lexicons ,
  https://atproto.com/blog/pinned-posts , https://lexicon.community ,
  https://tangled.org/tangled.org/core/issues/299
- Architecture: https://atproto.com/guides/statusphere-tutorial , https://atproto.com/guides/backfilling ,
  https://atproto.com/specs/sync , https://atproto.com/specs/xrpc (service auth),
  https://github.com/bluesky-social/indigo/blob/main/cmd/tap/README.md ,
  https://tangled.org/whey.party/red-dwarf/blob/main/README.md , https://atproto.com/blog/atproto-spaces-alpha ,
  https://blog.muni.town/leaf-0-3-the-server-behind-roomy/
- Visibility: https://bsky.network/docs/about-bluesky-content/visibility-preferences/
- Integrations: https://ufos-api.microcosm.blue/openapi , https://github.com/streamplace/streamplace (lexicons on
  branch `next`), https://docs.stream.place/docs/features/embed/ , https://github.com/hyperlink-academy/leaflet
  (lexicons `site/standard`, `pub/leaflet`), https://atproto.com/blog/standard-site-bluesky-timeline ,
  https://github.com/teal-fm/teal , https://github.com/lexicon-community/lexicon ,
  https://github.com/nperez0111/bookhive , https://github.com/grainsocial/grain , https://constellation.microcosm.blue/
- rpg.actor: https://rpg.actor/dev-guide , https://rpg.actor/lexicons/actor.rpg.sprite.json (and the other
  lexicons), https://rpg.actor/terms , https://rpg.actor/licenses , https://rpg.actor/api/stats ,
  https://atproto.com/blog/rpg-actor , https://github.com/TechTastic/godot-rpg-actor
- ecctrl: installed package `ecctrl` 2.0.2, `dist/character/animation/*.d.ts` and `dist/character/Ecctrl.d.ts`
