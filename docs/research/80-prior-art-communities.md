# 80: Prior art for hierarchical communities and social-network maps

Topic: what industry and academia already do to split a large social graph into nested, named communities and draw them as a map, and what our grouping layer (contract C in `50-layer-contracts.md`) should take from it.

Builds on `00-brief.md`, `10-similarity-and-layout.md`, `50-layer-contracts.md`, `70-real-data-test.md` and `71-methods-log.md`. Status: December 2026. Statements marked **speculation** are not backed by a source or a measurement. Measured numbers come from small runs on the 2.43M-account global-test graph (section 6); scripts are in `research/prototypes/prior-art-groups/`, outputs in `research/data/global-test/prior-art/`.

## 0. Summary

- Nobody in industry publishes a method that is clearly better than ours for this exact job. Twitter's SimClusters is flat (about 145k small communities, no hierarchy). Graphika clusters with hierarchical agglomerative clustering on shared-follow similarity and then lets human experts group clusters into named groups. anvaka's Map of GitHub uses Leiden on a Jaccard similarity graph and names clusters with an LLM. theo.io uses HDBSCAN on the 2D map. Facebook found that the top level of its friendship graph is countries.
- The pattern we built (a k-nearest-neighbour graph of an embedding, then Leiden) is the standard single-cell genomics and map-making pattern, and Leiden is the standard optimiser. Building coarser levels by aggregating finer ones is exactly how Louvain and Leiden themselves work (Blondel et al. 2008), and running modularity with a resolution parameter on the aggregated graph optimises the same objective as on the full graph, constrained to unions of finer groups. So our method is not an invention. What we invented were the specific resolutions, chosen by eye.
- The established alternatives are: top-down recursive Leiden (graspologic `hierarchical_leiden`, used by Microsoft GraphRAG), agglomerative Paris (scikit-network), multilevel Infomap, and the nested stochastic block model (graph-tool). The nested SBM is the only one that chooses the number of levels and groups in a principled way, but graph-tool is not on PyPI and its inferential view does not fit a kNN graph of an embedding well (section 3.1).
- Measured on our graph (section 6): the aggregation is not the problem. Every neighbourhood and city sits in the parent that the RB objective prefers, including the test account's "French dev" neighbourhood, whose kNN weight goes mostly to that French city. Constrained (aggregated) levels lose under 1% of the objective against direct runs. The real weakness is seed stability: a second seed gives ARI 0.56 at the neighbourhood level and 0.64 to 0.66 above it, with equal quality. Paris gives lower modularity than Leiden at every level. Top-down recursive Leiden gives better and more balanced regions but needs the same per-level tuning below that. Multilevel Infomap is fast (under 5 min) but puts 44% of accounts in one top module and has tiny modules below. Running Leiden five times longer does not make it more reproducible (ARI 0.561 vs 0.556).
- Recommendation (section 7): keep Leiden on the kNN graph as the v1 grouping layer, with bottom-up aggregation (or top-down for the region level only, to be decided by the starter-pack test). Choose resolutions by a resolution profile with several seeds instead of by eye (Traag et al. 2013, Jeub et al. 2018), keep the warm start across versions as the main stability mechanism, test whether a fuller consensus run is worth its cost (one round raised reproducibility only from 0.56 to 0.62), and evaluate against Bluesky starter packs (section 3.3). Do not adopt nested SBM, Infomap, Paris or HDBSCAN for v1.

## 1. Industry systems

### 1.1 Twitter / X: SimClusters (KDD 2020) and TwHIN (KDD 2022)

What it does (paper, and the README in `twitter/the-algorithm`, `src/scala/com/twitter/simclusters_v2`):

1. Producer-producer similarity: cosine similarity of the follower sets of two producers (accounts that others follow). Edges below a threshold are dropped.
2. "KnownFor": community detection on that similarity graph by Metropolis-Hastings sampling (the paper calls it Neighborhood-aware MH), with a fixed number of communities k. Each producer is in at most one community. Production scale: the top 20M producers and k of about 145,000.
3. "InterestedIn": consumer vector = follow matrix x KnownFor matrix, then noise removal. Tweets and other items get vectors from the communities of the users who engage with them.

Hierarchy: none. SimClusters is flat and has many small communities (about 140 producers each on average). The README does not describe any hierarchy. The code is AGPL-3.0; the repository was last pushed in 2025-09 and is a code dump, not a maintained library.

TwHIN (El-Kishky et al., KDD 2022) is a multi-relation (follow, favourite, retweet, reply) TransE-style embedding trained with PyTorch-BigGraph on more than 10^9 nodes and 10^11 edges. It is an embedding, not a clustering; downstream it is clustered or used in nearest-neighbour retrieval. Doc 10 already covers it.

Take from it:
- The follower-set similarity (who follows you) is the production backbone for "who belongs with whom". Our two-sided embedding contains it.
- Production systems describe a user by membership in many small communities, not by a single position in a tree. For a map we need a single position and a tree, so SimClusters is evidence for the representation, not for the grouping.
- KnownFor (each producer in one community, consumers described by the communities they follow) is a good model for naming: a community is defined by its most-followed members inside the group. This is the "top accounts by in-group in-degree" fix that doc 71 already lists as a known flaw.

### 1.2 Meta / Facebook

- Ugander, Karrer, Backstrom, Marlow, "The Anatomy of the Facebook Social Graph" (arXiv 2011): on the full Facebook friendship graph, the global community structure is "driven by nationality". The top level of a social graph is country and language. (The paper reports a country-level modularity of about 0.75; I could not re-check the number on the abstract page, so treat it as unverified.)
- PyTorch-BigGraph (Lerer et al., SysML 2019) is Meta's open-source graph embedding at billions of nodes; again an embedding, not a hierarchy.
- Balanced label propagation (Ugander and Backstrom, WSDM 2013) and Social Hash (Kabiljo et al., VLDB 2017) partition the graph into balanced shards for infrastructure. They optimise edge locality with hard size constraints, which is a different goal from finding communities.
- I found no public Meta method for a hierarchical, named interest map.

Take from it: expect the region level of our tree to be mostly languages and countries (doc 70 confirms: UK, Spain, Brazil, Germany, France, Korea, Japan). A language feature is a cheap check for the region level (**speculation** that it helps beyond a check).

### 1.3 LinkedIn

I found no public description of a global, hierarchical community detection on the member graph. The public engineering posts cover per-member community structure in a member's own connections (group-chat recommendations, 2022) and organisational overlap. LiGNN (2024) is a GNN embedding. Nothing to take for the hierarchy.

### 1.4 Pinterest

- PinSage (Ying et al., KDD 2018): graph-convolution embedding of 3B pins.
- PinnerSage (Pal et al., KDD 2020): each user is represented by several embeddings. The user's recent pins are clustered with Ward hierarchical agglomerative clustering, which the paper prefers over k-means and complete linkage because it keeps clusters conceptually tight and picks the number of clusters from the merge distances. Each cluster is summarised by its medoid.

