# 10 - Similarity, layout, clustering and plot assignment

Topic: how to turn atproto / Bluesky accounts into a stable, hierarchical, named 2D map of equal-size, non-overlapping plots.

Builds on `00-brief.md`. Status: research, December 2026. Numbers marked "measured" come from small runs on the owner's machine (32 cores, 30 GB RAM, RTX 5070 Ti) on synthetic data. Everything marked "speculation" or "estimate" is not verified.

## 0. Decision summary

The pipeline, one line per step:

| Step | v1 choice | Language | Upgrade path |
|---|---|---|---|
| Inputs | Follow records between eligible accounts + profile (handle, display name, bio) | TS (gather) | Likes and reposts aggregated per (user, author) as extra edges |
| Graph | Directed follow matrix `A` (CSR, int32), filtered | Python (scipy) | - |
| Embedding | Two-sided TF-IDF-weighted truncated SVD of `A` (64 dims "followed-by" + 64 dims "follows"), L2-normalized, concatenated | Python | PyTorch two-tower BPR (theo.io approach) or TwHIN-style multi-relation model, warm-started from the previous version |
| Clusters | Leiden (leidenalg) on the symmetric kNN graph of the embedding, 3 levels by recursive refinement, warm-started with `initial_membership` | Python | cuGraph Leiden if CPU time hurts |
| 2D | openTSNE (FFT), cosine kNN affinities, PCA init on the first build. Later builds: warm start from version N plus re-seeding of moved accounts, 100 to 300 iterations, no early exaggeration | Python | cuML t-SNE / UMAP only for experiments, not for versioned builds |
| Plots | Two-level: one disc per neighborhood (area = members / occupancy, occupancy from cohesion), disc overlap removal, then per-neighborhood linear assignment (`lap.lapjv`) of members to grid cells. Sticky: existing plots never move unless the account moved city | Python | Hagrid/SiGrid style curve-based assignment if LAP is too slow |
| Names | Per cluster: c-TF-IDF keywords over bios, top in-cluster-followed accounts, then one LLM call (Haiku class) per cluster with siblings for disambiguation | Python (or TS for LLM calls) | Add hashtags / post terms from a Jetstream sample |
| Versioning | Immutable version dir; cluster IDs matched by member overlap; plot cells sticky; drift budget per release | Python writes Parquet, TS bake reads it | - |

Hand-off format: Parquet everywhere (Arrow types), one table per entity. Details in section 7.

Why not just copy theo.io: theo.io is the best-looking public Bluesky map and its approach (BPR dot-product model + t-SNE + HDBSCAN + LLM labels) is a valid baseline. But it uses followers only (weak for accounts with few followers), labels flat HDBSCAN clusters from 30 random bios (duplicate names, many unlabeled areas), and it has no stability story. Each of those is fixed above.

## 1. Prior art

### 1.1 theo.io Bluesky map (bluesky-map.theo.io)

Status: the live site returned a GitHub Pages 404 on 2026-12-09. The Wayback Machine snapshot of 2026-10-23 works. There is no public repo for the map. Theo's repos `bsky-users`, `bsky-follows`, `bskydb`, `bluesky-users-server` and `mapoplexus` are unrelated tools (a user counter, a follow finder, a SQLite crawler experiment, a geo map). Theo said: "It's just a single page HTML", "View source ... there's no build step ... very much vibe coded". A fork exists at map.sky.boo (by goose.art).

