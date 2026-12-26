# Publishing our lexicons

How the schemas in `packages/lexicons/lexicons/` get onto the network, and what cannot change afterwards. Only the owner
of the domain and of the project account can do it. Nothing is published yet. The design of the records is in
`docs/research/22-lexicon-design.md`.

## What publishing means

Records work without it: a server accepts a record of an unknown type, and the game checks every record itself.
Publishing lets other apps find the schemas and tells everybody who decides about them. A schema is published as a
record of the type `com.atproto.lexicon.schema` in the account of the project, with the name of the schema (the NSID)
as its key. A DNS record says which account that is.

DNS is asked once for each group of names, and a group does not inherit from the one above it. We have two groups:

| Schemas                                                       | DNS name                       |
| ------------------------------------------------------------- | ------------------------------ |
| `garden.profile.plot`, `.optOut`, `.like`, `.marker`, `.defs` | `_lexicon.profile.garden`      |
| `garden.profile.item.decoration`                              | `_lexicon.item.profile.garden` |

## What is frozen, and from when

From the moment somebody else's records or code depend on a schema, which for us is the first public release:

- the names of schemas and fields, their types, all limits (`maxLength`, `minimum` and so on), what is required, the
  kind of record key, and closed unions
- what a field means, so the meaning belongs in its `description`

Still possible: new optional fields, new `knownValues`, new kinds in an open union, new definitions, new schemas, better
descriptions. A real break gets a new name (`garden.profile.plotV2`): the game then reads both and writes the new one.

`packages/lexicons/tests/evolution.test.ts` enforces this. It compares `lexicons/` with `published/`, a copy of what the
network has, and fails when a change breaks it. There is no `published/` before the first release, so until then
everything may change.

The version of a map is part of the data too: markers name the `snapshotVersion` their coordinates belong to. Never use
the same version name for two different maps. A marker of the old one would be shown at a wrong place, because the game
could not tell that the map is another.

## Before the first public release

Do the steps in this order. Step 1 to 5 belong before the release, so that the first real records already have a
published schema.

1. **Decide on the schemas.** Read every file in `packages/lexicons/lexicons/` once more. This is the last time a field
   can be renamed or a limit changed for free.
2. **Make the project account.** Use one of its own, not a personal one: its DID becomes the authority over the names,
   and moving to another account later means changing the DNS and publishing again. Give it a second recovery key and
   the handle `profile.garden` (the server's settings page says which DNS record that takes). `goat resolve
   profile.garden` shows its DID.
3. **Set the DNS records** at the registrar of `profile.garden`. The value is the DID of that account:

   ```
   _lexicon.profile.garden.       TXT  "did=did:plc:..."
   _lexicon.item.profile.garden.  TXT  "did=did:plc:..."
   ```

   Check with `dig +short TXT _lexicon.profile.garden` and the same for `item`.
4. **Publish.** The tool is `goat` from the Bluesky team (in nixpkgs as `atproto-goat`; these steps were checked against
   the documentation of 0.2.11). Make an app password for the project account first.

   ```sh
   cd packages/lexicons
   goat account login -u profile.garden -p <app password>
   goat lex lint
   goat lex check-dns
   goat lex status
   goat lex publish
   goat account logout
   ```

   `login` keeps the password as plain text in your home folder until `logout`. `publish` skips every group whose DNS does
   not name the account, and does not change schemas that are there already. Revoke the app password afterwards.
5. **Verify**, from another machine if possible. This goes the whole way: DNS, account, server, proof, schema.

   ```sh
   pnpm --filter @profile-garden/lexicons exec lex-cli resolve garden.profile.plot
   pnpm --filter @profile-garden/lexicons exec lex-cli resolve garden.profile.item.decoration
   ```

6. **Freeze.** Copy the published files and commit them. From here on the test guards them:

   ```sh
   cp -r packages/lexicons/lexicons packages/lexicons/published
   ```

7. **Release the game.** `oauth-client-metadata.json` must list the same scopes as `SCOPE` in
   `apps/game/src/plot/auth.ts`.

## Changing something later

1. Change the file in `lexicons/`, run `pnpm --filter @profile-garden/lexicons lex:generate` and `pnpm test`. A failure of
   "still fit what is published" means the change is a break: undo it, or make a new schema with a new name.
2. Publish before the game that writes the new field is released: `goat lex diff`, then `goat lex publish --update`.
3. Copy the file to `published/` in the same commit.

A new schema in one of the two groups needs no new DNS record. A new group, for example `garden.profile.chat.*`, does.

## Permissions

The game asks for each collection by itself (`repo:garden.profile.plot` and so on). That needs nothing published, but
every new collection changes the list, and then all players have to sign in again. The game tells them why.

A permission set avoids that later. It is one more published schema that lists the collections, and the game asks for
`include:garden.profile.authFull` instead:

```json
{
  "lexicon": 1,
  "id": "garden.profile.authFull",
  "defs": {
    "main": {
      "type": "permission-set",
      "title": "Your garden",
      "detail": "Save your plot, your likes and your markers, and whether you want to be on the map.",
      "permissions": [
        {
          "type": "permission",
          "resource": "repo",
          "collection": ["garden.profile.plot", "garden.profile.optOut", "garden.profile.like", "garden.profile.marker"]
        }
      ]
    }
  }
}
```

It is not part of the first release, for two reasons. Sign-in then depends on every server being able to find our set: if
it cannot, nobody signs in. And whether the big servers accept `include:` scopes has not been tried with a real account.
Try it with a test account after step 5, then switch. The switch signs everybody out one last time. The two chat scopes
stay as they are, because a set can only contain names below its own.

## Sources

- https://atproto.com/specs/lexicon (publication, evolution)
- https://atproto.com/specs/permission (permission sets)
- https://atproto.com/guides/publishing-lexicons and https://atproto.com/guides/lexicon-style-guide
- https://github.com/bluesky-social/goat (commands)