Take from it: hierarchical agglomerative clustering on embeddings is a production method, but at the scale of one user's pins (hundreds), not millions of accounts. The medoid idea (summarise a cluster by its most central member) is useful for naming.

### 1.5 Reddit

- Waller and Anderson, "Quantifying social organization and political polarization in online platforms", Nature 600 (2021): a community embedding of 10,006 subreddits from 5.1B comments (subreddits are similar if the same users comment in both), a 2D UMAP projection coloured by hierarchical clustering, and interpretable axes (age, gender, partisanship) defined by seed pairs of communities. Embedding and scores are public (CSSLab/social-dimensions).
- anvaka, Map of Reddit (2022): 176M comments from 2020 to 2021, Jaccard similarity between subreddits by shared commenters, graph clustering, then a cluster-level layout. The README warns that nearby countries "may be just an artifact" of the clustering and layout.

Take from it: the "seed pair" axis idea is a cheap way to give the map a meaningful orientation if the owner ever wants one (**speculation** for us). Reddit maps cluster communities (10^4 nodes), not users, so they do not answer the scale question.

### 1.6 TikTok and YouTube

Their public papers describe candidate generation and ranking (YouTube: Covington et al., RecSys 2016; TikTok: Monolith, Liu et al. 2022) and use topic taxonomies from knowledge graphs. I found no public description of user-community hierarchies. Nothing to take.

### 1.7 Graphika network maps

From Graphika's published research (McQuillan, McAweeney, Bargar, Ruch, "Cultural Convergence", arXiv 2007.03443, 2020; the same text appears in other Graphika papers):

1. Seed the map with hashtags or accounts; drop inactive accounts.
2. Collect the follow graph ("semi-stable relationships") among them and prune poorly connected nodes with k-core decomposition.
3. "Attentive clustering": hierarchical agglomerative clustering that assigns nodes to communities "based on shared following patterns".
4. "We label each cluster using machine learning and human expert verification and organize clusters into expert identified and labeled groups."

So Graphika's hierarchy has two levels: algorithmic clusters, and groups made by human analysts. Earlier Graphika work states that follow-based clusters are much more stable than mention- or retweet-based clusters, which matches our choice of follows. The exact algorithm is proprietary.

Take from it: (1) the k-core pruning step is a known way to drop weakly attached accounts before clustering (we use an edge-count threshold instead, which is similar); (2) a professional mapmaker's top level is hand-curated. A hand-edited `overrides.yaml` for regions (contract L) is consistent with that practice, not a hack.

### 1.8 Spotify, Every Noise at Once (naming analogy)

Glenn McDonald's Every Noise at Once (from The Echo Nest, later Spotify) placed about 6,000 genres on a 2D plane: roughly organic to mechanical vertically and dense/atmospheric to spiky/bouncy horizontally, from 13 audio features. The layout algorithm was never published. McDonald said every genre name was picked by a human, usually by adopting a name already used outside, sometimes by coining one ("preverb"). The site stopped updating after McDonald was laid off in December 2023.

Take from it: names that people accept come from the community's own vocabulary. For us that means the words people use in bios and starter-pack titles, not invented fantasy names. It also shows that a flat list of thousands of fine-grained named areas works as a map without an explicit hierarchy, as long as the 2D layout is meaningful.

### 1.9 anvaka, Map of GitHub (2023, updated 2025)

The closest open map-making pipeline to ours:

- Data: about 500M stars on about 690k repositories (GitHub Archive on BigQuery).
- Similarity: exact Jaccard similarity of stargazer sets (needed a 512 GB machine for a few hours). Other similarities were tried; Jaccard "gave the most believable results".
- Clustering: Leiden, "the best" of several tried, 1,500+ clusters.
- Layout: two stages. A layout of the clusters, then each cluster's nodes with `ngraph.forcelayout` inside its area. So every cluster is one contiguous country by construction.
- Names: ChatGPT with a system prompt ("master namer"), 1 to 3 words, "HIGHLY DISTINCT from all other countries", avoid generic words like "Hub" or "Nexus"; re-query at higher temperature when a name is too close to an existing one; manual fixes by pull request.
- Rendering: GeoJSON, `tippecanoe` vector tiles, MapLibre.

Take from it: the same building blocks as ours (Leiden on a similarity graph) work for a well-received map at 690k nodes. Its naming prompt and the "re-ask if too similar" rule are directly reusable. Its two-stage layout guarantees contiguous countries, which our t-SNE layout does not (that is a contract D question, see 10, section 5.1).

## 2. Bluesky and the fediverse

### 2.1 Existing Bluesky maps