Method (from Theo's thread, 2026-02-08 onwards, and a screenshot of his notes):

- Crawl: BFS from the accounts Theo follows, "for a bunch of iterations", stopped "when it felt like most accounts with enough followers to be analysed were in". Data pulled over a few days in January 2026.
- Filter: accounts that follow more than 5k accounts are dropped ("to avoid noise from bots autofollowing randomly"). Accounts with logged-out visibility disabled (`!no-unauthenticated`) are removed at the next profile import.
- Graph: 918M follow edges between crawled users, kept in SQLite, never fully loaded: a streaming `EdgeDataset` samples random users in batches of 10,000, unpacks their binary following lists, keeps edges where both ends are crawled, remaps IDs to `[0, N)`.
- Model: "recommendation-engine style model with dot products to predict the probability that a person X follows person Y with 128-dim dimensions for 'following' and 'followers'". Loss: Bayesian Personalized Ranking (BPR): for each edge A->B, sample 5 random negatives, `loss = -log(sigmoid(score(A->B) - score(A->neg)))`.
- Map: "squishing the followers embeddings into 2D with various iterations of tSNE". Only the followers side is used: "the only information used to place you on the map is that the types of people who follow you also follow other people in that area of the map".
- Clusters: "picked up with HDBScan" (late addition). Judging by the coordinates in `cluster_labels.json`, HDBSCAN ran on the 2D map (speculation, but cluster centres sit on dense 2D blobs).
- Names: "30 profile bios randomly chosen from that cluster, which an LLM is asked to identify the commonalities in"; the LLM was Claude Haiku. Clusters judged NSFW were left unnamed.
- Theo's own assessment: "Global structure definitely could be better, but also isn't bad". Users reported near-duplicate names ("Progressive American Democrats" vs "American Progressive Democrats"), clearly coherent but unnamed clusters, and two related groups being far apart.

Data format (read from the archived page and its files):

| File | Format |
|---|---|
| `meta.json` | `{numPoints: 3137171, bounds: {xMin..yMax}, densityGrid: {size: 1024, bounds}}` |
| `points.bin` | `Float32Array` of interleaved x,y (8 bytes per point, about 25 MB), streamed with a progress bar |
| `handles.bin` | `u32 n`, `u32 offsets[n+1]`, then a UTF-8 blob |
| `followers.bin` | `Uint32Array` follower counts |
| `density_grid.bin` | 1024x1024 `Uint8` density image, drawn as a viridis heatmap and used to colour points |
| `cluster_labels.json` | flat list of `{cluster, size, x, y, label}`: 1,939 labels, cluster IDs up to 4119, sizes 50 to 78,330, covering 934,694 of 3.1M points |

There is no tiling. The whole dataset is loaded, rendered with deck.gl 9.1 `ScatterplotLayer`, and a level of detail is done by drawing only the first `30000 * 4^zoomDelta` points of the array (points are pre-sorted, probably by importance). Labels fade in by size (`appearZoom = initialZoom + max(0, 4 - sqrt(size/500))`). Profile details are fetched live from `public.api.bsky.app` (`getProfile`, `getProfiles`). Label style is "<topic> <geographic noun>" ("Brazilian Youth Constellation", "Japanese Tech Nebula", "VTuber Straits"), which suits a world map.

Takeaways for us: (1) a BPR or similar follow model at 3M nodes / 1B edges runs on one machine; (2) t-SNE on the follow embedding gives fine-grained, recognizable local structure (country and fandom clusters are what people praised); (3) flat labels from random bios are the weakest part; (4) the delivery format (packed binary arrays + JSON labels) is roughly what our minimap and search index need, but we also need chunks.

### 1.2 Joel Gustafson, "Visualizing 13 million Bluesky users" (2024-11)

- Data: own firehose indexer, follows in SQLite (about 500M rows, 30 GB). 7.7M nodes after filtering (drop accounts following more than 50k; drop accounts with fewer than 5 follows and fewer than 5 followers). Follows treated as undirected.
- Tried ForceAtlas2 (his own Zig/GPU engine "Andromeda"): "blobby" clusters, undifferentiated fields, local neighborhoods wrong.
- Then node embeddings (GGVec from `nodevectors`, about 32 dims, 5M nodes in about 5 minutes) + UMAP (about 10 minutes). Better large-scale structure, but "it's impossible to stop UMAP from making some clusters so dense that the points overlap", and his own mutuals were not near him. He ran a few force-layout ticks afterwards to separate overlapping points.
- Colour: k-means in embedding space, hue interpolated from the 3 nearest centres. No names.

Takeaway: plain force layout on the raw follow graph does not work at this scale; embedding + neighbour embedding does. UMAP over-compresses dense clusters, which matters for us because dense clusters must become many plots.

### 1.3 Twitter/X: SimClusters and TwHIN

- SimClusters (KDD 2020, open-sourced in `twitter/the-algorithm`): producer-producer similarity = cosine similarity of their follower sets; sparse graph after thresholding; Metropolis-Hastings community detection with k of about 145,000 communities over the top 20M producers; each producer "KnownFor" at most one community; consumer "InterestedIn" = follow matrix x KnownFor. Lesson: the follower-set similarity (who follows you) is the backbone of production community detection, communities are small (about 140 producers each on average), and consumers are described by the communities of whom they follow. This is the same split as our two-sided embedding.
- TwHIN (KDD 2022): TransE-style knowledge-graph embedding with PyTorch-BigGraph over "more than 10^9 nodes and 10^11 edges", relations follow, favorite, retweet, reply, etc., trained on a single machine. Two production graphs: TwHIN-Follow and TwHIN-Engagement. In their search-ranking test, engagement embeddings beat follow embeddings slightly (MAP 56.6 vs 56.2 over a 55.7 baseline) and combining did not add more. Directly embedding sparse relations without dense ones "yielded much lower improvements, and sometimes even model degradation". For version drift they compared warm start vs an L2 penalty to the previous parameters and chose warm start (similar quality, half the memory).

### 1.4 Other tools

- Nomic Atlas: hosted embedding maps with its own projection and topic labels. Closed backend. Useful as a reference for what "hierarchical topic labels on a map" look like; not usable as a pipeline component. No Bluesky-follow map from Nomic found.
- Apple Embedding Atlas (`apple/embedding-atlas`, MIT, `embedding-atlas` 0.27.0 on PyPI): browser viewer for "up to a few million points" with WebGPU, density contours, and automatic cluster labels from KDE on the 2D projection ("A Scalable Approach to Clustering Embedding Projections", arXiv 2504.07285). Good for inspecting our intermediate maps during development (load a Parquet with x, y, cluster, handle). Not a pipeline step.
- deepscatter (Nomic, tiled Arrow quadtree scatterplots): last push 2025-05. Shows the right tiling idea for the minimap, but we render our own world.
- cosmos.gl (`@cosmos.gl/graph` 3.6.1, MIT): GPU force layout in WebGL for "hundreds of thousands of points and links". Below our scale and force layout is the wrong tool anyway (see 1.2).
- Graphistry: commercial GPU graph viz, same force-layout limits. Graphika: proprietary follow-graph maps, no public method details.
- TutteInstitute `datamapplot` + `toponymy` (MIT, active): the closest open-source match to "named hierarchical map". Toponymy builds a layered cluster hierarchy from a 2D map (`ToponymyClusterer`) and names each layer with an LLM (Anthropic, OpenAI, Cohere, local models). It assumes every item has text. Good to borrow prompts and ideas from; I would not make it a hard dependency because our clusters come from the graph, not from the 2D map, and our IDs must be stable across versions.

## 2. Similarity signals

### 2.1 Which signal

| Signal | Coverage | Stability over time | Community quality | Cost |
|---|---|---|---|---|
| Follow graph | Everyone who follows anyone | High (follows accumulate, rarely deleted) | Best known for "who belongs with whom" (SimClusters, theo.io, Gustafson) | Need all follow records among mapped accounts: about 1B edges for 3M accounts |
| Likes | Active users only | Low (news cycles, virality) | Good for interests, noisy for identity | Large: likes outnumber follows; needs a time window |
| Reposts | Active users only | Low | Similar to likes, sparser | Medium |
| Replies | Active users | Low | Mixes friends and adversaries (arguments) | Medium |
| Post-text embeddings | Posters only | Medium | Topic, language; not community. Two people in different camps posting about the same election land together | High (posts + embedding model) |

Recommendation: place by follows only in v1. Follows are the most stable signal, which directly serves the "map must look similar across rebuilds" requirement, and they cover lurkers. Engagement is the first upgrade, and only as extra weighted edges in the "follows" (outgoing) side: an aggregated `user -> author` edge with weight `log(1 + likes + 2*reposts)` over a 90-day window. That helps accounts that follow few people but like a lot. Text is used for naming, not placement. The brief says not to assume mutuals become neighbours; the follower-profile embedding does not assume that either (two people are close if similar people follow them, and if they follow similar people).

### 2.2 Directed graph: use both sides

The follow graph is asymmetric. Each account has two profiles:

- "followed-by" profile: the set of accounts that follow it (column of `A`). This is what theo.io and SimClusters KnownFor use. Strong for accounts with many followers.
- "follows" profile: the set of accounts it follows (row of `A`). This is what SimClusters InterestedIn uses. The only usable signal for the long tail with few followers.

Measured on a synthetic directed graph (100k nodes, 3.8M edges, 120 neighbourhoods nested in 24 cities and 4 regions, Zipf popularity, log-normal out-degree). Metric: fraction of each node's 10 nearest neighbours (cosine) that share its true neighbourhood.

| Embedding (64 dims per side) | all nodes | in-degree >= 10 | in-degree < 5 | time |
|---|---|---|---|---|
| SVD, followed-by side only | 0.911 | 0.960 | 0.609 | 1.5 s |
| SVD, follows side only | 0.931 | 0.936 | 0.874 | 1.5 s |
| SVD, both sides concatenated | **0.974** | **0.985** | 0.864 | 3.1 s |
| implicit ALS item factors (followed-by) | 0.939 | 0.982 | 0.621 | 11 s |
| implicit ALS user factors (follows) | 0.922 | 0.930 | 0.848 | 11 s |
| implicit BPR item factors (followed-by), untuned | 0.759 | 0.797 | 0.550 | 7 s |

Caveats: synthetic graphs are cleaner than real ones, and BPR was not tuned (Theo's BPR clearly works on real data). The robust finding is structural, not numeric: the followed-by side alone is weak for low in-degree accounts, and on Bluesky most accounts have few followers. Use both sides.

### 2.3 Method comparison at 1M to 10M nodes, 100M to 1B edges

| Method | Quality | Cost at 3M nodes / 1B edges | Maintenance | Verdict |
|---|---|---|---|---|
| Truncated SVD of TF-IDF / degree-normalized `A` and `A^T` (LSA, close to spectral methods and NetMF with window 1) | Good baseline, deterministic up to sign/rotation (does not matter, see section 4) | Randomized SVD is a handful of sparse matrix products. Estimate 10 to 30 min CPU (scipy sparse matmul is single-threaded); measured 3.1 s for 3.8M edges | scipy/scikit-learn, nothing exotic | **v1** |
| ALS / implicit matrix factorization (`implicit` 0.7.3) | Similar to SVD, weighting knobs | Multithreaded CPU, minutes to an hour. GPU support in pip wheels not verified | Maintained | Alternative to SVD, no clear win |
| BPR two-tower dot product (theo.io), PyTorch | Proven on this exact data at 3.1M / 918M | One GPU: 3M x 128 x 2 tables fp32 = 3 GB, plus optimizer state; fits 16 GB with Adagrad/SparseAdam. Training time unknown (hours, estimate) | Own 200-line training loop | **Upgrade path**, and the natural place to add likes/reposts as extra relation types |
| TwHIN / PyTorch-BigGraph | Multi-relation, billion scale | Built for 10^9 nodes | PBG repo archived (read-only since 2024) | Use the idea (multi-relation TransE/dot product, warm start), not the library |
| node2vec / DeepWalk | Good communities | Random walks over 1B edges: slow, memory heavy in Python | pecanpy last release 2024-01 | Not worth it; SVD/NetMF-style factorization approximates it (NetMF paper) |
| ProNE, GGVec (nodevectors) | Fast, used by Gustafson (5M nodes, 5 min) | Fast | ProNE repo stale since 2020, nodevectors 0.2.0 (2024-12) | Acceptable fallback, no reason to prefer over SVD |
| GraphVite | Fast GPU node2vec/LINE | - | Last push 2024-06, CUDA 10/11 era | No |
| LightGCN / PinSage / GNNs | Best for recommendation accuracy | Training cost and complexity far beyond a map's needs | - | No. A map needs neighbourhoods, not top-k recommendation accuracy |
| Spectral (Laplacian eigenmaps) | Global structure | Eigen-solvers on 1B edges are slow and fragile | - | Only as t-SNE initialization if PCA init proves poor |

Pick: v1 = two-sided TF-IDF SVD, 64 + 64 dims. Upgrade = two-tower BPR in PyTorch on the GPU (theo.io's recipe, both towers concatenated) with relation types for likes/reposts and warm start from the previous version (TwHIN's drift fix). Choose by evaluation, not by taste: hold out 1% of follow edges and compare link-prediction AUC and the neighbourhood coherence of known groups (starter packs and lists are free labelled data on atproto).

Weighting details for v1 (from the test script): `W = D_rows^-1/2 * A * diag(log((n+1)/(indeg+1)))` for the follows side (row = follower), and the same on `A^T` for the followed-by side. The IDF factor stops mega-accounts dominating; the row factor stops mass-followers dominating. Drop accounts that follow more than about 5k (theo.io) to 10k as bot-like.

## 3. Projection to 2D

### 3.1 Candidates

| Method | Global structure | Local detail | Density | Scale / runtime | Warm start |
|---|---|---|---|---|---|
| openTSNE 1.0.4 (FFT-accelerated, i.e. FIt-SNE in Python) | Good with PCA init and some exaggeration (Kobak and Linderman 2021) | Best | Equalizes density (every cluster gets area roughly proportional to its size) | Docs: 1.3M points, 32 jobs: kNN affinities 8 min + 1,250 iterations about 22 min. Measured: 100k points 1,000 iterations 101 to 138 s on 32 cores | Yes: any initial array, `optimize()` continues; `prepare_partial()` places new points |
| FIt-SNE (C++) | same | same | same | Similar speed | Yes | Last commit 2021; openTSNE contains the same algorithm |
| tsne-cuda | Weaker (Barnes-Hut-ish) | OK | - | Very fast | Init support limited; Blackwell build not verified | Skip |
| cuML TSNE / UMAP 26.10 | OK | OK | - | Measured on the 5070 Ti while another job used the GPU: UMAP 200k x 64 in 4.6 s, TSNE (FFT) 100k in 14 s | UMAP accepts an `init` array; warm-start semantics weaker than openTSNE | Use for fast experiments only |
| umap-learn 0.6.0 (+ densMAP, AlignedUMAP) | Somewhat better than default t-SNE | Packs dense clusters into overlapping blobs (Gustafson) | densMAP preserves local radius | CPU, about 10 min at 5M (Gustafson) | `init=` array; AlignedUMAP needs explicit relations between datasets and keeps all versions in memory | Second choice |
| PaCMAP 0.9.1 | Better global than t-SNE in its paper | Less local detail | - | CPU, scales to millions | Init array | Not needed |
| Force layout on the raw graph (ForceAtlas2, OpenOrd, sfdp, cosmos.gl) | Hairball at this scale | Poor (Gustafson) | - | Slow on CPU, GPU tools top out around 10^5 to 10^6 | Yes | No |

Choice: openTSNE. Reasons: theo.io's result shows t-SNE on a follow embedding gives the local detail people want; openTSNE has first-class support for initialization from a previous layout and for adding points, which the stability procedure depends on; it is CPU-only and deterministic given a seed, so builds are reproducible on any machine (including a Hetzner box without GPU).

Settings (starting point, to be tuned on real data):

- Affinities: `affinity.PerplexityBasedNN(X, perplexity=30, metric="cosine", method="pynndescent")`. For better global structure, `affinity.Multiscale(perplexities=[30, 300])` on a subsample is an option, but large perplexities are slow at millions of points (openTSNE docs).
- First build: openTSNE's large-data recipe: t-SNE on a 25k to 50k random subsample (perplexity 500, PCA init), place the rest with `prepare_partial(k=1)`, rescale, then optimize the full set (500 iterations at exaggeration 12, then 750 at exaggeration 1 to 4). Exaggeration around 2 to 4 in the last phase gives more compact, separated clusters (Boehm et al., attraction-repulsion spectrum), which is what "cities with open space between them" needs.
- Later builds: section 4.

### 3.2 Density

t-SNE gives each point roughly the same area, so a cluster's area in 2D is roughly proportional to its member count, independent of how tight it is. That is fine for equal-size plots. The brief wants tight communities to become dense cities and loose ones sparse. Do not take that from 2D density (t-SNE destroys it; densMAP/den-SNE would preserve it but would make the layout harder to keep stable and is not in openTSNE). Instead compute a cohesion score per cluster from the graph or embedding (for example the share of each member's 15 nearest neighbours that are in the same cluster, or the cluster's conductance in the follow graph) and map it to a target occupancy (fraction of grid cells used) in the plot assignment step (section 6). This decouples "who sits next to whom" (t-SNE) from "how packed is the city" (cohesion), and it is easy to tune by hand.

## 4. Stability across versions

### 4.1 What does not work

A fresh t-SNE run on new data reshuffles the map even with the same seed and a Procrustes alignment, because the optimization lands in a different local optimum. Measured (100k synthetic nodes, version N+1 with 5% new accounts, 3% accounts that changed community, 5% edge churn): median displacement of unchanged accounts 14.6% of the map diameter after Procrustes, 90% of them moved more than 5%. Procrustes alignment of embedding versions only removes rotation, scale and translation; it cannot undo the reshuffle. Aligned UMAP works, but needs explicit relations between versions and fits all versions jointly; it is meant for a fixed sequence of datasets, not for an open-ended release history.

### 4.2 What works: warm start plus re-seeding

Measured on the same data (stable = existing accounts that did not change community; diameter = distance between 1st and 99th percentile corners):

| Procedure for version N+1 | stable median shift | stable p95 | moved accounts end in their new community (10-NN share) | new accounts in the right community | time (100k) |
|---|---|---|---|---|---|
| Fresh t-SNE + Procrustes | 14.6% | 35.1% | 0.97 | - | 101 s |
| Warm start from N, 100 iterations | 1.0% | 4.5% | **0.15** | - | 34 s |
| Warm start, 750 iterations | 4.4% | 8.6% | 0.58 | - | 196 s |
| Warm start + re-seed (threshold 5%), 100 iterations | **1.0%** | 8.0% | **0.97** | 0.93 | 20 s + 13 s prep |
| Warm start + re-seed, 300 iterations | 2.4% | 8.6% | 0.97 | 0.95 | 61 s + 13 s prep |

Plain warm start keeps the map stable, but accounts that really changed community stay stuck in their old place (t-SNE cannot drag a point across the map through dense clusters). Re-seeding fixes this: before optimizing, compute for every account the median previous position of its 10 nearest existing neighbours in the new embedding. If that candidate is more than a threshold away from the account's old position, start the account at the candidate. New accounts always start at their candidate. This is exactly openTSNE's `prepare_partial` logic applied to changed accounts too. The threshold trades recall for false positives: at 3% of the diameter it flags 99% of truly moved accounts and 18% of stable ones; at 10% it flags 94% and 3%. Start with 5% to 10%.

The embedding itself can be recomputed from scratch each version: t-SNE only sees kNN distances, which do not depend on the SVD basis, so sign flips and rotations of the high-dimensional embedding are harmless. If the BPR model is used later, warm-start its tables from the previous version anyway (TwHIN), which also keeps the kNN graph stable.

### 4.3 Procedure: version N+1 from version N

1. Gather. Compute the eligible account set for N+1. Accounts that left (deleted, deactivated, opted out with `!no-unauthenticated`, inactive past the cutoff) are removed; their plots become free.
2. Embed. Build `A`, compute the embedding `X'` (from scratch for SVD; warm-started for learned models).
3. Candidates. Build an ANN index (pynndescent) over the accounts that exist in both N and N+1; for every account in N+1, candidate position = median of version-N 2D positions of its 10 nearest existing neighbours.
4. Init. Existing accounts start at their version-N position unless `|candidate - old| > 0.05 to 0.1 * diameter`, then at the candidate. New accounts start at their candidate.
5. Optimize. openTSNE `TSNEEmbedding(init, affinities)` with `optimize(100 to 300, exaggeration=same as version N final phase, momentum=0.8)`. No early exaggeration (it scrambles the layout).
6. Measure the drift budget: median and p95 shift of stable accounts, share of re-seeded accounts. Fail the build (or reduce iterations) when the median exceeds a set limit (for example 2% of the diameter).
7. Clusters with warm start (section 5.3), then cluster ID matching.
8. Plots (section 6.3): existing plots are sticky.
9. Every few releases, or when the drift metrics say the map has degraded (kNN recall of 2D vs high-dim falling), make a "major" version with a fresh layout. Players then see a new world; announce it. Speculation: once a year is probably enough.

Related literature: mental-map preservation in dynamic graph drawing (Archambault and Purchase: preserving the mental map helps orientation in dynamic graphs), dynamic t-SNE (Rauber et al. 2016) which adds a penalty for movement between time steps. An explicit anchoring penalty is not available in openTSNE; the warm start + low iteration count gives the same effect for free. If a hard anchor is ever needed, a custom gradient callback could add `lambda * (y - y_prev)` (speculation, not tested).

## 5. Hierarchical clusters and names

### 5.1 Graph clustering vs 2D clustering

Measured on the synthetic data (ground truth: 4 regions, 24 cities, 120 neighbourhoods; Adjusted Rand Index):

| Method | clusters | ARI neighbourhood | ARI city | ARI region | time (100k) |
|---|---|---|---|---|---|
| Leiden (RB modularity) on 15-NN graph of embedding, resolution 1.0 | 93 | **0.930** | 0.666 | 0.189 | 14 s |
| same, resolution 0.2 | 53 | 0.863 | 0.775 | 0.233 | 12 s |
| same, resolution 0.02 | 21 | 0.598 | **0.882** | 0.383 | 10 s |
| HDBSCAN (fast_hdbscan) on the t-SNE map, min_cluster_size 200 | 109 (+7.5% noise) | 0.710 | 0.474 | 0.125 | 0.4 s |
| HDBSCAN on the t-SNE map, min_cluster_size 30 | 253 (+9% noise) | 0.429 | 0.285 | 0.067 | 0.3 s |
| HDBSCAN on the t-SNE map, min_cluster_size 2000 | 6 (+78% noise) | 0.0 | 0.0 | 0.0 | 8 s |

Clustering in the high-dimensional embedding is clearly better than clustering the 2D picture, and HDBSCAN labels many points as noise, which we cannot use (every account needs a city). HDBSCAN on 2D is what theo.io and the Toponymy/datamapplot tools do; it is fine for labels on a scatterplot, not for a world where cluster membership decides geography.

Recommendation:

- Build a symmetric kNN graph (k = 15) from the embedding with pynndescent (cosine). This makes clustering independent of the raw edge count (3M nodes x 15 = 45M edges instead of 1B).
- Neighbourhoods: Leiden (`leidenalg`, `RBConfigurationVertexPartition` or CPM) at a high resolution.
- Cities and regions: do not run independent resolutions (they do not nest). Aggregate: build the neighbourhood-level graph (nodes = neighbourhoods, edge weights = kNN edges between them) and run Leiden on it at lower resolution, then again for regions. This guarantees strict nesting (region > city > neighbourhood) and is cheap. Alternatively, run Leiden inside each parent cluster (recursive refinement). Both are standard; aggregation is simpler.
- Target sizes from the brief: neighbourhoods of a few hundred to a few thousand accounts, cities of tens of thousands, regions of a few hundred thousand. Tune resolutions until the size distribution fits, and merge clusters smaller than a minimum (for example 50) into the neighbour they share most edges with.
- Spatial contiguity: after the 2D layout, check that each cluster is one blob. Members whose 2D neighbours are mostly in another cluster are reassigned to that cluster (majority vote over 2D kNN); clusters that split into far-apart parts keep the largest part and give the rest to the surrounding clusters. With the two-level plot assignment in section 6 contiguity is enforced anyway, because each neighbourhood becomes one disc.

### 5.2 Running time and memory

Leiden (igraph 1.0, leidenalg 0.12) on the 100k-node 15-NN graph (1.35M edges): 10 to 14 s. It scales roughly linearly; estimate 3M nodes / 45M edges: 10 to 20 min CPU, a few GB of RAM. cuGraph Leiden on the 5070 Ti: 4M random edges in 3.9 s (measured, GPU shared with another job). Running Leiden on the raw 1B-edge follow graph with igraph would need roughly 30+ GB RAM (igraph stores 64-bit edge and index vectors; estimate), more than the machine has; the kNN graph avoids that.

### 5.3 Stable cluster IDs

1. Warm start: `leidenalg` partitions accept `initial_membership`. Initialize version N+1 with version N's membership (new accounts: the cluster of their nearest neighbour) and run the optimiser for a couple of iterations. Measured: ARI 0.997 to the previous partition after warm start, vs 0.980 for a cold run with another seed on the same graph. On real data with churn the gap will be larger.
2. Matching: after clustering, match each new cluster to old clusters by member overlap (Jaccard). One-to-one matches with Jaccard >= 0.5 inherit the old ID and name. Splits: the largest child inherits the ID, the others get new IDs with `parent_of` lineage. Merges: the merged cluster inherits the ID of the largest contributor. Solve one-to-one matching with a linear assignment on `1 - Jaccard` (same `lap` library). Do this per level, top down.
3. Names follow IDs: a matched cluster keeps its name (and any manual override) unless its top keywords changed a lot; then it is queued for renaming.

### 5.4 Naming

Inputs per cluster (all cheap to compute):

1. Top accounts: members ranked by in-cluster in-degree (followers inside the cluster). The 10 to 20 most-followed accounts define a community better than random bios, and they are what humans recognize.
2. Keywords: c-TF-IDF (BERTopic's class-based TF-IDF): concatenate member bios per cluster, term frequency per cluster x `log(1 + avg words per cluster / term frequency across clusters)`. Compute it per level against sibling clusters (neighbourhoods against the other neighbourhoods of the same city) so keywords are distinctive locally. Tokenize per language (bios are multilingual; use a unicode word tokenizer and keep hashtags and emoji as tokens). Also take self-reported pronouns, flags and emoji with care: fine as keywords, never as names.
3. Language mix of bios (cheap language ID), because many communities are national.
4. Sample bios: 30 random plus 10 from the top accounts.
5. LLM call (Haiku-class model) per cluster, top-down: the prompt gets items 1 to 4, the parent's name, and the names already given to siblings; it returns a short place name, 3 to 6 keywords, and a one-line description, as JSON. Ask for "<topic> <geographic noun>" style names like theo.io's. Siblings in the prompt prevent the "Progressive American Democrats" vs "American Progressive Democrats" duplicates seen on theo.io. NSFW clusters: let the model flag them; give them neutral names.
6. Manual overrides: a small checked-in file `cluster-overrides` keyed by stable cluster ID.

Cost estimate: with about 3k neighbourhoods + 300 cities + 30 regions, about 3.5k LLM calls of about 3k input tokens each, about 10M input tokens per full rename. Only unmatched or changed clusters are renamed in later versions.

Text data needed: profile bios (`app.bsky.actor.profile` `description`) and display names for all mapped accounts. That is about 100 bytes per account, about 100 to 300 MB for 1M to 3M accounts, available from profile records (`getProfiles` in batches of 25, or from repo/CAR exports). Posts are not needed for v1. If hashtags or post terms are wanted later, take them from a Jetstream sample over a few weeks instead of crawling post history; a full post crawl is not worth it for naming alone.

## 6. From 2D points to plots

### 6.1 Methods

| Method | What it does | Scale | Fit |
|---|---|---|---|
| Linear assignment to grid cells (Jonker-Volgenant; `lap` 0.5.14, `lapjv` 1.3.29; IsoMatch uses the same idea) | Optimal minimal total displacement | O(n^3): measured 6,000 points x 7,921 cells in 0.24 s; impossible for 1M at once | **Per cluster** |
| Sparse min-cost matching over k nearest cells (`scipy.sparse.csgraph.min_weight_full_bipartite_matching`) | Same objective, sparse candidates | Measured: 100k points in about 30 s with k = 32 | Only works if the point cloud is already spread out; t-SNE's dense cores need huge k |
| Self-sorting maps, kernelized sorting | Grid arrangement by similarity | 10^3 to 10^4 items | No |
| RasterFairy | Point cloud to grid via recursive splitting | Python, stale (PyPI 2019) | No |
| Hagrid (Cutura et al. 2021/2022) | Hilbert/Gosper curve index per point, collisions resolved along the curve; about 4x faster than DGrid; TS port `@saehrimnir/hagrid` 0.2.1 (LGPL-3.0) | O(n log n) | Fallback; weak with very different densities. SiGrid (VIS 2025) adds a density regularization step before Hagrid |
| Overlap removal (PRISM, VPSC; graphology `layout-noverlap`) | Pushes overlapping shapes apart | Fine for thousands of shapes | **For cluster discs**, not for 1M points |

The main problem is density. On the synthetic t-SNE map, scaling the map so the 90th-percentile density is about one point per cell gave a world with only 2 to 3% of cells occupied: t-SNE puts low-degree accounts into very dense cores. A single global gridification would either explode the world size or distort the dense cores. Hence a two-level scheme.

### 6.2 Recommended: two-level assignment

1. Neighbourhood discs. For each neighbourhood c with `n_c` members and target occupancy `occ_c` (from cohesion, for example 0.45 to 0.9), radius `r_c = sqrt(n_c / (pi * occ_c)) + margin` in cells.
2. Place discs at the cluster's median t-SNE position, scaled so total disc area is about 30 to 40% of the world (open land between cities), then remove overlaps between discs (PRISM or a simple iterative push), keeping nesting: discs of one city should stay touching. This step is about 3k discs, trivial in cost.
3. Inside each disc, map members' t-SNE offsets from the cluster centre into the disc and assign them to the disc's cells with `lap.lapjv` (cost = squared distance). Split every neighbourhood first by recursive bisection along the principal axis (points and cells split in the same proportion) into blocks of at most about 600 points, because dense LAP cost grows with the cube and is much worse on clumped input (6.4).
4. Cells left empty inside a disc are gardens/streets; empty space between discs is countryside. Roads and city shapes can be derived by worldgen from disc and cell data.

Measured on 100k synthetic points: see 6.4.

### 6.3 Stability of plots

Plots are the thing players remember; they must be stickier than the 2D layout:

- An account keeps its cell while it stays in the same neighbourhood ID and its new 2D target is within the disc. Only new accounts and re-seeded (moved) accounts are assigned, with LAP over the free cells of their disc.
- Disc growth: keep spare cells (occupancy target below 1). When a disc runs out of free cells, grow its radius by one ring and push neighbouring discs outward (overlap removal again, starting from old positions). Members keep their relative cell offsets, so a city shifts as a whole rather than reshuffling.
- New neighbourhoods (from splits) get a disc next to their parent's members' current cells; splits inside a disc can keep members in place and only relabel.
- Removed accounts free their cells; do not compact immediately (holes look like abandoned plots, which is fine). Compact on major versions.
- Record per version: `plot_moves` (accounts whose cell changed) and keep it small. This is the metric players feel.

### 6.4 Grid prototype result (measured, synthetic)

100k points from the synthetic t-SNE map, 93 Leiden neighbourhoods (largest 14,541 members), occupancy 0.45 to 0.9 from cohesion, discs scaled to 35% of the world, per-disc assignment by recursive bisection along the principal axis down to blocks of at most 600 points, then `lap.lapjv` per block:

- 100,000 unique cells, no collisions between discs, world 626 x 640 cells, global fill 0.25.
- Runtime: 16.5 s total with 600-point blocks (200 s with 3,000-point blocks). Estimate for 1M: about 3 min single-threaded; blocks are independent, so it parallelizes.
- Quality: 10-NN overlap between the t-SNE map and the plot grid 0.60. Against the high-dimensional neighbours the plot grid keeps 0.20 vs 0.24 for t-SNE itself, so the gridification loses about 17% of the neighbourhood quality.
- Pitfall found: dense LAP is very slow on clumped input. 3,000 clumped points took 28.6 s vs 1.0 s for 3,000 uniform points (same grid). t-SNE output is clumped, so always split into small blocks (bisection) before LAP.

## 7. Tooling: Python vs TypeScript

| Step | Language | Reason |
|---|---|---|
| Gathering (repos, profiles, follows, Jetstream) | TS (`@atcute/client` 6.0.0 or `@atproto/*`) | Brief decision; atproto tooling is TS-first |
| Raw store | DuckDB (`@duckdb/node-api`) or SQLite, exported to Parquet | Both sides read Parquet natively |
| Graph build, embedding, kNN, Leiden, t-SNE, plot assignment | Python via uv | No JS equivalent at this scale (below) |
| Cluster naming (c-TF-IDF + LLM calls) | Python (scikit-learn `CountVectorizer`, BERTopic's c-TF-IDF formula) or TS for the LLM calls only | Either works; keep it in Python to avoid another hand-off |
| Bake: chunking plots into world chunks, minimap, search index | TS | Shares the `worldgen` package with the client |

JS/TS libraries, honestly:

- graphology 0.26.0 + `graphology-communities-louvain` 2.0.2: fine for 10^5 nodes; a 1M-node graph object with 45M edges does not fit comfortably in a V8 heap (graphology stores edges as JS objects; estimate hundreds of bytes per edge). Leiden exists in the graphology repo source (`communities-leiden`) but is not published on npm under that name; third-party ports exist (`ngraph.leiden` 0.3.0, `fast-leiden`, a fork `@alessandro-afloarei/graphology-communities-leiden`), unproven at scale.
- umap-js 1.4.0 (2024-06): single-threaded, fine for 10^4 to 10^5 points; not for millions.
- tsne-js 1.0.3: last release 2016, exact O(n^2). No.
- ngraph.forcelayout 4.0.0: force layout, wrong tool (section 1.2).
- No production-grade JS randomized SVD, ANN at 10^6 x 128, or FFT t-SNE.

Python stack (versions checked on PyPI, December 2026): numpy, scipy 1.18.1, scikit-learn, pynndescent 0.8.0, openTSNE 1.0.4, igraph 1.0.0, leidenalg 0.12.0 (GPL-3.0: fine for a build tool that is not distributed; note it), lap 0.5.14, fast-hdbscan 0.3.4 (only for experiments), polars 2.2.0 / pyarrow 26.0.1, optional torch 2.15.0 for BPR, optional cuML/cuGraph 26.10.

Hand-off tables (Parquet, zstd):

- `accounts.parquet`: `idx u32, did string, handle string, display_name string, bio string, followers u32, follows u32, flags u8`
- `follows.parquet`: `src u32, dst u32` (account idx), sorted by src. 1B rows is about 8 GB raw, about 3 to 4 GB compressed (estimate)
- Python output per version: `layout.parquet` (`idx, did, x f32, y f32, cell_x i32, cell_y i32, n_id u32, c_id u32, r_id u32`), `clusters.parquet` (`id, level, parent, name, keywords list<string>, description, size, disc_x, disc_y, radius, occupancy, matched_from`), `metrics.json` (drift, kNN recall, plot moves).
- TS reads Parquet with `hyparquet` 1.34.3 (read) and writes with `hyparquet-writer` 0.18.6 or DuckDB.

## 8. GPU

No step in the recommended v1 needs the GPU. Everything runs on CPU; that keeps builds reproducible and lets them run on a GPU-less Hetzner box. The GPU helps for experiments (cuML UMAP/t-SNE in seconds) and for the BPR upgrade.

Verified on this machine: cuML and cuGraph 26.10 (`cuml-cu13`, `cugraph-cu13`) run on the RTX 5070 Ti (compute capability 12.0, driver 620.73, CUDA 13.5 UMD). On NixOS the wheels need `LD_LIBRARY_PATH=/run/opengl-driver/lib:<gcc-lib>/lib:<venv>/site-packages/nvidia/cu13/lib`, otherwise cupy reports "insufficient driver" and `cuda.pathfinder` cannot find `libcufile`/`libnvrtc`. RAPIDS docs require compute capability 7.0+ and, for CUDA 13, driver 580.65+.

Memory and time estimates (CPU unless noted; edges assume about 300 follows per account as in theo.io's 918M / 3.1M; "measured" values are scaled linearly from the 100k runs and the openTSNE docs, so treat all as estimates):

| | 1M accounts | 3M accounts | 10M accounts |
|---|---|---|---|
| Follow edges | ~300M | ~1B | ~3B |
| CSR `A` + `A^T` (int32 indices, float32 data) | ~5 GB | ~16 GB | ~48 GB: does not fit 30 GB RAM; need binary data (no float array), int32 only (~24 GB) or out-of-core SpMM |
| SVD embedding, 2 x 64 dims | ~5 to 10 min | ~15 to 40 min | ~1 to 2 h, RAM-bound |
| Embedding matrix (128 float32) | 0.5 GB | 1.5 GB | 5 GB |
| kNN (pynndescent, k=15 to 90) | ~5 min | ~15 min | ~1 h |
| openTSNE first build (1,250 it) | ~25 min (docs: 1.3M in ~30 min on 32 jobs) | ~1.5 h | ~5 h; affinity matrix ~20 GB: tight |
| openTSNE incremental (100 to 300 it) | ~3 to 8 min | ~10 to 25 min | ~40 to 90 min |
| Leiden on 15-NN graph | ~3 min | ~10 to 20 min | ~1 h |
| Plot assignment (per-cluster LAP) | ~1 to 2 min | ~5 min | ~15 min |
| BPR on GPU (optional) | tables 1 GB | tables 3 GB + optimizer state: fits 16 GB | 10 GB tables + state: does not fit in fp32; fp16 or CPU-offloaded tables |

The 30 GB RAM, not the GPU, is the binding constraint at 10M. The brief's target of about 1M plots is comfortable; 3M is fine; 10M needs either a bigger box or an eligibility filter (which is wise anyway: inactive accounts make empty-looking cities).

## 9. Full pipeline

```
gather (TS)            accounts.parquet, follows.parquet, profiles (bios)
  -> eligibility       recently active, not !no-unauthenticated, follows <= 5k..10k,
                       >= 1 in-graph edge each way or >= 3 follows (tune)
  -> graph (py)        A = follows among eligible, CSR
  -> embed (py)        X = [svd(W(A^T)) | svd(W(A))], 64+64, L2
  -> knn (py)          15-NN cosine graph (pynndescent)
  -> clusters (py)     Leiden neighbourhoods -> aggregated cities -> regions,
                       warm start from N, ID matching to N
  -> 2D (py)           openTSNE: first build = subsample recipe; later = warm start + re-seed
  -> contiguity (py)   2D majority cleanup
  -> plots (py)        discs per neighbourhood (area from size and cohesion), overlap removal,
                       per-disc LAP, sticky cells
  -> names (py)        top accounts + c-TF-IDF + LLM, only for new or changed clusters,
                       manual overrides
  -> outputs           layout.parquet, clusters.parquet, metrics.json  (immutable version dir)
  -> bake (TS)         chunks, minimap, search index for the client
```

## 10. Open risks and what to test first

1. Real-data quality of the SVD embedding vs theo.io-style BPR. Test first: build both on a 200k to 500k account subgraph, compare held-out link AUC, starter-pack coherence, and eyeball the t-SNE maps. Cheap and decisive.
2. Eligibility filter decides everything (size, noise, how many lonely accounts sit in the countryside). Test: degree distributions of the gathered data before choosing thresholds.
3. Accounts with almost no edges get noisy positions. Option: put them in a "countryside" ring of their best-matching region, or exclude them from v1. Owner decision.
4. Re-seed threshold and iteration count on real churn (synthetic churn is uniform; real churn is bursty, for example a migration wave from one platform). Test by building two snapshots a month apart.
5. Plot stability vs layout stability: sticky cells mean the plot map slowly diverges from the t-SNE map. Need a "major version" policy.
6. Cluster size targets (tens of thousands per city) vs what Leiden finds naturally on Bluesky (theo.io had one 78k cluster and a long tail of 50-member clusters). Expect to tune resolutions and merge small clusters.
7. LLM naming quality and cost, NSFW and political sensitivity of names ("Resistance Plateau"). Names will be read as statements about people; plan the override path from day one.
8. leidenalg is GPL-3.0. Fine for an internal build tool; flag it if the bake code is ever distributed as a library.
9. 10M accounts exceed the machine's RAM in the naive CSR form.

## Sources

- theo.io map (archived 2026-10-23): http://web.archive.org/web/20261023081639/https://bluesky-map.theo.io/ ; files `meta.json`, `cluster_labels.json` from the same snapshot
- Theo Sanderson's thread: https://bsky.app/profile/theo.io/post/3meezxlnecc2k (method replies incl. 3mef27fozz22k, 3mehi3vrwzc23 (BPR notes screenshot), 3megeoajab226 (labels), 3mejbsdrdws2a (HDBSCAN), 3meghvi5i6k2v (filters))
- Theo's GitHub repos: https://github.com/theosanderson
- FlowingData on the map: https://flowingdata.com/2026/02/11/network-map-of-bluesky-users/
- Joel Gustafson, Visualizing 13 million Bluesky users: https://joelgustafson.com/posts/2024-11-12/visualizing-13-million-bluesky-users ; Andromeda: https://github.com/nDimensional/andromeda ; nodevectors: https://github.com/VHRanger/nodevectors
- SimClusters README: https://github.com/twitter/the-algorithm/blob/main/src/scala/com/twitter/simclusters_v2/README.md ; Satuluri et al., SimClusters, KDD 2020
- TwHIN: El-Kishky et al., KDD 2022, https://arxiv.org/abs/2202.05387
- PyTorch-BigGraph (archived): https://github.com/facebookresearch/PyTorch-BigGraph ; GraphVite: https://github.com/DeepGraphLearning/graphvite ; ProNE: https://github.com/THUDM/ProNE
- Qiu et al., Network Embedding as Matrix Factorization (NetMF), WSDM 2018, https://arxiv.org/abs/1710.02971
- openTSNE: https://github.com/pavlin-policar/openTSNE ; docs on global structure and large data sets: https://opentsne.readthedocs.io/en/latest/examples/03_preserving_global_structure/03_preserving_global_structure.html , https://opentsne.readthedocs.io/en/latest/examples/04_large_data_sets/04_large_data_sets.html
- Policar, Strazar, Zupan, openTSNE, JMLR 2024 / bioRxiv 2019, https://www.biorxiv.org/content/10.1101/731877
- Linderman et al., FIt-SNE, Nature Methods 2019, https://github.com/KlugerLab/FIt-SNE
- Kobak and Berens, The art of using t-SNE for single-cell transcriptomics, Nat Commun 2019
- Kobak and Linderman, Initialization is critical for preserving global data structure in both t-SNE and UMAP, Nat Biotechnol 2021
- Boehm, Berens, Kobak, Attraction-Repulsion Spectrum in Neighbor Embeddings, JMLR 2022, https://jmlr.org/papers/v23/21-0055.html
- UMAP / AlignedUMAP / densMAP: https://github.com/lmcinnes/umap ; https://umap-learn.readthedocs.io/en/latest/aligned_umap_basic_usage.html ; Narayan, Berger, Cho, densMAP / den-SNE, Nat Biotechnol 2021
- PaCMAP: Wang et al., JMLR 2021, https://github.com/YingfanWang/PaCMAP
- tsne-cuda: https://github.com/CannyLab/tsne-cuda ; RAPIDS install requirements: https://docs.nvidia.com/datascience/install/
- Rauber, Falcao, Telea, Visualizing time-dependent data using dynamic t-SNE, EuroVis 2016
- Archambault and Purchase, The mental map and memorability in dynamic graphs, PacificVis 2012
- Traag, Waltman, van Eck, From Louvain to Leiden, Sci Rep 2019 ; leidenalg: https://github.com/vtraag/leidenalg
- fast_hdbscan: https://github.com/TutteInstitute/fast_hdbscan ; Toponymy: https://github.com/TutteInstitute/toponymy ; datamapplot: https://github.com/TutteInstitute/datamapplot
- BERTopic c-TF-IDF: https://maartengr.github.io/BERTopic/getting_started/ctfidf/ctfidf.html
- Apple Embedding Atlas: https://github.com/apple/embedding-atlas ; Ren et al., A Scalable Approach to Clustering Embedding Projections, https://arxiv.org/abs/2504.07285
- deepscatter: https://github.com/nomic-ai/deepscatter ; cosmos.gl: https://github.com/cosmograph-org/cosmos
- Hagrid: Cutura et al., VINCI 2021 / J. Visualization 2022, https://visvar.github.io/pub/cutura2021vinci.html , https://link.springer.com/10.1007/s12650-022-00854-7 ; TS port: https://github.com/saehm/hagrid ; SiGrid (VIS 2025): https://aa.ieeevis.org/year/2025/program/paper_89bf8d86-33c7-4bf0-b790-98bf9272ee2e.html
- Jonker and Volgenant, A shortest augmenting path algorithm for dense and sparse linear assignment problems, Computing 1987 ; lap: https://github.com/gatagat/lap ; lapjv: https://github.com/src-d/lapjv
- RasterFairy: https://github.com/Quasimondo/RasterFairy
- graphology: https://github.com/graphology/graphology ; umap-js: https://github.com/PAIR-code/umap-js
- Package versions: PyPI JSON API and npm registry, queried 2026-12-09
