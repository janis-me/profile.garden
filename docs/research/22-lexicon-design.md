# 22 - Lexicon design for profile.garden

Status: plan, 2026-12-19. Builds on `21-atproto-app-integration.md` and replaces its section 3 ("Our records").
Implemented in `packages/lexicons` without `postBoard`: the first release has fence, ground,
`garden.profile.item.decoration` and, since 2026-12-26, `garden.profile.item.screen`. The screen replaces the planned
`postBoard` and `streamScreen`: one item with a `source` that names the app, so a new app needs no new lexicon. The
other data-bound items below stay a plan.
Everything marked "tested" was run against `@atcute/lex-cli` 4.0.0 and `@atcute/lexicons` 3.0.0 in a throwaway
project. Spec quotes are from atproto.com/specs/lexicon, /specs/permission, /specs/data-model and
/guides/lexicon-style-guide (read in full on 2026-12-19).

## TL;DR

1. **One record for now: `garden.profile.plot`**, key `literal:self`, in the player's own repo. It holds plot-level
   style (fence, later ground and house) and a list of **placements**, each pointing to one **item** through an open
   union.
2. **Items are their own lexicons in the group `garden.profile.item.*`**, one file per item kind (`postBoard`,
   `decoration`, ...). Adding an item kind later is a new file and a new union entry, which the evolution rules allow.
3. **No character record.** The game uses the player's `actor.rpg.sprite` if one exists. A record follows only when a
   player has a choice to save.
4. **Consent is placement.** A data-bound item (a post board, a blog shelf) shows the owner's public data only because
   the owner placed it. Removing the item, or deleting the record, removes the data from the plot.
5. **Positions are integers in a normalized plot frame** (0 to 1000 per axis, rotation in whole degrees). atproto has
   no floats, and normalized units survive a change of plot size.
6. **Write with read-modify-write**: keep unknown fields and unknown item kinds, validate, then `putRecord` with
   `swapRecord` set to the CID we read.
7. **Limits, names, types and the meaning of fields are frozen once the record is public.** Choose them carefully now.
   Until the public release only our test accounts write records, so the shape may still change; delete the test
   records when it does.
8. **Publishing**: DNS TXT `_lexicon.profile.garden` and `_lexicon.item.profile.garden`, both `did=<project account
   DID>`; schemas as `com.atproto.lexicon.schema` records in the project account, published with `goat lex publish`.
9. **Permission set `garden.profile.authFull`** once DNS and the project account exist. Until then, request
   `repo:garden.profile.plot` directly.

---

## 1. Rules that shape the design

From the spec and the style guide, with what they mean for us:

| Rule | Consequence for us |
| --- | --- |
| Records and union variants must carry `$type`. `main` is referenced by bare NSID. | Items carry `$type: "garden.profile.item.postBoard"`. |
| New fields must be optional. No renames, no type changes, no removal of required fields. | Almost nothing is `required`. |
| "Size and length limits (eg, `maxLength`) can not be added, removed, or changed." | Every `maximum`/`maxLength` we ship is permanent, so pick them with headroom. |
| Unions are open by default; validators must accept unknown variants. | Item kinds can be added later. Old clients skip what they do not know. |
| `enum` is closed; use `knownValues` (kebab-case) instead. | Styles and kinds are `knownValues` lists. |
| No floats in the data model. | Integers for positions, rotation and colours. |
| Arrays should hold objects, not bare atoms. | `items` is an array of `placement` objects. |
| Invalid data is "entirely invalid"; do not repair or partially process it. Unknown fields are ignored. | One broken item makes the whole record invalid; the plot then renders as default. |
| Implementations must not "clobber" unexpected fields when they re-serialize. | The editor edits the raw record, never a rebuilt object. |
| One DNS TXT per NSID group; resolution does not recurse. | `garden.profile.*` and `garden.profile.item.*` need one TXT each. |
| A representative record with a fixed key signals "this account uses the app"; deleting it signals leaving. | `garden.profile.plot` is that record. Relays can list all accounts that have it. |
| Use DIDs, not handles, in records. Grapheme limits plus byte limits (10-20 bytes per grapheme) for visible text. | Applies to sign text and any future references. |

## 2. The records and objects

### `garden.profile.plot` (record, key `literal:self`)

