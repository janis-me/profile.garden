# profile.garden research brief

This file records the decisions made with the project owner before research began. Every research document in this folder builds on it.

## Product

profile.garden is a client-side web game built with React Three Fiber (R3F). It shows a procedurally generated, finite world in which every relevant atproto account (Bluesky and other atproto apps) has a garden plot. Plots are placed by similarity, so communities form cities, and players walk through the world and interact with profiles. All users see the same world: the same seed, the same terrain, and the same plot positions.

The repo is a pnpm monorepo. The map bake (data gathering, similarity, layout) is separate from the game code, and the game consumes baked, versioned data.

The owner previously built an R3F game, https://github.com/janis-me/cancun (see packages/game/package.json). Terrain generation, chunk and asset loading, and performance were weak points there. The owner learned that over-optimizing and inventing custom approaches hurts maintainability, so the goal is to reuse existing, well-known systems and libraries wherever possible.

## Decisions so far

### Data and similarity

- Scope: any relevant, recently active atproto account, not only Bluesky accounts. v1 uses Bluesky data only. Keep the data-source part (gathering) separate from the training and generation part, but do not over-engineer a plugin system.
- The similarity signal is an open research question: follow graph, likes, reposts, post content, or a mix. A known baseline is the theo.io map, https://bluesky-map.theo.io, which covers 3.4M users. Theo described it as "a recommendation-engine style model with dot products to predict the probability that a person X follows person Y with 128-dim dimensions for following and followers, then squishing the follower embeddings into 2D with various iterations of tSNE." That map has named clusters.
- Layout stability: the map should keep looking similar across rebuilds. Profiles may drift and new profiles are added. Look for existing stable or incremental layout algorithms.
- Communities are hierarchical (region > city > neighborhood), with sub-clusters and multiple keywords per cluster. Names are auto-generated and can later be overridden by hand or by AI.
- Cluster density should drive plot density if possible. The clustering research decides who sits next to whom. Do not assume that mutual follows end up as neighbors.
- Existing datasets are preferred over a custom crawl, but only if they cover our needs. If a dataset would cost us, for example, the data needed for cluster keywords, say "not worth it". Resources: a local RTX 5070 Ti, and possibly a Hetzner server (about 50 EUR/month) later.
- TypeScript is preferred. Python (via uv) is fine where it gives a real advantage, likely for the ML and layout steps. Data gathering from atproto should probably be TypeScript (atcute or the official @atproto packages).
- Consent: follow atproto best practice, for example the `!no-unauthenticated` self-label and the opt-out conventions in the atproto docs.
- Builds are run manually and produce immutable, versioned snapshots. The client loads a small "latest" pointer and fetches only the reduced data it needs: chunks, a minimap, and a search index.
- Hosting: Cloudflare Pages or Workers, plus R2 if needed.

### World

- One finite, very large world. About 1M plots or more, with communities of tens of thousands of profiles.
- Plots: all the same size, flat ground, never overlapping. Dense cities with open space between them.
- Terrain = f(seed, plot layout). The base terrain comes from the seed, and plots and paths flatten and blend it locally. It must be fully deterministic across all users and devices. Gameplay-relevant terrain (heights, flattening, paths, collision) is computed on the CPU in one shared `worldgen` package that both the bake and the client use. GPU shaders handle only visual detail. Keep the dependency graph minimal: seed -> worldgen -> terrain, with metadata separate, and couple only what is needed.
- Biomes are independent of communities in v1 (seeded noise). A biome system that can later take community labels as weighted inputs, blending across borders, is tempting. Prefer a well-known existing approach.
- Plots bake only DID, handle and display name. Other metadata is fetched live. Plot customization (stored as records on the user's PDS, for example fence color) is loaded live only when needed, and is out of scope for v1 except for the design.
- rpg.actor exists and offers user customization and avatars. Check whether it is worth using for player and user sprites or avatars.

### Game

- R3F ecosystem. WebGPU-only is acceptable if the stack supports it well, phone support is nice to have.
- Third-person view with a toggle to first person. Candidate: https://github.com/pmndrs/ecctrl with Rapier.
- A minimap, search and fast travel as a UI overlay.
- Target: 60 fps at 1080p on a mid-range desktop GPU. Terrain at full detail to about 500 m, fog after that. Far-distance optimizations can wait. Reuse existing LOD and culling systems, and do not invent custom ones.
- v1 features: terrain, water, plots with a name sign, paths, grass, simple vegetation, generated (procedural) textures for grass, stone, dirt and paths, fixed lighting. No Kenney assets in v1. No day/night cycle, weather or audio.
- No multiplayer in v1. Browsing works without login in v1.

## Research rules

- Output is Markdown in docs/research/, one file per topic. The documents are mainly for the agent that will build the project, so they must be precise, sourced and decisive. No filler.
- Verify claims: check package versions, maintenance status, and the real APIs (npm registry, GitHub, docs). Mark speculation as speculation.
- Small tests are allowed (installing a package into a throwaway folder, querying an API, checking that a dataset exists). Do not commit early to a full setup.
- Never install anything globally (no npm -g, pip install, brew, or cargo install). Use pnpm in a throwaway folder and `uv run --with` or a local uv project. Put throwaway work in research/prototypes/ or in the job tmp dir.
