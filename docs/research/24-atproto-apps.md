# 24 - atproto apps: which ones exist, which are alive, what they could be in a garden

Status: measured on 2026-12-26. Follows `21-atproto-app-integration.md` (section 4), whose NSIDs for Tangled are out of
date. "Accounts" is the number of repos the relay lists for the collection (`listReposByCollection`). "Month" is the
estimate of UFOs for accounts that wrote to the app's collections in the last 30 days. Every profile URL was opened with
a real account; "page" means the server names the account in the page title, "app" that the page draws it in the browser.

## TL;DR

1. **Almost nobody uses a second app.** Of 1,200 random plot owners, 1,194 had Bluesky only (of the apps in our list
   then) and 6 one more. Among 344 accounts with an rpg.actor character, the people most likely to play, it is very
   different: 42 % have a standard.site blog, 37 % Streamplace, 33 % Tangled, 23 % Grain, 23 % Popfeed.
   So the profile list must be good at one row, and integrations must be something an owner places, not something we
   expect on every plot.
2. **Best next integrations**, by people, by how good the data is, and by how well it fits a garden:
   blog (standard.site), photos (Grain), films and books (Popfeed, Bookhive), music (teal.fm, Rocksky, plyr.fm), events.
3. **All of them are readable without a key**: public records on the owner's PDS, with CORS `*`.
4. **Sensitive apps exist** (dating, plural identity, cannabis, Bible notes, relationships). They are never in the list
   of profiles. See "Sensitive apps".

## Ranked

Order: worth building first. "In a garden" is an idea, not a plan.

| # | App | What | Prefixes | Accounts | Month | Profile URL | In a garden |
| - | --- | ---- | -------- | -------- | ----- | ----------- | ----------- |
| 1 | Bluesky | posts | `app.bsky.` | all | 3.2M | `bsky.app/profile/<h>`, page | screen (built) |
| 2 | Streamplace | live streams | `place.stream.` | 28,038 chat, 1,129 streamed | 1,232 | `stream.place/<h>`, page | screen, public screen (built) |
| 3 | Tangled | code | `org.tangled.`, `sh.tangled.` | 16,064, 5,649 with repos | see below | `tangled.org/@<h>`, page | screen (built) |
| 4 | standard.site | blogs, newspapers | `site.standard.` | 17,175 publications | 7,593 | the publication's own `url` | letter box or newspaper stand |
| 5 | Grain | photo galleries | `social.grain.` | 4,705, 3,613 with galleries | 612 | `grain.social/profile/<h>`, page | picture frames on a wall or easel |
| 6 | Popfeed | film, series, book, game reviews | `social.popfeed.` | 2,006 | 410 | `popfeed.social/profile/<h>`, app | film poster board |
| 7 | BookHive | books | `buzz.bookhive.` | 1,422 | 362 | `bookhive.buzz/profile/<h>`, page | bookshelf |
| 8 | teal.fm | music played | `fm.teal.` | 875 | 759 | `teal.fm/profile/<h>`, page | radio with what plays now |
| 9 | Rocksky | music played | `app.rocksky.` | 591 | 308 | `rocksky.app/profile/<h>`, page | the same radio |
| 10 | plyr.fm | own music and audio | `fm.plyr.` | 155 with tracks | 102 | `plyr.fm/u/<h>`, page | the same radio, with real sound |
| 11 | Smoke Signal, atmo.rsvp | events | `community.lexicon.calendar.`, `events.smokesignal.` | 764 events, 2,588 answers | 409 | `smokesignal.events/<did>`, page | notice board |
| 12 | Spark | short video | `so.sprk.` | 18,183 | 10,405 | `sprk.so/profile/<h>`, page | another source for the screen |
| 13 | Semble | link collections | `network.cosmik.` | 983 | 269 | `semble.so/profile/<h>`, page | shelf of links |
| 14 | Leaflet | blogs | `pub.leaflet.` | 1,503 | 478 | `leaflet.pub/p/<h>`, page | through standard.site |
| 15 | pckt | blogs | `blog.pckt.` | 2,215 | 261 | `pckt.blog/@<h>`, page | through standard.site |
| 16 | Blento | personal page | `app.blento.` | 2,003 | 195 | `blento.app/<h>`, page | profile list only |
| 17 | Sifa | professional profile | `id.sifa.` | 1,641 | 204 | `sifa.id/p/<h>`, page | profile list only |
| 18 | rpg.actor | game character | `actor.rpg.` | 1,506 sprites | 709 | `rpg.actor/<h>`, page | already the characters |
| 19 | WhiteWind | blogs | `com.whtwnd.` | 1,298 | 312 | `whtwnd.com/<h>`, page | blog |
| 20 | Currents | saved pictures | `is.currents.` | 1,263 | 189 | `currents.is/profile/<h>`, page | profile list only |
| 21 | Linkat, Ligo | link pages | `blue.linkat.`, `at.ligo.` | 447, 37 | 44, 9 | `linkat.blue/<h>`, `ligo.at/@<h>`, page | sign post with links |
| 22 | PinkSea | drawings | `com.shinolabs.pinksea.` | 333 | 13 | `pinksea.art/<h>`, page | easel; records say `nsfw` |
| 23 | Margin | notes on web pages | `at.margin.` | 221 | 137 | `margin.at/profile/<h>`, page | profile list only |
| 24 | Postgame | video games played | `at.postgame.` | 122 | 50 | `postgame.at/<h>`, page | arcade cabinet |
| 25 | Frontpage | links | `fyi.unravel.frontpage.` | 106 | 15 | `frontpage.fyi/profile/<h>`, page | profile list only |
| 26 | Recipe Exchange | recipes | `exchange.recipe.` | 57 | 7 | `recipe.exchange/profiles/<h>`, page | recipe card in the kitchen garden |