```json
{
  "lexicon": 1,
  "id": "garden.profile.plot",
  "defs": {
    "main": {
      "type": "record",
      "key": "literal:self",
      "description": "The account's plot in profile.garden: its style and the items placed on it. Existence of this record means the account has set up its plot.",
      "record": {
        "type": "object",
        "properties": {
          "fence": { "type": "ref", "ref": "#fence" },
          "items": {
            "type": "array",
            "maxLength": 50,
            "description": "Items placed on the plot. Clients skip items of unknown kinds and keep them when saving.",
            "items": { "type": "ref", "ref": "#placement" }
          },
          "createdAt": { "type": "string", "format": "datetime" },
          "updatedAt": { "type": "string", "format": "datetime" }
        }
      }
    },
    "fence": {
      "type": "object",
      "properties": {
        "style": {
          "type": "string",
          "maxLength": 64,
          "knownValues": ["none", "picket", "hedge", "stone-wall"],
          "description": "Unknown styles render as the default fence."
        },
        "color": { "type": "ref", "ref": "garden.profile.defs#rgb" }
      }
    },
    "placement": {
      "type": "object",
      "description": "Where an item stands. Plot frame: origin at the front-left corner seen from the street, x to the right, y towards the back, both 0 to 1000 across the plot. Rotation in degrees, clockwise seen from above, 0 = facing the street.",
      "required": ["item"],
      "properties": {
        "x": { "type": "integer", "minimum": 0, "maximum": 1000 },
        "y": { "type": "integer", "minimum": 0, "maximum": 1000 },
        "rotation": { "type": "integer", "minimum": 0, "maximum": 359 },
        "item": {
          "type": "union",
          "refs": ["garden.profile.item.decoration", "garden.profile.item.postBoard"]
        }
      }
    }
  }
}
```

Choices and why:

- **Normalized coordinates (0 to 1000).** At 16 m this is 1.6 cm per step, finer than any editor needs. A world spec
  with a different plot size keeps every layout. The frame is relative to the street side because plots face
  different directions. Missing `x`/`y` means the centre, missing `rotation` means 0.
- **Footprints and overlap are not in the lexicon.** Each item kind has a footprint in the game's registry; the editor
  prevents overlaps, and the renderer clamps items into the plot. That keeps game rules out of the frozen schema.
  As built, the game snaps every item to a 20 x 20 grid of 0.8 m cells (`apps/game/src/plot/grid.ts`). A footprint
  is one cell or a 3 x 3 block; the outer ring and the cells under the name sign are blocked. `layout()` walks the
  items in record order and keeps the first 50 that fit on free cells, so a hand-written record with overlaps, extra
  items or unknown kinds renders the same, bounded way for every viewer.
- **`items` maximum 50.** This bounds the cost of a hostile record (it was 64 in the plan and was lowered before the
  first publish). The game applies the same cap again when it lays out a record, see the grid rule below.
- **No `ground`, `house` or `layout` yet.** They are additive later. Each field we ship freezes its limits.
- `createdAt`/`updatedAt` are optional, like `app.bsky.actor.profile`. The CID tells caches whether the record
  changed.

### `garden.profile.defs`

Shared objects. First entry: `rgb` with integer `r`, `g`, `b` from 0 to 255, the same shape Leaflet and standard.site
use (`pub.leaflet.theme.color#rgb`, `site.standard.theme.color#rgb`). No hex strings: integers validate exactly and
need no parsing.

### Items: `garden.profile.item.*`

Each item kind is a lexicon whose `main` is an `object`, like Leaflet's `pub.leaflet.blocks.*`. Two families:

**Decorations: one lexicon for all simple props.**

```json
{
  "lexicon": 1,
  "id": "garden.profile.item.decoration",
  "defs": {
    "main": {
      "type": "object",
      "description": "A purely visual prop. Unknown kinds render as a generic crate or are skipped.",
      "required": ["kind"],
      "properties": {
        "kind": {
          "type": "string",
          "maxLength": 64,
          "knownValues": ["birdbath", "bench", "lantern", "flower-bed", "gnome", "tree"]
        },
        "color": { "type": "ref", "ref": "garden.profile.defs#rgb" }
      }
    }
  }
}
```

A new prop is a new `knownValues` entry plus an asset in the game; that is allowed under the evolution rules. One
file per bench and lamp would add schema churn for no gain.

**Data-bound items: one lexicon per kind.** They read data, so each needs its own fields and its own reader in core.
First one:

```json
{
  "lexicon": 1,
  "id": "garden.profile.item.postBoard",
  "defs": {
    "main": {
      "type": "object",
      "description": "A notice board showing the owner's latest public Bluesky posts. Placing it is the owner's consent to show them on the plot.",
      "properties": {
        "includeReplies": { "type": "boolean", "description": "Defaults to false." }
      }
    }
  }
}
```