| Map | Data | Method | Hierarchy | Names |
|---|---|---|---|---|
| theo.io, bluesky-map.theo.io (2026-02, offline since late 2026, archived) | 3.1M accounts, 918M follows | BPR two-tower follow model, t-SNE of follower side | Flat HDBSCAN clusters on the 2D map (1,939 labelled) | LLM (Claude Haiku) from 30 random bios |
| Joel Gustafson, aurora.ndimensional.xyz (2024-11) | 7.7M nodes after filtering, about 500M follows | GGVec embedding + UMAP; ForceAtlas2 tried and rejected | k-means colours only | None |
| Jaz (Jaz's Atlas, `ericvolp12/bsky-graph`, 2023) | Engagement graph (replies, likes), small (the Neo4j write-up used 20k users) | ForceAtlas2 layout, Louvain colours | None | None |

Details of theo.io and Gustafson are in 10, section 1. I found no Nomic Atlas map of the Bluesky follow graph. map.sky.boo is a fork of theo.io.

### 2.2 Research papers on Bluesky structure

- Quelle and Bovet, "Bluesky: Network topology, polarization and algorithmic curation", PLOS ONE 20(2) e0318034 (2025): about 5M users, February 2023 to May 2024, follow, reply, like and repost layers; heavy-tailed degrees, high clustering, short paths; two homophilic clusters on the Israel-Palestine topic. No full-graph hierarchy.
- Failla and Rossetti, "I'm in the Bluesky Tonight", PLOS ONE 19(11) e0310330 (2024): a dataset of 4M users' posts and interactions. Not a community study.
- A longitudinal misinformation study (arXiv 2505.02317, 2025) runs Louvain on a repost network and finds 14,381 communities. Different graph and goal.
- BlueTempNet (arXiv 2407.17451, 2024): a temporal multi-network dataset (follows, blocks, feed membership); uses Leiden on a projected graph.

None of them builds a hierarchy of the follow graph at our scale. There is no Bluesky community list that we could adopt.

### 2.3 Starter packs as labelled data

Starter packs are the strongest public, crowd-sourced community signal on atproto:

- Lexicon: `app.bsky.graph.starterpack` has `name`, `description`, `list` (AT-URI of an `app.bsky.graph.list`) and `feeds`. The list's `purpose` is `app.bsky.graph.defs#referencelist` ("used only for reference purposes such as within a starter pack"). There is also `app.bsky.graph.referencelistoptout`, a record by which an account asks to be omitted from the public presentation of a reference list. If we use packs, we must honour these opt-outs.
- Balduf, Sokoto, Baronchelli, Krol, "Bootstrapping Social Networks: Lessons from Bluesky Starter Packs", ICWSM 2025: 25M users, 335k packs with 1.73M members; packs created about 309M follow edges, about 20% of all follows.
- Smith, Amburg, Kumar, Foucault Welles, Landry, "A Blue Start", arXiv 2505.11608 (2025), Scientific Data (2026): 39.7M accounts, 2.4B follows and 365.8k starter packs as a hypergraph, crawled up to November 2025, deposited at ICPSR SOMAR (doi:10.3886/ICPSR300499) under CC-BY with a no-reidentification clause. Leiden on the pack co-membership projection gives 503 clusters, and packs are concentrated in one cluster (mean normalised entropy 0.16 against 0.576 for a configuration-model null). The authors propose it as a community-detection benchmark.
- Failla, Freitas, Rossetti, Ferreira, "Structure, Topics, and Diffusion Effects of Bluesky Starter Packs", arXiv 2608.17489 (2026): about 50k English packs; on average only 31% of in-pack follow edges were created after the pack, so packs "primarily surface existing communities rather than new ones". They also find many auto-generated personal packs.
- Adleyba and Varol, "Who Belongs Together?", arXiv 2609.31297 (2026): 2,718 active packs, 145k accounts, 17 topical categories; pack members have higher follow reciprocity than same-topic non-members.

Take from it: starter packs reflect existing follow communities, so they are fair test labels for a follow-graph grouping, and they come with human-written names and descriptions that are ideal naming input. They are not clean ground truth: personal packs ("people I like") are noise, packs overlap, and metadata is never a full ground truth (Peel, Larremore, Clauset, Science Advances 2017). Curate lists (`#curatelist`) are a second, smaller source. Feeds with custom algorithms are opaque and not useful as labels.

### 2.4 Fediverse

Mastodon studies (Zignani, Gaito, Rossi, "Follow the Mastodon", ICWSM 2018, 400k users and 5.5M follow links; their "Footprints of a Mastodon" workshop paper, 2019; La Cava, Greco, Tagarelli, "Understanding the growth of the Fediverse through the lens of Mastodon", Applied Network Science 2021, with a 2024 follow-up in Social Network Analysis and Mining) find that the follow graph is strongly clustered by instance and that instances form a small-world, disassortative meta-graph. The maps (fediverse.space, Etienne Come's Mapstodon) work at the instance level. Nothing transfers to account-level hierarchy, except the reminder that on a federated network the server is itself a strong community label (for atproto, the PDS host is a weak one, because most accounts sit on Bluesky's PDSes).

## 3. Academic methods for multi-scale communities

### 3.1 Comparison

| Method | Hierarchy | Scale (real numbers) | Stability | Library, licence, status | Fit for us |
|---|---|---|---|---|---|
| Louvain (Blondel et al., J. Stat. Mech. 2008) | Built in: each aggregation pass is a level | The paper reports a 118M-node, 1B-link web graph | Varies by seed; can give badly connected communities (up to 25% badly connected, 16% disconnected per Traag et al.) | igraph, networkx, many | Superseded by Leiden |
| Leiden (Traag, Waltman, van Eck, Sci. Rep. 2019), RB modularity or CPM | One partition per resolution; hierarchy by aggregation (bottom-up) or by recursion (top-down) | Paper runs on up to Web UK 2005 (39M nodes, 783M edges). Ours: 7.5 min for 2.4M nodes / 30M edges with `n_iterations=2` | Ours: ARI 0.56 between two seeds at resolution 20, equal quality (section 6.2) | `leidenalg` 0.12.0 (GPL-3.0, active), igraph `community_leiden`, `graspologic-native` 1.3.1 (MIT, Rust), cuGraph | Current choice |
| Top-down recursive Leiden (graspologic `hierarchical_leiden`) | Splits every community larger than `max_cluster_size` with a new Leiden run on its subgraph, recursively | Same as Leiden | Same | `graspologic` 3.4.4 (MIT), used by Microsoft GraphRAG | Alternative, tested in section 6 |
| Paris (Bonald, Charpentier, Galland, Hollocou, KDD MLG workshop 2018) | Full binary dendrogram, agglomerative, parameter-free, modularity-inspired distance, nearest-neighbour chain | Ours: 695 s single-threaded for 2.4M nodes / 30M edges, about 9 GB | Deterministic | `scikit-network` 0.33.5 (BSD, active) | Tested in section 6; flat cuts are worse than Leiden |
| Multilevel Infomap (Rosvall and Bergstrom, PLoS ONE 2011) | Map equation chooses the number of levels and modules | Ours: 279 s, 5.6 GB for 2.4M nodes / 30M edges, one trial | Seed-dependent, run several trials | `infomap` 2.16.1 (GPL-3.0, active) | Tested in section 6: one giant top module (44%), tiny modules below |
| Nested SBM (Peixoto, PRX 2014; merge-split MCMC, PRE 2020) | Hierarchy of block models; number of levels and groups chosen by minimum description length; resolution scale down to about ln N instead of about sqrt(N) | O(E ln^2 V); "reliable results for networks in excess of 10^7 edges"; largest network in the PRX paper 3.8M nodes / 16.5M edges | MCMC; partitions can be summarised by consensus "modes" (Peixoto, PRX 2021) | `graph-tool` (LGPL-3.0), conda or distro packages only, not on PyPI | Principled but heavy; see below |
| Markov stability (Delvenne, Yaliraki, Barahona, PNAS 2010) | Scans Markov time; robust scales are plateaus | Needs a matrix exponential or a long random-walk computation; practical for 10^3 to 10^5 nodes (**estimate**) | Robustness is the selection criterion | `PyGenStability` 0.2.7 (GPL-3.0; ACM TOMS 2024) | Too slow at 2.4M nodes |
| HDBSCAN (Campello et al. 2013; McInnes et al., JOSS 2017) on embeddings, EVoC | Condensed cluster tree; EVoC exposes `cluster_layers_` and `cluster_tree_` | Fast on 2D (0.4 s for 100k in 10); EVoC's README shows 100k x 1,024 examples, no large benchmark | Labels noise; density estimates vary with sampling | `fast_hdbscan` 0.3.4, `evoc` 0.3.2 (BSD-2, Tutte Institute), both active | Noise is incompatible with contract C; on 2D it was clearly worse in 10, section 5.1 |
| Spectral / recursive bisection (METIS, KaHIP) | Top-down by construction | Very fast | Deterministic | METIS (Apache-2.0), KaHIP (MIT) | Optimises balanced cuts, not communities |
| Consensus clustering (Lancichinetti and Fortunato, Sci. Rep. 2012; multiresolution and hierarchical: Jeub, Sporns, Fortunato, Sci. Rep. 2018) | Jeub et al. recurse into clusters and stop when no significant sub-clusters remain | Needs many runs; co-classification matrix only on the kNN edges is cheap | The goal of the method | Jeub: MATLAB (`LJeub/HierarchicalConsensus`); Lancichinetti-Fortunato is easy to do with leidenalg | Use for stability |

Why not the nested SBM for v1, despite being the most principled method:

1. It is an inferential method: it asks which generative model explains the edges (Peixoto, "Descriptive vs. inferential community detection", Cambridge Elements 2023). Our graph is a kNN graph built from an embedding, so its edges are an artifact of k and of the embedding, not observed relations. Fitting a generative model to them answers the wrong question. Our goal is descriptive (cut the map into cities of useful size), which Peixoto himself accepts as a legitimate use of descriptive methods. Running the nested SBM on the raw 1B-edge follow graph would be the inferential use, and it does not fit our 30 GB machine (**estimate**: graph-tool stores edges with 64-bit indices and per-edge state).
2. It chooses the group sizes for us. We need size bands (neighbourhoods of a few thousand, cities of tens of thousands), so we would have to override the model selection anyway.
3. graph-tool is not installable with `uv`; it needs conda, a distro package or Docker, which breaks the "uv run" pipeline.

Peixoto's critique of modularity still matters: modularity finds groups even in random graphs, and a kNN graph of a smooth embedding has continuous regions that any partition will cut somewhere. Our groups are therefore partly arbitrary borders inside continuous areas. That is acceptable for a map (countries also have arbitrary borders), but it means seed stability and contiguity must be checked, not assumed.

### 3.2 Is bottom-up aggregation a known good practice?

Yes:

- It is the Louvain algorithm's own definition of a hierarchy: each pass aggregates the communities of the previous pass into nodes and optimises again, and Blondel et al. present the intermediate levels as a hierarchical community structure. igraph exposes it as `community_multilevel(return_levels=True)`.
- With the Reichardt-Bornholdt (RB) configuration model, quality on the aggregated graph (with self-loops carrying the internal weight) equals quality on the full graph for the induced partition. So our city level is exactly "maximise RB modularity at resolution 5 on the account graph, under the constraint that every neighbourhood stays whole". That is a known, well-defined objective, not an ad-hoc merge.
- Leskovec, Lang, Dasgupta, Mahoney (Internet Mathematics 2009) show that the best communities in large social networks are small (around 100 nodes) and that larger groups "blend into" an expander-like core. Coarse levels are therefore weaker by nature, whichever method builds them. Building them from well-defined small groups is the usual answer.

Top-down recursion is also standard (graspologic `hierarchical_leiden`, GraphRAG; recursive bisection; Jeub et al. 2018 recurse into clusters). Its known weakness is the mirror image of ours: a top-level cut cannot be undone, and a small community that straddles two top-level groups is split between them. Its strength is that the top level is optimised on the full graph rather than on a fixed set of neighbourhoods.

What the literature does not support is choosing a resolution by looking at the picture once. The established practice is a resolution profile (Traag, Krings, Van Dooren, "Significant scales in community structure", Sci. Rep. 2013; `leidenalg.Optimiser.resolution_profile`) or a scan across scales with a stability criterion (Markov stability, multiresolution consensus), choosing resolutions where the partition is stable over a range of resolutions and across seeds.

### 3.3 Evaluating hierarchies without ground truth

Intrinsic measures:

- Per level: modularity at the level's own resolution, coverage (share of edge weight inside groups), conductance per group, and the network community profile (Leskovec et al. 2009).
- Whole tree: Dasgupta's cost (Dasgupta, STOC 2016) and the tree sampling divergence (Charpentier and Bonald, IJCAI 2019). Both are in scikit-network (`dasgupta_score`, `tree_sampling_divergence`) but need a full dendrogram; `tree_sampling_divergence` failed on our 2.4M-node graph with a `KeyError` inside scikit-network (section 6).
- Description length (nested SBM) and code length (Infomap) are intrinsic scores, but only comparable within their own model.

Stability measures:

- ARI or NMI between runs with different seeds, or on bootstrapped or edge-perturbed graphs; consensus clustering (Lancichinetti and Fortunato 2012); partition modes (Peixoto, PRX 2021).
- Hierarchical mutual information (Perotti, Tessone, Caldarelli, PRE 2015; adjusted version by Perotti, Almeira, Saracco 2020) compares two whole hierarchies, not only one level at a time.

Extrinsic measures:

- Metadata agreement: for us, starter packs and curate lists (section 2.3). Use per-pack entropy over groups (as in "A Blue Start") or the share of a pack in its top group, per level. Follow Peel et al. (2017): disagreement with metadata does not prove the grouping wrong.
- Human review of names: word-intrusion style tests (Chang et al., "Reading Tea Leaves", NeurIPS 2009) for topic labels.

Hierarchy-specific consistency (what we lacked): for each child, compare the edge weight to its siblings with the edge weight to the strongest other parent. Doc 70's dev neighbourhood under "French politics" looked like such a case. Because RB modularity penalises large parents, raw weight alone over-reports misplacement, so the check must also compute the RB gain of each candidate parent (section 6.1 does both).

## 4. Social-network maps as visualisations

- Gephi with ForceAtlas2 (Jacomy, Venturini, Heymann, Bastian, PLoS ONE 2014) and Louvain colours is the standard "Twitter map" recipe in journalism and research. Communities are colours, not regions; there is no hierarchy, and it does not scale past about 10^5 to 10^6 nodes (Gustafson, 10, section 1.2). Kumu, Graphistry, Cosmograph and cosmos.gl are in the same family (force layouts, GPU or hosted).
- GMap (Gansner, Hu, Kobourov, IEEE PacificVis 2010; IEEE CG&A 2010) turns clusters into countries: points are laid out, clusters are found, and country borders come from a Voronoi-like tessellation that follows the point sets. It is in Graphviz as `gvmap`. GMap countries can be fragmented; Kobourov, Pupyrev, Simonetto (EuroVis 2014) give methods that keep regions contiguous.
- anvaka's maps (GitHub, Reddit) lay out clusters first and members inside each cluster second, so countries are contiguous by construction, and they render as vector tiles with MapLibre.
- theo.io shows labels by size (bigger labels appear at lower zoom) over a flat clustering.
- Tutte Institute: `datamapplot` 0.7.3 (MIT) draws label layers by zoom and has a topic-tree sidebar; `toponymy` 0.5.5 (MIT) builds layered clusters and names each layer with an LLM, and `evoc` 0.3.2 (BSD-2) clusters embeddings into `cluster_layers_` with a `cluster_tree_`. The datamapplot examples build their layers with `fast_hdbscan` on the 2D map. These are all active (pushed in 2026-12).
- Every Noise at Once is a flat map of named points with meaningful axes.

How maps handle hierarchy in 2D: every tool above does it with zoom-dependent labels (coarse labels at low zoom, fine labels at high zoom), not with nested borders. Nested borders appear only when the layout is hierarchical itself (anvaka's two-stage layout, GMap per level). For profile.garden this means region, city and neighbourhood labels need not be drawn as nested borders; label anchors and zoom thresholds (contract L and the viewer) are enough. Contiguity of a group in 2D is a property of the layout, not of the grouping.

## 5. What we did, in the terms of the literature

| Our step (71) | Name in the literature | Verdict |
|---|---|---|
| 15-NN cosine graph of the embedding | kNN graph, as in single-cell pipelines (scanpy, Seurat) and theo.io-style maps | Standard |
| Leiden, RB modularity, resolution 20, `n_iterations=2` | Leiden with a resolution parameter | Standard |
| Merge groups below 50 into their best-connected neighbour | Post-processing of small communities | Common, ad hoc but harmless |
| Aggregate, Leiden at 5, aggregate, Leiden at 0.5 | Louvain/Leiden multilevel aggregation with explicit resolutions | Known practice; equivalent to constrained RB optimisation |
| Resolutions picked by looking at one result | None | Not supported; replace with a resolution profile and stability |
| One seed | None | Not supported; check stability or use consensus |
| Cohesion = share of internal kNN weight | Coverage / 1 - conductance per group | Standard |
| Names from c-TF-IDF + top accounts by global in-degree | BERTopic c-TF-IDF; KnownFor-style top accounts should be by in-group in-degree | Fix the ranking (already listed in 71) |

## 6. Experiments on the global-test graph

Graph: the cached symmetric 15-NN graph (2,428,291 nodes, 59.3M stored entries, that is about 29.7M undirected edges), weight = 1 - cosine distance. "Q" is modularity at resolution 1 unless a resolution is given. "Misplaced" means a child group with more edge weight to another parent than to its own siblings (single-child parents excluded and reported separately). The machine was shared with other jobs during the runs, so times are upper bounds.

Scripts: `common.py` (loaders, modularity, ARI), `a_baseline_paris.py`, `b_topdown_stability.py`, `c_diagnose.py`, `d_infomap.py`, `e_match.py`, `f_iterations.py`, `g_rb_check.py`, `h_consensus.py`. Logs: `a.log`, `b.log`, `d.log`, `f.log`, `h.log` (the `c`, `e` and `g` outputs are quoted below). Python 3.12, numpy, scipy, igraph 1.0.0, leidenalg 0.12.0, scikit-network 0.33.5, infomap 2.16.1 (pinned in the script headers).

### 6.1 The current hierarchy

| Level | Groups | Size min / median / max | Q | Coverage |
|---|---|---|---|---|
| region (Leiden 0.5 on the city graph) | 84 | 17 / 2,372 / 291,341 | 0.889 | 0.941 |
| city (Leiden 5 on the neighbourhood graph) | 245 | 17 / 7,451 / 49,978 | 0.871 | 0.880 |
| neighbourhood (Leiden 20 on accounts) | 591 | 17 / 3,571 / 12,891 | 0.826 | 0.829 |

Parent consistency (`c_diagnose.py`):

- 106 of 245 cities have a single neighbourhood, and 50 of 84 regions have a single city. So many "cities" are just a neighbourhood with a second name, and many "regions" are one city. That is a direct effect of the resolutions 5 and 0.5 on the small aggregated graphs.
- Among the rest, 140 of 485 neighbourhoods (28% of accounts) send more kNN weight to some other city than to their own siblings, and 44 of 195 cities (19% of accounts) do the same at the region level.
- But none of them is misplaced under the objective that built the level (`g_rb_check.py`): for all 140 and all 44, the RB modularity gain is highest for the parent they are in. The strongest other parent is much larger (median 25k vs 11k accounts for cities, 187k vs 35k for regions), and RB modularity at a high resolution penalises joining large groups. The "misplacement" is the resolution's size penalty at work, not a greedy error.
- The test account's neighbourhood (L2-475, the "French dev" case in 70) sends 1,540 units of weight to its parent city L1-1, and at most 267 to any other city. Its parent is right for the graph. The problem in 70 is inside the neighbourhood or in its label, not in the aggregation.

### 6.2 Seed stability (the real weakness)

Rerunning the same bottom-up pipeline with `seed=1` instead of 0 (`b_topdown_stability.py`, `e_match.py`):

| Level | Groups (seed 0 / 1) | ARI | Accounts in groups with a Jaccard >= 0.5 match | >= 0.8 match |
|---|---|---|---|---|
| region | 84 / 88 | 0.660 | 77.5% | 37.3% |
| city | 245 / 251 | 0.641 | 74.3% | 30.1% |
| neighbourhood | 591 / 597 | 0.556 | 57.7% | 17.2% |

Quality is the same for both seeds (Q within 0.002 at every level), so these are different, equally good partitions. On synthetic data (10, section 5.3) a cold rerun gave ARI 0.98; on the real graph it is 0.56 at the fine level. The borders of neighbourhoods and cities are largely arbitrary cuts through continuous regions of the embedding, which is what Peixoto's critique and Leskovec et al.'s community profile predict for groups of thousands of accounts. With `n_iterations=2` Leiden has also not converged; section 6.4 measures whether more iterations help.

### 6.3 Bottom-up vs direct vs top-down

Direct Leiden on the account graph at the city and region resolutions, compared with our constrained (aggregated) levels at the same resolution:

| Level | Direct run | Our aggregated level | ARI direct vs ours |
|---|---|---|---|
| city, gamma 5 | 233 groups, Q(5) = 0.8436, 394 s | 245 groups, Q(5) = 0.8373 | 0.613 |
| region, gamma 0.5 | 73 groups, Q(0.5) = 0.9237, 408 s | 84 groups, Q(0.5) = 0.9149 | 0.642 |

The constraint (keep neighbourhoods whole) costs under 1% of the objective, and the direct and constrained results differ by about as much as two seeds of the same method (ARI 0.61 to 0.64 vs 0.64 to 0.66). Bottom-up aggregation is not what makes the levels unstable.

Top-down recursive Leiden (graspologic / GraphRAG pattern; resolution 1 on the whole graph, then resolution 1 inside each group, twice; groups below 50 merged):

| Level | Groups | Size min / median / max | Q | Coverage | ARI vs ours |
|---|---|---|---|---|---|
| region | 96 | 17 / 6,662 / 137,558 | 0.903 | 0.934 | 0.485 |
| city | 1,263 | 17 / 937 / 20,937 | 0.796 | 0.798 | 0.271 |
| neighbourhood | 8,920 | 12 / 177 / 3,331 | 0.616 | 0.616 | 0.100 |

Time: 476 s for the top level, then 225 s and 143 s for the two split levels. Observations:

- At the top level, top-down gives better modularity (0.903 vs 0.889) with more balanced regions (largest 138k vs 291k), and only 24 single-child regions. This is the clearest win of any alternative.
- With the default resolution 1 inside every subgraph, each split produces 10 to 15 children, so the lower levels are far too fine. Recursion needs per-level resolutions (or `max_cluster_size`) just like aggregation does; it does not remove the tuning.
- Children are by construction strongly tied to their parent: only 4% of accounts sit in a neighbourhood that is more connected to another city than to its siblings (bottom-up: 28%), and 2% at the region level (bottom-up: 19%). Note that this is partly because the top-down levels are finer.

### 6.4 Paris, Infomap, and Leiden iterations

Paris (`a_baseline_paris.py`):

- Full account graph: 695 s single-threaded, about 9 GB. Straight dendrogram cuts at 606, 262 and 104 groups give Q = 0.713, 0.777 and 0.834, all below Leiden at similar counts (0.826, 0.871, 0.889), and each cut contains singleton groups. Balanced cuts (`cut_balanced`, max 12k / 50k / 300k) are no better (Q 0.721, 0.795, 0.820).
- Paris on our 591 neighbourhoods (as an alternative to Leiden for the upper levels): 245 cities with Q = 0.856 (Leiden aggregation: 0.871) and more even sizes; 84 regions with Q = 0.885 (Leiden: 0.889), largest region 105k instead of 291k. ARI to our levels 0.70 and 0.45.
- `tree_sampling_divergence` crashed with a `KeyError` inside scikit-network 0.33.5 on the full dendrogram, so no tree-level score.

Multilevel Infomap (`d_infomap.py`, one trial, undirected weighted kNN graph): 279 s and about 5.6 GB, the fastest method tested. It found 109 top modules and a tree up to 7 levels deep, but:

| Infomap level | Groups | Size min / median / max | Q | Best ARI vs our levels |
|---|---|---|---|---|
| 1 | 110 | 10 / 3,322 / 1,059,182 | 0.740 | 0.214 (region) |
| 2 | 6,018 | 1 / 56 / 80,670 | 0.796 | 0.472 (city) |
| 3 | 25,479 | 1 / 49 / 21,534 | 0.597 | 0.188 (neighbourhood) |
| 4 to 6 | about 37,000 to 38,000 | median about 44 | 0.52 | below 0.04 |

The top level puts 44% of all accounts in one module, and below that the modules are tiny (median 40 to 60 accounts), which matches the map equation's preference for small, tight flow modules (and Leskovec et al.'s "best communities are about 100 nodes"). There is no parameter to ask for city-sized groups (Infomap has a Markov-time option, not tested). For a map with size bands this is the wrong shape. It could be a useful source of fine "blocks" inside neighbourhoods (**speculation**).

Leiden iterations (`f_iterations.py`, resolution 20 on the account graph, seeds 0 and 1):

| `n_iterations` | Time per run | Groups | Q(20) | ARI seed 0 vs 1 |
|---|---|---|---|---|
| 2 (as in global-test) | 379 s | 600 / 606 | 0.77314 / 0.77329 | 0.556 |
| 10 | about 1,145 s | 613 / 621 | 0.77398 / 0.77413 | 0.561 |

Five times more iterations improve the objective by 0.1% and do not improve reproducibility. The instability is a property of the objective on this graph (many near-equal optima), not of an unconverged optimiser. This is the strongest argument for consensus clustering, or for accepting that neighbourhood borders are map devices (section 7.4).

Consensus clustering (`h_consensus.py`, Lancichinetti and Fortunato 2012, one round, restricted to kNN edges): two independent consensus results, each from 3 Leiden runs at resolution 20 (seeds 0, 2, 4 and 1, 3, 5). Each kNN edge is weighted by its weight times the share of runs that put both ends together; edges with a share below 0.5 are dropped (15% of edges), then Leiden runs once more on the reweighted graph.

| | Groups | Size min / median / max | Q(20) on the original graph | ARI between the two |
|---|---|---|---|---|
| Plain runs (pairwise within each set) | about 600 | 16 / about 3,400 / about 13,000 | 0.773 | 0.544 to 0.581 |
| Consensus A vs consensus B | 956 / 1,008 | 1 / 1,206 / 13,990 and 1 / 978 / 12,575 | 0.770 / 0.771 | 0.624 |

One round of consensus raises reproducibility from about 0.56 to 0.62, costs 0.3% of the objective, and splits more finely (dropped edges leave small fragments, including singletons that would need the existing small-group merge). It helps, but it does not make neighbourhoods reproducible. More runs per set and iterated rounds would help more (the method iterates until the runs agree); this was not tested because each Leiden run takes about 7 minutes here.

## 7. Recommendation for the grouping layer (contract C)

### 7.1 Keep

- kNN graph of the similarity vectors plus Leiden (`leidenalg` 0.12.0, RB modularity, `n_iterations=2`). This is the standard pattern, it is what anvaka used for the Map of GitHub, and it beat Paris and Infomap on our graph for the sizes we need (section 6).
- Bottom-up aggregation for cities (and for regions unless item 1a wins). It is Louvain's own definition of a hierarchy, it optimises the same RB objective as a direct run (constrained to whole neighbourhoods), it guarantees nesting, every child is in the parent the objective prefers, and on our graph it differs from a direct run by about as much as two seeds differ from each other. Top-down recursion is an equally established alternative; it is better at the region level and not clearly better below (section 6.3).
- Contract C as written. Nothing in the literature argues for a different interface: every method above produces nested partitions, which map onto `groups.parquet` and `membership.parquet` directly.

### 7.2 Change

1. **Choose resolutions with a method, not by eye.** For each level, run `leidenalg.Optimiser().resolution_profile` (or a simple scan) over a range of resolutions on the graph of that level, with 5 seeds per resolution, and pick the resolution inside the wanted size band (contract C has no size rule; the size bands come from the brief and from placement) where the seed-to-seed ARI is highest (Traag et al. 2013; Jeub et al. 2018). Also count single-child parents: today 106 of 245 cities are one neighbourhood and 50 of 84 regions are one city (section 6.1), which means the upper resolutions are too high for a three-level tree. Record the chosen values, the ARI and the single-child counts in the build manifest.
1a. **Try top-down for the region level only.** Leiden at resolution 1 on the whole account graph gave better and more balanced regions than aggregation (Q 0.903 vs 0.889, largest 138k vs 291k, section 6.3). Regions from a direct run, then cities and neighbourhoods by bottom-up aggregation inside each region (or the current pipeline with the region level replaced by the majority region of each city), is a mix that the literature supports in both halves. Decide with the starter-pack test.
2. **Make the fine level reproducible.** Seed-to-seed ARI is 0.56 at the neighbourhood level and only 17% of accounts sit in neighbourhoods with a Jaccard >= 0.8 match in the other run (section 6.2). The established fixes, in order of cost:
   - Running Leiden longer does not help (section 6.4: 10 iterations instead of 2 gives ARI 0.561 instead of 0.556), so keep `n_iterations=2`.
   - Consensus clustering (Lancichinetti and Fortunato 2012): R runs with different seeds, reweight each kNN edge by the share of runs in which its two ends are together, drop edges below a threshold, and cluster again; repeat until the runs agree. Only kNN edges are needed, so the co-classification data is the same size as the graph. It is a short loop around `leidenalg`, not a new method. Measured: one round with 3 runs raises reproducibility from 0.56 to 0.62 (section 6.4). Worth it only if more runs and rounds raise it much further; otherwise the build time (about 7 min per run) is not justified.
   - Across versions, keep the warm start (`initial_membership`) and Jaccard matching from 10, section 5.3. This is the mechanism that matters most for the product: the map must not reshuffle between versions, and a warm start anchors the borders to the previous version whatever their origin. It does not make the first build less arbitrary.
   - Accept that neighbourhood borders are partly arbitrary. Two seeds give equally good partitions that differ, which is what the literature predicts for groups of thousands of accounts (Leskovec et al. 2009). The map only needs borders that are reasonable, contiguous and stable over time, not unique.
3. **Rank "top accounts" by in-group in-degree** (SimClusters KnownFor, PinnerSage medoids). Already listed in 71; the literature agrees.
4. **Treat the "French dev neighbourhood" as a neighbourhood or naming problem, not an aggregation bug.** The neighbourhood sends 1,540 units of kNN weight to the French city and at most 267 to any other city (section 6.1), so its parent is correct for the graph. Either the neighbourhood itself mixes French and non-French developers (check its members' languages), or its label came from a few famous French members.
5. **Add the parent-consistency report** (raw-weight siblings vs strongest other parent, plus the RB gain check from `g_rb_check.py`) to `review.md`, and fail the build only on RB-misplaced children, which were zero in the global-test build.
6. **Use starter packs as evaluation labels and naming input.** Fetch starter-pack records and their `referencelist` members (from the "A Blue Start" deposit for the bootstrap, then live), drop personal packs (heuristic: pack size < 5, or a name that contains the creator's handle; **speculation**, check by hand), honour `referencelistoptout`, and report per level: the median share of a pack's members in its top group, and the per-pack normalised entropy against a shuffled baseline. Pack names and descriptions go into the naming prompt next to c-TF-IDF keywords and top accounts.
7. **Naming practice from the maps above:** LLM names with an explicit distinctness rule and a re-ask when a name is too close to a sibling (anvaka), names from the community's own vocabulary (Every Noise), and human-curated top-level names in `overrides.yaml` (Graphika's expert groups). Regions will mostly be languages and countries (Facebook), which makes their names easy to curate by hand.

### 7.3 Do not adopt (for v1)

- Nested SBM (graph-tool): wrong question for a kNN graph, chooses its own sizes, not installable with uv (section 3.1). Revisit only if we cluster the raw follow graph on a bigger machine.
- Infomap and Paris: measured worse for our size bands (section 6).
- HDBSCAN or EVoC on the embedding or the map: noise points violate contract C, and 10 already measured HDBSCAN on 2D as clearly worse.
- Markov stability: does not scale to 2.4M nodes.

### 7.4 What to test next

1. Resolution profile with 5 seeds per level (item 1) on the global-test graph: about 5 x 7.5 min per resolution for the fine level; the aggregated levels take seconds.
2. Consensus Leiden with R = 5 to 10 and two or three rounds at the chosen fine resolution: does reproducibility go well above the 0.62 of one round with R = 3? If not, drop consensus from the plan.
3. Starter-pack agreement for: current hierarchy, consensus hierarchy, top-down hierarchy. This is the first extrinsic test we have, and it decides between methods that the intrinsic numbers cannot separate.
4. Hierarchical mutual information (Perotti et al. 2015) between consecutive builds, as the stability number for the release notes.
5. **Speculation:** if the neighbourhood level stays unstable after consensus, the honest conclusion is that the follow graph has no natural borders at that scale (Leskovec et al. 2009; Peixoto 2023) and that neighbourhoods are a map device. Then a cheaper and more stable choice is to cut neighbourhoods geometrically inside each city on the 2D layout (for example k-means on D within each city, sized by placement). That would move the finest level from contract C into placement and needs an owner decision.

## Sources

Industry and maps:

- Satuluri et al., "SimClusters: Community-Based Representations for Heterogeneous Recommendations at Twitter", KDD 2020, pp. 3183-3193: https://dblp.uni-trier.de/rec/conf/kdd/SatuluriWZQWDTJ20.html ; code and README: https://github.com/twitter/the-algorithm/tree/main/src/scala/com/twitter/simclusters_v2 (AGPL-3.0, last push 2025-09)
- El-Kishky et al., "TwHIN: Embedding the Twitter Heterogeneous Information Network", KDD 2022 (see 10)
- Ugander, Karrer, Backstrom, Marlow, "The Anatomy of the Facebook Social Graph", arXiv 1111.4503 (2011): https://arxiv.org/abs/1111.4503
- Lerer et al., "PyTorch-BigGraph", SysML 2019; Ugander and Backstrom, "Balanced label propagation for partitioning massive graphs", WSDM 2013; Kabiljo et al., "Social Hash Partitioner", VLDB 2017
- LinkedIn engineering, community-building recommender for group chats (2022): https://engineering.linkedin.com/blog/2022/community-building-recommender-for-group-chats-in-linkedin-messa ; LiGNN, arXiv 2402.11139
- Pal et al., "PinnerSage", KDD 2020: https://arxiv.org/abs/2007.03634 ; Ying et al., "PinSage", KDD 2018
- Waller and Anderson, "Quantifying social organization and political polarization in online platforms", Nature 600, 264-268 (2021): https://www.nature.com/articles/s41586-021-04167-x ; data: https://github.com/CSSLab/social-dimensions
- anvaka, Map of Reddit: https://github.com/anvaka/map-of-reddit ; Map of GitHub: https://github.com/anvaka/map-of-github (README read 2026-12-09)
- Covington, Adams, Sargin, "Deep Neural Networks for YouTube Recommendations", RecSys 2016; Liu et al., "Monolith", arXiv 2209.07663 (2022)
- McQuillan, McAweeney, Bargar, Ruch, "Cultural Convergence: Insights into the behavior of misinformation networks on Twitter", arXiv 2007.03443 (2020), section 2.3: https://arxiv.org/abs/2007.03443 ; Graphika: https://www.graphika.com/how-it-works
- Every Noise at Once: https://en.wikipedia.org/wiki/Every_Noise_at_Once ; TechCrunch, 2024-02-12: https://techcrunch.com/2024/02/12/every-noise-shut-down-spotify-layoffs ; Spotify for Artists, "How Spotify discovers the genres of tomorrow": https://artists.spotify.com/blog/how-spotify-discovers-the-genres-of-tomorrow ; interview: https://jbushnell.substack.com/p/wednesday-investigations-211-glenn

Bluesky and fediverse:

- theo.io and Gustafson: see sources in 10. Gustafson: https://joelgustafson.com/posts/2024-11-12/visualizing-13-million-bluesky-users ; FlowingData on theo.io: https://flowingdata.com/2026/02/11/network-map-of-bluesky-users/
- Jaz's Atlas: https://github.com/ericvolp12/bsky-graph ; Neo4j write-up: https://neo4j.com/blog/developer/bluesky-user-interaction-graph/
- Quelle and Bovet, PLOS ONE 20(2) e0318034 (2025): https://arxiv.org/abs/2405.17571
- Failla and Rossetti, PLOS ONE 19(11) e0310330 (2024): https://arxiv.org/abs/2404.18984
- Longitudinal misinformation study: https://arxiv.org/abs/2505.02317 ; BlueTempNet: https://arxiv.org/abs/2407.17451
- Balduf et al., "Bootstrapping Social Networks: Lessons from Bluesky Starter Packs", ICWSM 2025: https://ojs.aaai.org/index.php/ICWSM/article/view/35810
- Smith et al., "A Blue Start", arXiv 2505.11608, Scientific Data (2026): https://arxiv.org/abs/2505.11608 ; data: https://doi.org/10.3886/ICPSR300499 ; code: https://github.com/nwlandry/a-blue-start
- Failla, Freitas, Rossetti, Ferreira, arXiv 2608.17489 (2026): https://arxiv.org/abs/2608.17489
- Adleyba and Varol, arXiv 2609.31297 (2026): https://arxiv.org/abs/2609.31297
- atproto lexicons `app.bsky.graph.starterpack`, `app.bsky.graph.list`, `app.bsky.graph.defs#referencelist`, `app.bsky.graph.referencelistoptout`: https://github.com/bluesky-social/atproto/tree/main/packages/api/lexicons/app/bsky/graph
- Zignani, Gaito, Rossi, "Follow the Mastodon", ICWSM 2018: https://ojs.aaai.org/index.php/ICWSM/article/view/14988 ; La Cava, Greco, Tagarelli, Applied Network Science 2021: https://arxiv.org/abs/2106.15473 ; fediverse.space: https://github.com/fediversespace/fediverse.space

Methods:

- Blondel, Guillaume, Lambiotte, Lefebvre, "Fast unfolding of communities in large networks", J. Stat. Mech. (2008) P10008
- Traag, Waltman, van Eck, "From Louvain to Leiden: guaranteeing well-connected communities", Sci. Rep. 9, 5233 (2019): https://arxiv.org/abs/1810.08473 ; leidenalg 0.12.0: https://github.com/vtraag/leidenalg
- Traag, Krings, Van Dooren, "Significant scales in community structure", Sci. Rep. 3, 2930 (2013)
- Fortunato and Barthelemy, "Resolution limit in community detection", PNAS 104, 36-41 (2007)
- graspologic `hierarchical_leiden`: https://github.com/graspologic-org/graspologic/blob/main/graspologic/partition/leiden.py ; graspologic-native 1.3.1: https://github.com/graspologic-org/graspologic-native ; GraphRAG community detection: https://www.mintlify.com/microsoft/graphrag/concepts/community-detection
- Bonald, Charpentier, Galland, Hollocou, "Hierarchical Graph Clustering using Node Pair Sampling" (Paris), KDD MLG workshop 2018: https://arxiv.org/abs/1806.01664 ; scikit-network 0.33.5: https://scikit-network.readthedocs.io/en/latest/reference/hierarchy.html
- Charpentier and Bonald, "Tree Sampling Divergence", IJCAI 2019: https://www.ijcai.org/proceedings/2019/286
- Dasgupta, "A cost function for similarity-based hierarchical clustering", STOC 2016
- Rosvall and Bergstrom, "Multilevel compression of random walks on networks reveals hierarchical organization in large integrated systems", PLoS ONE 6(4) e18209 (2011): https://arxiv.org/abs/1010.0431 ; infomap 2.16.1: https://github.com/mapequation/infomap
- Peixoto, "Hierarchical block structures and high-resolution model selection in large networks", PRX 4, 011047 (2014): https://arxiv.org/abs/1310.4377 ; graph-tool `minimize_nested_blockmodel_dl`: https://graph-tool.skewed.de/doc/autosummary/graph_tool.inference.minimize_nested_blockmodel_dl.html ; Peixoto, "Merge-split Markov chain Monte Carlo for community detection", PRE 102, 012305 (2020); Peixoto, "Revealing consensus and dissensus between network partitions", PRX 11, 021003 (2021)
- Peixoto, "Descriptive vs. inferential community detection in networks: pitfalls, myths and half-truths", Cambridge Elements (2023): https://arxiv.org/abs/2112.00183
- Delvenne, Yaliraki, Barahona, "Stability of graph communities across time scales", PNAS 107 (2010); Arnaudon et al., "Algorithm 1044: PyGenStability", ACM TOMS 50(2) (2024): https://arxiv.org/abs/2303.05385
- Campello, Moulavi, Sander, "Density-based clustering based on hierarchical density estimates", PAKDD 2013; McInnes, Healy, Astels, "hdbscan", JOSS 2017; EVoC: https://github.com/TutteInstitute/evoc
- Lancichinetti and Fortunato, "Consensus clustering in complex networks", Sci. Rep. 2, 336 (2012); Jeub, Sporns, Fortunato, "Multiresolution consensus clustering in networks", Sci. Rep. 8, 3259 (2018): https://arxiv.org/abs/1710.02249
- Leskovec, Lang, Dasgupta, Mahoney, "Community structure in large networks: natural cluster sizes and the absence of large well-defined clusters", Internet Mathematics 6(1) (2009): https://arxiv.org/abs/0810.1355
- Peel, Larremore, Clauset, "The ground truth about metadata and community detection in networks", Science Advances 3 (2017)
- Perotti, Tessone, Caldarelli, "Hierarchical mutual information for the comparison of hierarchical community structures in complex networks", PRE 92, 062825 (2015): https://arxiv.org/abs/1508.04388 ; Perotti, Almeira, Saracco, arXiv 2003.02911 (2020)
- Chang et al., "Reading Tea Leaves: How Humans Interpret Topic Models", NeurIPS 2009

Visualisation:

- Jacomy, Venturini, Heymann, Bastian, "ForceAtlas2", PLoS ONE 9(6) e98679 (2014)
- Gansner, Hu, Kobourov, "GMap: Visualizing graphs and clusters as maps", IEEE PacificVis 2010: https://arxiv.org/abs/0907.2585 ; Graphviz `gvmap`: https://man.archlinux.org/man/gvmap.1.en ; Kobourov, Pupyrev, Simonetto, "Visualizing graphs as maps with contiguous regions", EuroVis 2014: https://www2.cs.arizona.edu/~paolosimonetto/Papers/EuroVis14_1.pdf
- datamapplot 0.7.3: https://datamapplot.readthedocs.io/en/latest/ ; toponymy 0.5.5: https://github.com/TutteInstitute/toponymy

Package versions and licences: PyPI JSON API and GitHub API, queried 2026-12-09.
