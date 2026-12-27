# profile.garden

A browser game on the AT Protocol. 2.3 million accounts of the Bluesky network have a garden in one large world, next to
the people they are most like, so communities grow into neighbourhoods, towns and regions. Walk around, visit gardens,
decorate your own, and see what people make on other atproto apps.

The game is not public yet. `docs/handoff.md` lists what is missing.

## How it works

- The map is made offline from who follows whom, and served as static files. There is no game server.
- The world around the player is generated in the browser, from the same rules on every machine.
- Names and pictures come live from the network. What players make (gardens, likes, markers, opt-outs) is saved as
  records in their own accounts.
- Nobody has to be on the map: an account can opt out, and accounts that ask to be hidden from signed-out visitors have
  no garden.

`docs/architecture.md` explains the parts and the decisions behind them.

## Run it

You need Node 26, pnpm 12 and [uv](https://docs.astral.sh/uv/).

```sh
pnpm install
pnpm --filter @profile-garden/map fixture   # a small made-up world, because the real map is not in the repository
pnpm dev                                    # then open http://127.0.0.1:5173/?snapshot=snapshot-fixture/
```

`pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` are the checks that CI runs.

## Layout

| Folder              | What it is                                                                   |
| ------------------- | ---------------------------------------------------------------------------- |
| `apps/game`         | The game: React Three Fiber on WebGPU, with WebGL2 as a fallback             |
| `packages/core`     | Data shared by the game and the map: schemas, world geometry, atproto access |
| `packages/worldgen` | The deterministic world generation                                           |
| `packages/assets`   | Chunk building, and the ground textures and sounds                           |
| `packages/lexicons` | The atproto record types of the game                                         |
| `packages/map`      | The pipeline that makes the map (Python and TypeScript)                      |
| `docs`              | Architecture, plans and research notes                                       |

`AGENTS.md` has the details, the commands and the conventions.

## Credits

The map is made from the dataset
[bluesky-follow-graph](https://huggingface.co/datasets/artaquest/bluesky-follow-graph) by the ArtaQuest Foundation
(CC BY 4.0). Characters come from [rpg.actor](https://rpg.actor). Textures and sounds are listed in
[`packages/assets/CREDITS.md`](packages/assets/CREDITS.md), and the game shows all credits in its menu.