Candidates for later, each a new file and a new union entry:

- `garden.profile.item.blogShelf`: optional `publication` (`format: at-uri` of a `site.standard.publication`); without
  it, all of the owner's `site.standard.document` records.
- `garden.profile.item.bookshelf`: Bookhive (`buzz.bookhive.book`) or Popfeed. Popfeed's schema was not found, so the
  source would be a `knownValues` field naming the app.
- `garden.profile.item.sign`: free text (`maxGraphemes` 64, `maxLength` 640). User-generated text, so it ships
  together with a report path (see `21`, section 1).

Fields of a data-bound item only configure presentation (`includeReplies`), never copy data into the record. The
data is always read live from the owner's repo or the AppView, so deletions apply at once. References to the owner's
own records use `at-uri` strings, not `com.atproto.repo.strongRef`, because a strongRef pins one version (CID) and
the board should follow edits.

## 3. Validation behaviour (tested)

`safeParse(GardenProfilePlot.mainSchema, record)` with generated schemas:

| Input | Result |
| --- | --- |
| Empty record (`$type` only) | valid |
| Unknown `fence.style` (`laser-fence`) | valid (knownValues are open) |
| Unknown extra fields, top level and nested | valid, and the returned value is the **same object** (nothing stripped) |
| Unknown item kind in our namespace, or a foreign `$type` | valid (open union) |
| Item without `$type` | invalid at `.items.0.item.$type` |
| Known item with an out-of-range field | invalid, so the whole record is invalid |
| Float `x: 1.5` | invalid (`expected integer`) |
| 51 items | invalid (`expected an array at most 50 item(s)`) |
| Wrong or missing record `$type` | invalid |

So the client rules are:

- **Render**: if `safeParse` fails, render the default plot. Otherwise render every placement whose item `$type` the
  game knows, and skip the rest. Map unknown `knownValues` to a default.
- **Edit**: start from the raw record object (a structured clone), change only what the player touched, keep unknown
  placements in place, validate with `safeParse`, then write.

## 4. Writing

1. Read the player's record from their PDS (`com.atproto.repo.getRecord`, collection `garden.profile.plot`, rkey
   `self`) and remember its `cid`. Not found means a new plot.
2. Edit a copy of the raw value as above. Set `updatedAt`, and `createdAt` on first write.
3. `com.atproto.repo.putRecord` with `repo` = player DID, `collection`, `rkey: "self"`, `record`, and `swapRecord` = the
   CID from step 1 (on first write, use `createRecord` with rkey `self` or `putRecord` without `swapRecord`). A
   mismatch means another tab or device saved in between: reload and ask.
4. Leave `validate` unset (optimistic). Once our lexicons are published, the PDS may validate against them; the
   response's `validationStatus` says whether it did.
5. Show the new state at once from the local copy. Other players see it when they next read the record: directly from
   the PDS, or after the indexer picked it up (backend phase).

Create the record on the player's first save, not on login. Creating an empty record at login would follow the
style guide's "signal record" advice, but it would also publish "this account uses profile.garden" without the player
doing anything. Deleting the record resets the plot and removes the account from the list of customized plots.

## 5. Finding customized plots

`com.atproto.sync.listReposByCollection?collection=garden.profile.plot` on `relay1.us-east.bsky.network` answers with
`Access-Control-Allow-Origin: *` (tested from a browser origin). For `actor.rpg.sprite` it returned all 1,449 DIDs in
one call without a cursor. The client can therefore load the full list at startup while adoption is small, and fall
back to the backend's index later. The relay's answer can lag behind recent first saves (speculation; not measured).

## 6. Third-party lexicons

- `@atcute/bluesky` for `app.bsky.*`, `@atcute/standard-site` 3.0.0 for blogs, `@atcute/atproto` for `com.atproto.*`.
- rpg.actor: `lex-cli pull` with an `atproto` source (`authority: "rpg.actor"`) resolves `_lexicon.rpg.actor`,
  fetches the schema record from rpg.actor's PDS and verifies the commit proof (tested; `lex-cli resolve
  actor.rpg.sprite` passes every hop). Pull only `actor.rpg.sprite`: `actor.rpg.stats` is currently published in a
  form the resolver rejects ("invalid lexicon schema"), which also breaks rpg.actor's own permission set
  `actor.rpg.permissionSet` for `lex-cli check`. The pull records CIDs in `lex.lock.json`, and `pull --frozen`
  detects upstream changes.

## 7. Permissions

The current plan, with the steps to publish, is in `docs/lexicons.md`.

- Development, before DNS exists: scope `atproto repo:garden.profile.plot` (with the `http://localhost` loopback
  client).