`<h>` is the handle, `<did>` the DID. All of these are in `packages/core/src/apps/`, except standard.site, which has no
profile page of its own: its writers are found through Leaflet and pckt.

Looked at and left out: Puzzmo (1,450 accounts, daily puzzle streaks), Offprint (1,268, blogs), npmx (1,838) and Flashes
(26,212, a Bluesky client): no public profile page that we could confirm. Vibescrobble (4,641): most of the accounts
in the sample are test servers. Beacon Bits (174, places) and Kibun (90, status): no profile page answered. Anisota,
Colibri, Germ and Roomy: many accounts, but chats and games without a public profile. at-store (`atstore.fyi`)
is the best directory: 757 listings, themselves records (`fyi.atstore.listing.detail`), good for finding new apps later.

## Reading them

| Source | How | Notes |
| ------ | --- | ----- |
| Bluesky posts | `app.bsky.feed.getAuthorFeed` on the public AppView | post and account labels come with it |
| Streamplace, who is live | `stream.place/xrpc/place.stream.live.getLiveUsers?limit=100` | CORS `*`; one call for the whole game; 6 streams live at the time of the test |
| Streamplace, warnings | `place.stream.metadata.configuration/self` on the streamer's PDS | `contentWarnings.warnings`: nudity, sexuality, violence, ... |
| Streamplace, picture | `thumb` blob of the livestream record, `com.atproto.sync.getBlob` on the PDS | CORS `*` |
| Streamplace, player | `https://stream.place/embed/<handle>` in an iframe | documented; no `X-Frame-Options`, no CSP; starts muted |
| Tangled | see below | the site itself forbids frames (`frame-ancestors 'none'`) |
| Everything else | `com.atproto.repo.listRecords` on the owner's PDS | newest first; CORS `*` |

BookHive forbids frames too. No other app documents an embed. An integration should draw the records itself and link to
the original.

**Tangled changed its records.** Until autumn 2026 a repository was one `sh.tangled.repo` record of its owner. Now
the owner has an `org.tangled.repo.declaration` (key: the name, field `repo`: the DID of the repository), and the
repository is an account of its own with `org.tangled.repo.manifest/self` (description). Old records are still there and
are still written by some clients, so a reader must take both. The 12,780 accounts UFOs counts for `org.tangled.` in a
month are mostly repositories, not people.

## Sensitive apps

Records are public, but showing "this person uses a dating app" over a plot is a different thing from the record being
there. So:

- The app list has a flag `sensitive`. An app gets it when merely using it says something about a person's health,
  body, sexuality, relationships, religion or politics. Doubt means yes.
- A sensitive app is **never** in the list of profiles that the game finds by itself.
- If one ever gets something to place on a plot, the owner's placing it is the consent, as for everything else.
- Tags and names on the map never use such data (that is the rule for map names already).

Found: DateSky, now Nomare (dating, `app.datesky.` 134 accounts, `app.nomare.` about 50, `nomare.net/profile/<did>`),
PluralHost and Near Horizon (plural identity, `host.plural.` 844, `app.nearhorizon.`), CannaDB (cannabis, `org.cannadb.`),
Margins Bible (`com.marginsbible.`), Polycules Grapher (relationships, `ee.juli.polycule`), FitSky and Kimbia (fitness;
places and times of runs can also show where somebody lives), Beacon Bits and other check-in apps for the same reason.
Only Nomare is in the code, as the entry that the rule is tested with.

## Method

- Collections and activity: every collection UFOs knows (12,000 NSIDs, all time and last 30 days), grouped by prefix.
- Accounts: the relay's `listReposByCollection`, counted for 80 collections. A repo counts once it had a record; deleted
  records can still count.
- What people have: `describeRepo` for 1,200 random DIDs of the 2026-12 snapshot, and for 344 of the accounts with an
  `actor.rpg.sprite`. `describeRepo` plus the PDS lookup took 1.9 s (median) and 4.3 s (95th percentile) under load, which is why
  the game asks when the card appears and not when the list opens.
- Apps: at-store listings (757 records), web search, the apps' own sites.

## Sources

- https://ufos-api.microcosm.blue/openapi , https://relay1.us-east.bsky.network (`listReposByCollection`)
- https://atstore.fyi , https://blueskydirectory.com , https://github.com/atblueprints/awesome-atproto
- https://docs.stream.place/docs/features/embed/ , https://blog.stream.place/3mcqwibo4ks2w (rules: no adult content, a
  label takes a stream down), lexicons in https://github.com/streamplace/streamplace (branch `next`)
- https://github.com/ChicagoDave/nomare , https://nomare.net
- The profile pages in the table, opened on 2026-12-26
