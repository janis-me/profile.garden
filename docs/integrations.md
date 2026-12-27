# Integrations

What profile.garden could show from the rest of the atproto network, for gardens and for the start. The list is a menu
and not a plan. The numbers of users and the profile links of each app are in `docs/research/24-atproto-apps.md`.

"Checked" means that on 2026-12-27 a public record or answer of this kind was read without a key and with CORS `*`.
"Unchecked" means that the idea rests on documentation or on a guess.

## Rules for all of them

- On a garden, placing the thing is the consent. Nothing appears on a garden because its owner merely uses an app.
- At the start everybody sees everything, so it only shows what an account published for the public, and it follows
  the rules of the public screen: no labels, no opt-out, readable warnings.
- The browser reads the records from the owner's server, only near the garden, and keeps the answer for a while.
- A new source for the existing screen is one file in `packages/core/src/apps` and one line in `all.ts`. A new kind of
  thing also needs an item in the lexicon, an asset, a place in the editor and a picture or window.
- Sensitive apps (health, sexuality, religion, politics, whereabouts) never get a public thing at the start.

## Built

| What                           | Where         | Source          |
| ------------------------------ | ------------- | --------------- |
| Screen: posts                  | garden        | Bluesky         |
| Screen: live stream            | garden, start | Streamplace     |
| Screen: repositories           | garden        | Tangled         |
| Characters                     | garden, start | rpg.actor       |
| List of profiles in other apps | card          | 26 apps         |
| Likes and markers              | garden, map   | our own records |
| Share a picture                | photo mode    | Bluesky         |

## Best next

Ordered by how much a garden gains for the work.

1. **Newspaper stand** (`site.standard.publication`, `site.standard.document`). Every blog of Leaflet, pckt and others
   comes in one format with title, date and cover. The headline of the last article is on the front page, and E opens
   the list. It is the largest group of writers and the text is made to be read by strangers. Checked.
2. **Picture frames** (`social.grain.gallery`, `social.grain.photo`). Photos with an alternative text and an aspect
   ratio, on an easel or on a wall. The images are blobs on the owner's server, so no other site is asked. Checked.
3. **Radio** (`fm.teal.alpha.actor.status`, `fm.teal.alpha.feed.play`, `app.rocksky.scrobble`, `fm.plyr.track`). Shows
   what the owner hears now, or heard last. teal.fm statuses have an `expiry` that must be respected. plyr.fm tracks are
   the owner's own music with a link to the sound file, so this radio could really play, quieter with the distance.
   Records checked, playback unchecked.
4. **Notice board** (`community.lexicon.calendar.event`, `.rsvp`). Events that the owner hosts or goes to, with a
   button to answer. One lexicon serves Smoke Signal and atmo.rsvp. Checked. An answer of a player needs one more
   permission. Events with an address say where somebody will be, so only events the owner hosts are the default.
5. **Guest book**. Visitors leave a short line or a flower. It needs a lexicon of our own and an index that finds the
   entries, as the likes do. It gives a garden a reason to come back to, but it is also the first place where strangers
   write on somebody's plot, so the owner must be able to hide entries.

## More things for a garden

| Thing                             | Source                                   | State                 | Note                                                     |
| --------------------------------- | ---------------------------------------- | --------------------- | -------------------------------------------------------- |
| Bookshelf                         | BookHive `buzz.bookhive.book`            | checked               | cover is a blob, status says "reading" or "want to read" |
| Film poster board                 | Popfeed `social.popfeed.feed.review`     | checked               | posters are on other hosts, see "Pictures"               |
| Arcade cabinet                    | Postgame `at.postgame.game`              | checked               | covers come from IGDB                                    |
| Easel                             | PinkSea `com.shinolabs.pinksea.oekaki`   | checked               | leave out records with `nsfw: true`                      |
| Recipe card in the kitchen garden | Recipe Exchange `exchange.recipe.recipe` | checked               | few users, but a perfect fit                             |
| Signpost with links               | Linkat `blue.linkat.board`, Ligo         | Linkat checked        | links leave the game, so show the address first          |
| Shelf of links                    | Semble `network.cosmik.card`             | checked               | title, picture and site come with the record             |
| Mood sign on the door             | Statusphere `xyz.statusphere.status`     | checked               | one emoji, the smallest integration of all               |
| Second source for the screen      | Spark `so.sprk.feed.post`                | checked               | short videos, about 20 MB each                           |
| Garden growth                     | likes and follows through Constellation  | count checked         | never as a ranking                                       |
| Paths to friends                  | the owner's starter packs and lists      | starter packs checked | a gate that travels to the next garden                   |
| Skate park with a name            | our own lexicon                          | idea                  | empty blocks already have skate parks                    |

## Things for the start

| Thing                | Source                                 | State           | Note                                                   |
| -------------------- | -------------------------------------- | --------------- | ------------------------------------------------------ |
| Board of events      | `community.lexicon.calendar.event`     | records checked | needs an index: one browser cannot ask all servers     |
| Newspaper of the day | standard.site documents                | records checked | also needs an index, and a person or a list that picks |
| Trends board         | Bluesky `app.bsky.unspecced.getTrends` | checked         | often news and politics; "unspecced" may change        |
| Travel agency        | starter packs                          | checked         | "ten gardens about birds" as one journey               |
| Jukebox              | plyr.fm tracks                         | records checked | ask the artists first                                  |
| Petals in the wind   | Jetstream, public posts per second     | unchecked       | shows that the network is alive, without any content   |
| Bus stop             | our own index                          | idea            | goes to gardens that were changed today                |
| App fair             | at-store `fyi.atstore.listing.detail`  | unchecked       | a market stall for each new app                        |
| Who is here          | our own backend                        | idea            | comes with multiplayer                                 |

Whatever needs an index waits for the backend. The trends, the starter packs and the petals do not.

## What to watch

- **Pictures.** Blobs on the owner's server can be drawn on a screen. Covers of films, games and Spotify albums are
  links to other hosts: they may forbid drawing (CORS), and the host learns who walks by. Prefer blobs, else draw the
  title as text, or fetch covers through the backend.
- **Test data.** Many first records of small apps are tests. Every thing needs a good look when it is empty.
- **Loose records.** Clients break their own lexicons. Parse what is needed, by hand, and ignore the rest.
- **Sound.** Everything that plays obeys the one switch for sound, starts with a press, and fades with distance.
- **Writing.** Every app that we write to is one more permission at the sign-in. Ask at the first use, as the photo
  mode does.

## Left out on purpose

Dating, plural identity, cannabis, relationships, Bible notes, fitness and check-ins: see "Sensitive apps" in the
research. Chats (Germ, Roomy, Colibri) have nothing public to show.