- Release: publish `garden.profile.authFull`, a `permission-set` lexicon in the `garden.profile` group with
  `repo` permission on `garden.profile.plot`. Request `include:garden.profile.authFull`. When new records are added,
  updating the set grants them to existing sessions on their next token refresh, without a new login (permission
  spec, "Permission Sets").
- Multiplayer later: add an `rpc` permission with `inheritAud: true` for the backend method, and request
  `include:garden.profile.authFull?aud=did:web:profile.garden%23garden_api`. Our backend API is oRPC, not XRPC, but
  the service-auth JWT still names a method NSID (`lxm`). Whether the PDS signs a JWT for an `lxm` that has no
  published lexicon is not verified.
- Unverified: whether bsky.social accepts `include:` scopes and resolves our set. Its metadata lists only `atproto`
  and the `transition:*` scopes. Test this with the first real login.

## 8. Package layout and tooling

```
packages/lexicons/
  lexicons/garden/profile/plot.json
  lexicons/garden/profile/defs.json
  lexicons/garden/profile/authFull.json        (when published)
  lexicons/garden/profile/item/decoration.json
  lexicons/garden/profile/item/postBoard.json
  lexicons-vendor/actor/rpg/sprite.json        (lex-cli pull, locked)
  lex.lock.json
  lex.config.js
  src/                                         (generated by lex-cli generate)
```

- Author the JSON by hand. It is the published artifact, it is short, and reviewers read it directly.
  `@atcute/lexicon-doc/builder` is an option if the files grow.
- `lex.config.js`: `lexicons: ['lexicons/**/*.json']`, `dependencies` with the rpg.actor source,
  `generate.imports: ['@atcute/atproto', '@atcute/bluesky']`.
- Commit the generated `src/`, so changes to the schema show up in review. CI runs `lex-cli check`,
  `lex-cli pull --frozen` and `lex-cli generate` with a diff check.
- Generated code imports `.js` paths, so it must go through the TypeScript build or Vite, not Node's type stripping
  (tested: running the `.ts` files directly in Node fails with `ERR_MODULE_NOT_FOUND`).
- Publishing: `goat lex publish` (goat must come from nix). `lex-cli resolve garden.profile.plot` then verifies DNS,
  DID, PDS record, proof and lint in one command (tested against rpg.actor; for us it fails today at the DNS step, as
  expected).

## 9. What is frozen at release, and what can change

Frozen: the NSIDs, every field name and type, every `minimum`/`maximum`/`maxLength`, `required` lists, the record key,
and the meaning of the plot frame (origin, axes, units, rotation direction). Write the meaning into the
`description` fields, because a later client has nothing else to go on.

Free to change: new optional fields, new `knownValues`, new item kinds in the union, new records, new permissions
in the permission set. A real break gets a new NSID (`garden.profile.plotV2`): the client reads V2 first, falls back
to V1, and writes V2 on the next save.

## 10. Open points

1. Name of the item group: `garden.profile.item.*` is used above. "prop" would clash with React props in our code, and
   "feature" is already a worldgen term.
2. Should decorations carry a colour, or should colour stay a plot-level palette? The colour field is cheap to add
   later, so it could also be left out of the first version.
3. Is 50 items per plot enough? A 16 m plot with a house leaves room for maybe 20 to 30 props. 50 gives headroom
   (decided: 50).

## Sources

- https://atproto.com/specs/lexicon , https://atproto.com/guides/lexicon-style-guide ,
  https://atproto.com/guides/publishing-lexicons , https://atproto.com/specs/permission ,
  https://atproto.com/specs/data-model , https://atproto.com/specs/record-key , https://atproto.com/specs/nsid
- Leaflet and standard.site lexicons: https://github.com/hyperlink-academy/leaflet/tree/main/lexicons
- `@atcute/lex-cli` 4.0.0 README (npm), `@atcute/lexicons` 3.0.0
- rpg.actor schema records via `_lexicon.rpg.actor` (resolved with `lex-cli resolve`, 2026-12-19)
- Relay: `https://relay1.us-east.bsky.network/xrpc/com.atproto.sync.listReposByCollection` (tested 2026-12-19)
