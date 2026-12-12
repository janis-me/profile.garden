# 50: Layer contracts

Goal: every layer can be replaced (for example t-SNE by UMAP, SVD by BPR, Leiden by something else, the HF dataset by Jetstream) without changing any other layer. The game must keep working on any valid snapshot. This document defines the layers, the data each one hands to the next, and the rules that keep logic from leaking across layers.

## Principles

1. Data flows one way. A layer reads only the contracts listed as its inputs. It never reads another layer's internals, logs or intermediate files.
2. Each contract is a versioned schema with a validator. A layer's output is validated before the next layer runs, and the build fails on an invalid contract.
3. Semantics, not methods. A contract states what a value means ("higher is more similar", "unitless, normalized"), never how it was produced. No field names like `tsne_x` or `leiden_id`.
4. Units are introduced in exactly one place. Everything before placement is unitless. Placement is the only layer that knows about cells. Only the world spec and worldgen know about meters.
5. Density, size and spacing policy live only in placement. Earlier layers do not promise anything about density. Later layers take the placement as given.
6. Every layer has a trivial "fake" implementation (random, grid or constant). The fixtures test builds a world from fakes only, and the game must load it. This is what proves that the layers are independent.
7. Previous versions may be read only by the same layer (warm starts, sticky plots). A layer never reads a previous version of a different layer.

## Layers and contracts

```
 [1 Gather] --A--> [2 Eligibility] --A'--> [3 Similarity] --B--> [4 Grouping] --C--+
                                    |                         |                    |
                                    |                         +---> [5 Arrangement] --D--+
                                    |                                              |     |
                                    +--> [6 Naming] <------------------------------+     |
                                              |                                    |     v
                                              L                                    +-> [7 Placement] --E-->
                                              |                                              |
                                              v                                              v
                                         [8 World bake] <------------------------------------+
                                              |   (+ seed, world spec, worldgen)
                                              F
                                              v
                                         [9 Client] (+ worldgen, + live atproto)
```

### A: network tables (Gather -> Eligibility)

The produced format does not depend on the source (HF dataset, Jetstream archive, own crawl).

- `accounts.parquet`: `did` (string, full DID), `handle` (string, nullable), `last_activity_at` (timestamp, nullable: the latest record of any kind we saw), `status` (enum: active, deactivated, takendown, deleted, unknown), `self_labels` (list of strings).
- `edges.parquet`: `src` (string DID), `dst` (string DID), `kind` (enum: follow, later like, repost and others), `created_at` (timestamp, nullable). Directed. There is at most one row per (src, dst, kind).
- `profiles.parquet`: `did`, `display_name`, `description` (all nullable). Used only for naming, never for placement.
- `source.json`: the source name, crawl time, and coverage notes. This is informational only, and no later layer branches on it.

### A': eligible set (Eligibility -> Similarity, Naming)

- `eligible.parquet`: `did`, plus `excluded.parquet`: `did`, `reason` (enum: no_unauthenticated, opted_out, inactive, too_few_edges, status, spam).
- Eligibility is a pure function of A plus the exclusion lists. Thresholds live in one config file.

### B: similarity (Similarity -> Grouping, Arrangement)

- `similarity.parquet` or `.npy`: one row per eligible DID, a float32 vector of any dimension `d`, written to the manifest.
- Semantics: cosine similarity between two vectors means "how alike these two accounts are". That is the only promise. Downstream code must work for any `d`, and it must not assume that the vectors are normalized, sparse, or produced by any particular method.
- Optional: `neighbors.parquet` (`did`, `neighbor`, `score`), the k nearest neighbours, for layers that prefer a graph. If it is present, it must agree with B.

### C: groups (Grouping -> Arrangement, Naming, Placement, World bake)

- `groups.parquet`: `id` (string), `level` (0 is the coarsest, up to L-1), `parent` (string, nullable), `size` (int), `cohesion` (float 0..1: 1 means the members are much more similar to each other than to outsiders; how it is computed is up to the layer).
- `membership.parquet`: `did`, `group` (the id of the finest-level group). Coarser levels follow through `parent`.
- Every eligible DID is in exactly one finest-level group. There is no "noise" or unassigned bucket, so a grouping method that leaves points unassigned must attach them to their nearest group itself.
- Group ids should be stable across versions on a best-effort basis. Nothing downstream may break if all ids change.

### D: arrangement (Arrangement -> Placement)

- `arrangement.parquet`: `did`, `x`, `y` (float64, unitless, normalized so that the bounding box of all points is [0, 1] on its longer axis).
- Semantics: nearby points should be similar. Nothing else is promised: no density meaning, no relation between distance and similarity scale, no orientation.
- Only placement reads D. It never reaches the world bake or the client.

### L: labels (Naming -> World bake)

- `labels.parquet`: `group`, `name`, `keywords` (list of strings), `top_dids` (list of strings).
- `overrides.yaml` (hand-written, kept in the repo): `group` or a key that survives id changes (for example the top DIDs), followed by `name` and optional `keywords`. Naming applies the overrides last.
- `review.md` or `.csv`: a human-readable dump of all groups for review. It is an output only.

### E: placement (Placement -> World bake)

- `plots.parquet`: `did`, `cell_x`, `cell_z` (int32, lattice cell coordinates). Cells are unique.
- `group_regions.parquet`: `group`, `level`, `cells` or `blocks` (the lattice area a group claims, used for city masks and label anchors).
- Placement is the only layer that decides world size, density, the occupancy per group, the spacing between groups, and how stable plots stay across versions. Its inputs are C, D, the world spec, and its own previous output E(N-1).
- The policy is configurable, for example: "occupancy from local density in D", "occupancy from cohesion in C", or "constant occupancy". Changing the arrangement method may require retuning this policy, but it never requires a code change in other layers.

### F: snapshot (World bake -> Client)

- `manifest.json`: `snapshotVersion`, `formatVersion`, `worldSpecVersion`, `worldgenVersion`, `seed`, `bounds` (in cells), the chunk bitmap, and the file index.
- `chunks/<cx>_<cz>.json`: plots (`did`, `handle`, `cell`), block heights, road polylines, and everything within the locality radius R.
- `macro.bin` (the global coarse raster), `labels.json`, `minimap/{z}/{x}/{y}.webp`, `search/…`, `did-index/…`.
- The client reads only F. It contains no embeddings, arrangement coordinates or method-specific fields.

## Shared packages

- `@garden/world-spec`: constants with a version: cell size (16 m), block shape, street width, chunk sizes, and the locality radius. It is imported by placement (Python reads a generated JSON copy), worldgen, the bake and the client.
- `@garden/worldgen`: pure, deterministic functions `(seed, worldSpec, macro, chunkData) -> heights, materials, scatter`. It never imports anything from the pipeline.
- `@garden/snapshot`: the types, validators, reader and writer for F.
- The schemas for A to E live in `pipeline/contracts/` as one source of truth, with a validator in Python and the TS types generated or hand-mirrored. They are checked by the fixtures test.

## Tests that enforce independence

1. Fixtures world: fake B (random vectors), fake C (k-means or a random split), fake D (random points), constant-occupancy placement, then the bake and the client smoke test. It runs in CI with no data or ML.
2. Swap test: run the real pipeline twice with two different arrangement methods (for example t-SNE and a PCA projection). Both must produce valid E and F without code changes outside layer 5.
3. Contract validators run between layers. These check uniqueness of plot cells, that every eligible DID appears in B, C, D and E, that there are no orphan groups, and the normalization range of D.
4. Worldgen golden hashes in three browsers (see 40).
