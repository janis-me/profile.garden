# 81: Prior art for naming and classifying groups (contract L)

This document reviews existing work on naming and classifying clusters of documents and communities of users, and recommends what the naming layer (contract L in 50) should adopt. It replaces the ad-hoc plan in 10, section 5.4 (an LLM prompt with siblings and an invented taxonomy) with established methods. Small experiments on the cached test data (70, 71) check the parts that matter. Code: `research/prototypes/labeling-prior-art/` (`01` to `04`). Outputs: `research/data/global-test/labeling-prior-art/`.

## 0. Decision summary

1. **Adopt Toponymy (Tutte Institute, MIT, 0.5.5) as the naming engine.** It is the open-source tool built for exactly our problem: names for a layered cluster hierarchy on a data map, bottom-up, with keyphrases, exemplars, child-topic names as context, and a built-in LLM pass that renames groups whose names came out too similar. It accepts our own Leiden groups through its documented `Clusterer` extension point. A dry run on the test data with a stub LLM worked end to end (section 6.1).
2. **Feed it what the user-community literature and industry use: anchor accounts and self-descriptions.** Audiense names follow-graph clusters from "bio keywords" plus "affinities" (the accounts most followed by members), and Bruns et al. named Twitter follow-network clusters from the profiles of their high-degree accounts. Our "top accounts by global in-degree" is the known failure. Replace it with **c-TF-IDF over followed accounts** (BERTopic's formula with followed DIDs as the vocabulary), plus each anchor's **reach** (the share of members who follow it). On the test data the mean reach of the top 3 anchors rose from 0.10 to 0.40 for neighbourhoods, and from 0.13 to 0.34 for regions (section 6.2).
3. **Classify with facets, measured where possible and not invented.** Language mix comes from a language-ID model (fastText `lid.176`), adult content from the atproto self-labels and moderation labels, and the topic from Bluesky's own 24 onboarding interests (MIT, `social-app`). A generated taxonomy (TnT-LLM, Clio) is not needed for 900 groups that a human reviews anyway. The IAB Content Taxonomy 3.1 is the established fallback if a finer topic list is wanted later.
4. **Use atproto crowd labels as a second opinion.** Twitter Lists were shown to describe accounts better than bios or tweets (Sharma et al. 2012). The Bluesky equivalents are starter pack names and descriptions and curation-list names. They are public records and can be collected at scale (section 5). They cost one extra crawl, and v1 can ship without them.
5. **Cost is not a constraint.** The dry run produced 774 prompts averaging 2.6k characters. With the extra inputs, a full rename is about 2M input tokens: about $0.20 on Claude Haiku 5.5, about $4 on Sonnet 5.5, and about $8 on Opus 5.5, before the 50% batch discount (section 7.4).

## 1. What went wrong, in terms of known failure modes

| Symptom in `review.md` | Known cause | Where it is documented |
|---|---|---|
| "ele, ela, sou, mais" (Portuguese pronouns and function words), "und, für, der", "et les, sur les" | Stop words exist only for English (Toponymy default; BERTopic uses none unless given) or for a hand-picked list of 5 languages (our 08). c-TF-IDF ranks frequent function words of a minority language highly, because they are rare in the other groups. | BERTopic's own c-TF-IDF page offers `reduce_frequent_words` and `bm25_weighting` for exactly this. Toponymy's `KeyphraseBuilder` defaults to `ENGLISH_STOP_WORDS`. |
| Thai keywords such as "สท เฟ องเง" (broken words) | A `\w` regex splits Thai at combining vowel marks (Unicode category Mn) and cannot find word boundaries in Thai, Japanese or Chinese, which have no spaces. | Apple Embedding Atlas uses `Intl.Segmenter` (ICU word segmentation) for exactly this. |
| Names from famous members who are a minority (L0-0 "altgov" accounts followed by 4% to 9% of the region) | Ranking members by global in-degree measures fame, not representativeness. | Audiense calls the right signal "affinity": the accounts most followed by the members. SimClusters' "KnownFor" is likewise defined by who follows a producer, not by its size. |
| Near-duplicate names (theo.io: "Progressive American Democrats" vs "American Progressive Democrats") | Each cluster is named independently. | Toponymy (disambiguation pass), Clio (contrastive examples from neighbouring clusters), TopicGPT (refinement step that merges near-duplicates). |
| Coherent clusters left without a name, NSFW clusters unnamed (theo.io) | Naming from 30 random bios only, no other signal. | Section 3.6. |

One finding corrects 71: the test account's neighbourhood (L2-475, 833 accounts) is not mislabelled by the naming step. Its most distinctive followed accounts are `mediapart.fr` (followed by 34% of members), `legorafi`, `guillaumemeurice` and `afp.com`. The neighbourhood really is mostly French. The test account sits in it because of grouping, not because of naming, so the "dev neighbourhood looks French" issue belongs to the grouping layer (4), not to contract L.

## 2. Cluster and topic labeling libraries

### 2.1 Overview

| Tool | Input | How names are made | Hierarchy | Sibling distinctness | Status |
|---|---|---|---|---|---|
| **Toponymy** | texts, text-embedding vectors, a 2D or low-dim "clusterable" representation, an embedding model, an LLM; or prefit cluster layers | LLM prompt per cluster: contrastive keyphrases, central exemplar texts, and (for higher layers) names of the child topics. Output JSON `{"topic_name", "topic_specificity"}` | Layers, finest first. Coarser layers are named after the finer ones, using their names as "major/minor subtopics" | After naming a layer, names are embedded and clustered (complete linkage on cosine distance). Each group of similar names goes back to the LLM with all their keyphrases and exemplars, asking for distinct names. A second pass runs if a name is still used more than twice | MIT, 0.5.5 (2026-11-30), pushed 2026-12-04, "beta" per README |
| **DataMapPlot** | 2D coordinates plus one label vector per layer | Does not make names. Renders Toponymy's layered names on a zoomable map | Layers shown by zoom | n/a | MIT, 0.7.3 (2026-05-31), 1,041 stars |
| **BERTopic** | documents, optional precomputed embeddings, optional precomputed labels ("Manual BERTopic": `BaseCluster`, `BaseDimensionalityReduction`, `fit_transform(docs, y=labels)`) | c-TF-IDF keywords, optionally re-ranked or replaced by representation models: `KeyBERTInspired` (keywords nearest to the mean embedding of representative documents), `MaximalMarginalRelevance` (diversity), `PartOfSpeech` (spaCy patterns), `ZeroShotClassification` (pick from user labels), LLM models (OpenAI, Cohere, LangChain, LiteLLM, llama.cpp, transformers, Ollama) with `[KEYWORDS]` and `[DOCUMENTS]` prompt tags; models can be chained | `hierarchical_topics`: agglomerative linkage (default Ward) on c-TF-IDF vectors; merged topics get summed bag-of-words. Parent nodes get keyword labels, not LLM names | None built in for names | MIT, 0.17.4 (2025-12-03), repo pushed 2026-12-06, 8k stars |
| **Top2Vec** | documents | Topic vector = centroid of a dense cluster; topic words = nearest word vectors | Topic reduction (hierarchical merge) | None | BSD-3, 1.0.36 (2024-11), last push 2024-11: effectively unmaintained |
| **Nomic Atlas** | hosted datasets | Hierarchical clustering, then LLM labels (docs mention a custom-trained model and "computational linguistics"); 2 to 3 depth levels; labels editable in the map editor | Yes | Not documented | Closed, hosted |
| **Apple Embedding Atlas** | table with x, y, text | KDE density clustering on the 2D map (Ren, Hohman, Moritz 2025), then c-TF-IDF over `Intl.Segmenter` words with Porter stemming, English stop words, top 4 words (`text_summarizer.ts`) | No | No | MIT, 0.27.0 (2026-12-04), 5k stars |
| **LLooM** (Lam et al., CHI 2024) | texts | Distill (gpt-3.5 summaries as bullets), cluster bullets (ada-002 + HDBSCAN), synthesize (GPT-4 proposes concept name + one-sentence inclusion criterion), score every text against every concept, loop on unmatched texts | Concepts of "increasing generality" | Concepts must have explicit criteria; generic concepts (matching 50% or more) are pushed back into the loop | BSD-3, `text_lloom` 0.8.2.1 (2025-06), last push 2025-06 |
| **TopicGPT** (Pham et al., NAACL 2024) | texts | LLM generates topics from samples, a refinement step merges near-duplicates and removes rare topics, then assigns topics to documents | Optional second level | Refinement step | MIT, repo pushed 2026-06 |
| **TnT-LLM** (Wan et al., Microsoft, arXiv 2403.12173, 2024) | texts | Phase 1: summarize each text, then generate a taxonomy from a minibatch of 200 summaries and iteratively update and review it (labels as a table of name, description, index; target label count set in the prompt). Phase 2: LLM labels a sample, a cheap classifier (logistic regression on embeddings) labels the rest | Re-run phase 1 inside each label for finer levels | The review prompt checks the whole table | No official code found |
| **Clio** (Tamkin et al., Anthropic, arXiv 2412.13678, 2024) | conversations | Facet extraction and summary per item, embedding (all-mpnet-base-v2), k-means into base clusters; name = Claude 3.5 Sonnet given 50 random summaries from the cluster **and 50 summaries from the nearest other clusters as contrast**; two-sentence description plus a name of at most 10 words | Built level by level: embed names, group into neighbourhoods of about 40, propose parents per neighbourhood, deduplicate across neighbourhoods, assign each child to a parent (with shuffled parent order), rename parents from their children; level sizes follow a geometric progression | Contrastive naming at the base level, explicit deduplication at upper levels | Paper only; community reimplementation `Phylliida/OpenClio` (MIT, vLLM local models, last push 2025-08) |
| **GoalEx** (Wang, Shang, Zhong, EMNLP 2023) | texts plus a goal in natural language | Propose (LLM writes candidate explanations from a corpus subset and the goal), assign (classify texts against explanations), select (integer linear program chooses a set of non-overlapping clusters) | No | ILP penalizes overlap | Code `ZihanWangKi/GoalEx`, no license file, last push 2023-05 |

### 2.2 Notes per tool

**Toponymy and DataMapPlot.** Toponymy is closest to our problem, as 10 already noted. Reading the source (`toponymy.py`, `cluster_layer.py`, `prompt_construction.py`, `templates.py`, `keyphrases.py`) shows:

- `Toponymy.fit(objects, embedding_vectors, clusterable_vectors)` skips its own clustering when the clusterer already has `cluster_layers_` and `cluster_tree_`. The docs ("Your Own Clusterer", `doc/clusterers.ipynb`) describe writing a `Clusterer` subclass. `build_cluster_tree(labels)` and `centroids_from_labels(labels, vectors)` are exported. The earlier concern in 10 that Toponymy only works with clusters found on the 2D map does not hold.
- `embedding_vectors` are used only for exemplar selection (members nearest the group centroid, diversified). They can be our follow-graph vectors (contract B), so the exemplars are the most typical members in follow space and not the most famous ones. Keyphrases and topic names are embedded separately with `text_embedding_model`.
- Keyphrases: `KeyphraseBuilder` (1- to 4-grams, `min_occurrences=2`, `stop_words=ENGLISH_STOP_WORDS` by default, an optional `tokenizer`), then `information_weighted` scoring (`InformationWeightTransformer` from the `vectorizers` package, a contrastive weighting against other clusters) and diversification by keyphrase embeddings.
- Detail level: `lowest_detail_level` and `highest_detail_level` choose the requested name length per layer, from "domain expert level (8 to 15 word)" to "simple (1 or 2 word)". The defaults (0.0 and 1.0) give long names for the finest layer. For map labels we want 0.5 to 1.0 ("3 to 6 word" down to "1 or 2 word").
- LLM wrappers go through LiteLLM (`AnthropicNamer`, `AsyncAnthropicNamer`, `CohereNamer`, a generic `LiteLLMNamer` that also takes a local `api_base`).
- Prompt templates are Jinja templates passed as `prompt_template`, so extra inputs (anchors, language mix, starter pack names, a style rule) are a template change, not a fork.

DataMapPlot does no naming. It is the viewer we could use during development for layered names over our arrangement (D), instead of the custom viewer.

**BERTopic.** BERTopic is the reference implementation of c-TF-IDF (Grootendorst, arXiv 2203.05794, 2022), and 08 already copies its formula. Its value for us is the representation-model chain and the "Manual BERTopic" mode, which accepts precomputed labels. It has no name disambiguation, and its hierarchy is built from topic similarity instead of accepting a given tree. For a fixed 3-level tree with sibling-aware names, Toponymy does more of the work. BERTopic's c-TF-IDF options (`reduce_frequent_words=True`, `bm25_weighting=True`) are worth copying into any keyword step that stays.

**Clio.** Clio contributes two well-documented ideas, even though it targets conversations: (1) name a cluster by contrast with its nearest neighbours, and (2) build upper levels by proposing, deduplicating and assigning parents. We already have the hierarchy from Leiden, so only (1) applies. Toponymy covers (1) partially: its disambiguation compares groups whose first names collided, not all siblings. Showing sibling anchors in the prompt is the cheap Clio-style contrast (section 7.2).

**TnT-LLM, TopicGPT, LLooM, GoalEx.** These are taxonomy generators: they invent labels from text and then classify items into them. That fits "we have a million texts and no categories". We have the opposite situation: the categories (groups) are fixed by the graph and only need names, plus a small classification by facets. TnT-LLM's own numbers show the limits of LLM taxonomies: GPT-4 versus human agreement on label accuracy was Cohen's kappa 0.56 to 0.58, about the same as human-human agreement (Fleiss' kappa 0.48), and GPT-3.5 broke the label-count limit in 6 of 10 intent runs. Their phase 2 trick (LLM labels a sample, a logistic regression on embeddings labels the rest) matters only if we classify millions of accounts, which v1 does not.

## 3. Naming communities of users

### 3.1 Twitter/X

- **SimClusters** (Satuluri et al., KDD 2020): about 145k communities over the top 20M producers. Each producer is "KnownFor" at most one community. The paper and the open-sourced code (`twitter/the-algorithm`) do not name communities. They are used as embedding dimensions, not shown to users.
- **Topics**: X's user-visible Topics come from a curated taxonomy. The current docs say "Domain 131 (Unified Twitter Taxonomy) powers X's Topics feature", among "80+ domains". The older developer FAQ says the entities are curated lists of keywords, hashtags and @handles maintained by domain experts, and posts are tagged when they contain those terms. The tweet-level classifier (CTM, Twitter Cortex, arXiv 2205.01603, 2022) targets about 300 topics using content and author features. The taxonomy itself is not public.
- Lesson: Twitter's own user-facing topic names are human-curated, and handles are part of the definition of a topic. Nothing at Twitter names communities fully automatically for display.

### 3.2 Graphika

Graphika builds maps by "attentive clustering", hierarchical agglomerative clustering on shared following patterns. In their words: "We label each cluster using machine learning and human expert verification and organize clusters into expert identified and labeled groups" (McQuillan et al., 2020). Topic modelling (LDA on tweets, cld3 for language) is used to describe the content of clusters, and the appendix shows "expert assigned labels" next to the LDA words. Lesson: a professional map maker in this space uses machine suggestions plus a human pass, with groups of clusters labelled by experts.

### 3.3 Audiense and Brandwatch

- **Audiense Insights** (successor of Affinio) offers "interconnectivity" segmentation (clusters by "who knows who", up to 20 clusters per audience) and "affinity" segmentation. Its help centre describes the characterization of a cluster as "Self-Description: key bio keywords that members of the cluster use to describe themselves" and "Affinity: the most-followed brands and individuals by members of the cluster". Segment names are generated automatically from bio keywords and affinities. Older reports used two bio keywords as the name. Newer reports use an AI-generated name of 2 to 3 words, and manually edited names are never overwritten. (Help-centre pages as indexed by the search engine on 2026-12-09; the pages returned 404 when fetched directly.)
- **Brandwatch Audiences** (from PeerIndex) assigns interests and professions to accounts "by analysing their own Twitter bio". Method details are not public.
- Lesson: the commercial standard for naming follow-graph clusters is exactly "bio keywords plus most-followed accounts", which is what our 08 tried. The difference is that their "most-followed" means most followed **by the members**, not the members with the most followers.

### 3.4 Academic work

- **Bruns, Moon, Muench, Sadkowsky (2017)**, "The Australian Twittersphere in 2016", Social Media + Society: Louvain on the follower network of 255k accounts (resolutions 0.5 and 0.25). Clusters were labelled by hand "based on the overarching themes" of account profiles, interpreted through high-degree nodes. Examples are teen culture (61k), aspirational (26k), sport (25k), and netizens and technologists (17k).
- **Sharma, Ghosh, Benevenuto, Ganguly, Gummadi (2012)**, "Inferring Who-is-Who in the Twitter Social Network", WOSN 2012 (extended in ACM CCR): bios are often empty, uninformative or ironic ("Jimmy Fallon has mockingly described himself as an astrophysicist"), and tweets are mostly daily chatter. List names and descriptions written by others give better attributes. Method: case folding, stemming, stop words plus domain stop words ("twitter", "list"), only nouns and adjectives, edit-distance merging of near-identical words across languages. There was enough list data for over 1M users, including about 80% of the top 1M most-followed accounts.
- **Greene, O'Callaghan, Cunningham (2012)**, "Identifying Topical Twitter Communities via User List Aggregation" (arXiv 1207.0017): communities found and described through aggregated user lists.
- **Drukerman and Minkov (2024)**, "The X Types" (arXiv 2409.14584): a fixed 136-type schema derived from DBpedia, aligned to about 34k accounts through Wikidata's social-media properties, then a classifier on bios, tweets and network embeddings (SocialVec). Weighted F1 0.69 for fine types (0.64 with content only), 0.84 for coarse types, but only 0.30 accuracy on non-aligned accounts. This shows an established external taxonomy (DBpedia types) and Wikidata as the bridge for famous accounts. It also shows that classifying ordinary accounts into fine types is unreliable.

### 3.5 Bluesky maps

- **theo.io**: names from Claude Haiku over 30 random bios per HDBSCAN cluster on the 2D map. 1,939 labels cover 935k of 3.1M points. It produced near-duplicate names and left clusters unnamed (see 10, section 1.1).
- **Joel Gustafson (2024)**: k-means colours, no names.
- No published Bluesky map uses anchors, lists or starter packs for names.

### 3.6 Which features name a user community best

| Feature | Evidence | Verdict for us |
|---|---|---|
| Followed "anchor" accounts, ranked by distinctiveness and reach | Audiense "affinities"; Bruns et al. high-degree nodes; Twitter Topics use handles in the definition; our test (section 6.2) | **Primary.** Free (we have the graph), language independent, and recognizable to people. Needs handles and display names for about 5k anchor accounts. |
| Bios (self-description) | Audiense "self-description"; Brandwatch; theo.io; Sharma et al. warn that they are sparse and unvetted | **Secondary.** Good for identity, profession and language. Needs multilingual tokenization and stop words, and is noisy for adult and roleplay groups. |
| Lists and starter packs (descriptions written by others) | Sharma et al. 2012, Greene et al. 2012 | **Best independent check**, but needs a crawl (section 5). |
| Hashtags | Used for topic seeds and polarization studies; bios carry identity hashtags | Already inside bio text. No separate crawl. |
| Posts | Graphika uses LDA on tweets; Sharma et al. found tweets noisy | Not worth a post crawl for naming (10, section 5.4 agrees). |
| URLs in bios (link hosts) | Our keyphrases show `pixiv`, `furaffinity`, `justfor.fans`, `objkt.com`, `steampowered.com` | Useful as a signal. Normalize to host names instead of dropping them as noise. |

## 4. Taxonomies and language identification

### 4.1 Established taxonomies versus generated ones

| Taxonomy | Size | License and access | Fit |
|---|---|---|---|
| **Bluesky onboarding interests** (`social-app/src/lib/interests.ts`) | 24: animals, art, books, comedy, comics, culture, dev, education, finance, food, gaming, journalism, movies, music, nature, news, pets, photography, politics, science, sports, tech, tv, writers | MIT, in the official client. `app.bsky.unspecced.getSuggestedUsers` takes a `category` parameter (it returned 422 unauthenticated on the public AppView in a test) | **Best fit for a v1 topic facet**: native to the platform, small, and already what users choose from. Missing: nationality or language, fandom, identity, adult. |
| **IAB Content Taxonomy 3.1** (`InteractiveAdvertisingBureau/Taxonomies`) | 704 categories, 37 at tier 1 (counted in the TSV: Attractions, Automotive, Books and Literature, ... Video Gaming, War and Conflicts) | GitHub, actively maintained (pushed 2026-12-03); the repo states CC BY 3.0 | The established content taxonomy for ads. Good for "what about", but weak on communities: no countries or languages, no fandoms, and adult content only as "Sensitive Topics". Use it if a finer topic facet is wanted later. |
| **X Unified Twitter Taxonomy** (domain 131) | not published | proprietary | Not available. |
| **Google Cloud NL content categories** (`classifyText`, V2 model) | about 1,000 paths (count not verified) | paid API | Ads-oriented like IAB. No advantage. |
| **Wikidata / DBpedia types** | open | CC0 / CC BY-SA | Useful for famous anchors: Wikidata has a Bluesky handle property (not checked here). The X Types paper shows this alignment for Twitter. Over-engineering for v1. |

Generated taxonomies (TnT-LLM, Clio, TopicGPT, LLooM) are the right tool when categories are unknown and items are too many to read. For 900 named groups reviewed by one owner, a fixed facet set (language, adult, interest) plus a free-text name answers the classification need without inventing a taxonomy. This is close to Clio's "facets" idea, using existing lists instead of generated ones.

### 4.2 Language identification on short bios (measured)

`03_langid.py` ran three detectors on the 21,770 non-empty sampled bios (median 86 characters after removing URLs, mentions and hashtags). With no human gold labels, it uses a truncation test: bios of at least 120 characters on which all three detectors agree (6,614 bios: 5,367 English, 292 Thai, 156 Spanish, 155 German, 155 Japanese, ...) are cut to their first K characters and classified again.

| K (characters) | fastText lid.176 | GlotLID v4 small | Lingua 2.2 (all languages, high accuracy) |
|---|---|---|---|
| 10 | 74% | 46% | 46% |
| 20 | 87% | 62% | 69% |
| 40 | 95% | 79% | 87% |
| 80 | 98% | 93% | 96% |

- Speed on 21,770 bios: lid.176 0.2 s, GlotLID 0.3 s, Lingua 1.3 s (parallel). All three agree on 78.5% of full bios.
- Thai, Hangul and CJK subsets are small (301, 38 and 210). At K=40, lid.176 scores 81% / 89% / 90% on them. The Thai numbers are lower because many Thai bios start with Latin names or emoji, so the first K characters are not Thai. That is a weakness of the test, not of the models.
- Caveats: the pseudo-gold set is biased toward easy, long, mostly English bios, and GlotLID's finer labels (for example dialects) may be scored as errors by our ISO 639-3 mapping. GlotLID's own FAQ advises against very short inputs.
- Libraries: `fasttext` model `lid.176.bin` (176 languages, model CC BY-SA 3.0; `fast-langdetect` 1.2.0, MIT, wraps it); GlotLID (`cis-lmu/glotlid`, Apache-2.0, v4, 2,060 labels, EMNLP 2023); Lingua (`lingua-language-detector` 2.2.0, Apache-2.0, 75 languages); CLD3 (`gcld3` 3.0.13, last release 2020) was not tested because it is unmaintained.
- **Recommendation**: lid.176 per bio, aggregated to a language share per group (for example "pt 71%, en 18%"). Use it as a facet and as a prompt input, and to pick per-language stop words for keyphrases. Per-account accuracy is irrelevant at group level because errors average out over thousands of members.

### 4.3 Tokenization for keyphrases (CJK, Thai)

- ICU word segmentation handles Thai, Chinese and Japanese with dictionaries. In Node, `Intl.Segmenter(undefined, {granularity: "word"})` segmented "รับงานวาดภาพประกอบ ค่ะ" into รับ | งาน | วาด | ภาพ | ประกอบ | ค่ะ and "成人済み。絵を描いています" into 成人 | 済み | 絵 | を | 描 | い | てい | ます (tested on this machine). Apple Embedding Atlas uses the same API for its labels.
- The simplest integration is to pre-segment bios in the TypeScript gather step (insert spaces between word-like segments) and store that text for naming. Then any keyphrase tool works unchanged. In Python, `pythainlp` (5.4.1) covers Thai. PyICU needs the system ICU library, which is not trivial on Nix.
- Stop words: use per-language lists (for example the stopwords-iso collection; license and version not checked here) for every language over a few percent of bios, plus domain stop words: pronoun sets, "dni", "mdni", "minors", "18+", "commissions", "open", link-host fragments. Sharma et al. used the same "domain stop words" idea for lists.

## 5. atproto-native labelled data

| Data | Record or endpoint | Fields useful for naming | Access at scale |
|---|---|---|---|
| Starter packs | `app.bsky.graph.starterpack` | `name` (required), `description`, `list` (a reference list of members), `feeds` | `com.atproto.sync.listReposByCollection?collection=app.bsky.graph.starterpack` on the relay (tested, works without auth) gives the repos that have them, then `com.atproto.repo.listRecords` per repo for packs and `app.bsky.graph.listitem` records. The AppView offers `app.bsky.graph.getStarterPacks`, `getActorStarterPacks`, `searchStarterPacks` (tested publicly) and `getList` for members. |
| Curation lists | `app.bsky.graph.list` with `purpose` `curatelist` (also `modlist`, `referencelist` for starter packs) | `name`, `description` | Same route as above. `app.bsky.graph.getLists` works publicly (tested). Use curation lists only. Moderation lists name what people block, which is a label too but a hostile one. |
| Custom feeds | `app.bsky.feed.generator` | `displayName`, `description` | `listReposByCollection` plus `listRecords`, or `app.bsky.unspecced.getPopularFeedGenerators`. Feeds are not linked to members, only to likers, so they are weak for naming groups. |
| Self-labels | `com.atproto.label.defs#selfLabels`; known values `!hide`, `!warn`, `!no-unauthenticated`, `porn`, `sexual`, `nudity`, `graphic-media`, `bot` | adult and bot flags per account | Already in `getProfiles` (`labels`), plus labels from Bluesky's moderation service. Aggregate to a share per group. |
| Interests | `app.bsky.actor.defs#interestsPref` | the 24 interests | Private preference, not public. Only the list of categories is usable. |

Existing datasets: "A Blue Start" (Smith et al., arXiv 2505.11608, 2025; ICPSR SOMAR, CC BY with a no-reidentification clause) has 365,842 starter packs with members and a 2.4B-edge follow graph, but **starter pack names and descriptions were removed** during anonymization, so it cannot name anything. Balduf et al. (ICWSM 2025, "Bootstrapping Social Networks: Lessons from Bluesky Starter Packs") counted 335k packs with 1.73M members and released crawl code. Neither is worth adopting. Our own crawl of pack and list names is small by comparison: one record per pack or list, plus list items.

How to use them (the Sharma and Greene method applied to Bluesky): for each group, collect the starter packs and curation lists whose members fall mostly inside the group, and run the same c-TF-IDF over their names and descriptions, weighted by how many group members each pack contains. These names are written by people to describe other people, which is exactly a community label. Use them (a) as a prompt input, and (b) as an automatic check: a group whose generated name shares no meaning with its top pack names goes to the top of the review queue.

## 6. Experiments on the test data

### 6.1 Toponymy with our groups (dry run, no LLM)

`02_toponymy_dryrun.py` runs Toponymy 0.5.5 (Python 3.12) on the 21,770 sampled accounts that have a bio, with a 30-line `PrecomputedClusterer` that passes our three nested label layers (hood, city, region), follow-graph vectors from `similarity.f32` as `embedding_vectors`, and `paraphrase-multilingual-MiniLM-L12-v2` for keyphrases and names. A recording stub LLM returns the first keyphrases as the "name" and logs every prompt.

- It ran end to end: bio embedding took 164 s on CPU (PyTorch does not find the GPU driver on this NixOS machine), and naming took 56 s. There were 761 naming prompts and 13 disambiguation prompts. 588 of 591 neighbourhoods, 242 of 245 cities and 81 of 84 regions had at least one sampled member with a bio. A real run needs a bio for at least one member of every group.
- Prompt size: 2,584 characters on average (max 4,885), 4,472 for disambiguation prompts. Total 2.0M characters.
- Keyphrases are better than 08's single words in English, because they are n-grams with contrastive weighting: "university of cambridge, assistant professor, postdoc" (L0-9), "hazbin hotel helluva boss, hellaverse fan" (L0-27), "aotearoa nz, toitu te tiriti" (L0-26), "abdl furry, draw diapers" (L0-24). They are still bad wherever 08 was bad: "und, für, der, ist" (L0-10), "não, um, livros" (L0-11), "et les, sur les" (L0-22), broken Thai (L0-0, L0-13), and URL fragments ("https lit link"). This confirms that the keyphrase step needs per-language stop words and ICU segmentation regardless of the library.
- The exemplars in the prompts are informative. For L0-11 the eight sampled bios are clearly Brazilian (illustrators, cosplayers, a Portuguese teacher, a doctor). An LLM would name this group correctly from the exemplars alone, which is the theo.io method. With anchors and the language share added, it no longer depends on the sample.

### 6.2 Anchors by c-TF-IDF over followed accounts

`04_anchors.py` streams all 2.73B follow edges (68 s), counts follows from each neighbourhood's members to the 200k most-followed accounts, sums neighbourhoods up to cities and regions, and ranks candidates by BERTopic's c-TF-IDF with followed accounts as terms. Reach = the share of the group's members who follow the anchor.

| Level | Groups | Mean reach of top-3 anchors, new | Same for old "top members by global in-degree" | Groups where new > old |
|---|---|---|---|---|
| Regions | 84 | 0.34 | 0.13 | 78 |
| Cities | 245 | 0.37 | 0.13 | 234 |
| Neighbourhoods | 591 | 0.40 | 0.10 | 574 |

Examples (anchor, reach):

- L0-0 (291k, keywords were "democracy, lover, retired"): old `altcdc.altgov.info` 0.09, `altspaceforce` 0.05; new `aoc` 0.64, `atrupar.com` 0.52, `marcelias` 0.45, `meidastouch.com` 0.45. That is US liberal politics, plainly.
- L0-11 (63k, "ele, ela, sou, mais"): old `chicobarney` 0.19, `viralpornbr` 0.02; new `erikahilton` 0.39, `lulaoficialbluesky` 0.35, `laertecoutinho` 0.34. That is the Brazilian left.
- L0-12 (30k, "och, ukraine, nafo"): new `darthputinkgb` 0.35, `noelreports.com` 0.32, `wartranslated` 0.30. That is the pro-Ukraine / NAFO cluster.
- L0-23 (14k, "tools, tech, building, obto"): old economists at 0.14 to 0.25; new `techcrunch.com` 0.64, `snell.zone` 0.45, `chrismessina.me` 0.45. That is tech media and Apple bloggers.
- L0-16 (12k): every top anchor has a reach of 0.94 to 0.98. Nearly every member follows the same handful of unknown accounts, which looks like a follow ring or a bot farm. The reach statistic flags it for free (a moderation signal, speculation until checked).
- Weakness: `bsky.app` appears among the top anchors of 162 of 920 groups, because new accounts follow it by default. It needs a short anchor stop list (`bsky.app`, `jp.bsky.app` and similar default follows), the anchor equivalent of stop words.

## 7. Recommendation for the naming layer (contract L)

### 7.1 Pipeline

Inputs per group (all computed without an LLM, all cheap):

1. **Anchors**: top 10 followed accounts by c-TF-IDF over follows, with reach, handle and display name (from `04_anchors.py`, about 5k profile lookups), minus an anchor stop list.
2. **Self-description keyphrases**: Toponymy's `KeyphraseBuilder` with information-weighted scoring, over bios pre-segmented with ICU and filtered with per-language plus domain stop words. Link hosts are kept as tokens.
3. **Exemplars**: Toponymy's central exemplars, chosen in follow space (contract B vectors), 8 per group. Use 50 to 100 sampled members per neighbourhood instead of 33, so every group has enough bios.
4. **Facets (measured)**: language share (lid.176), adult share (self-labels plus moderation labels from `getProfiles`), size, cohesion (from C).
5. **Crowd labels (v1.1)**: top starter pack and curation-list names by c-TF-IDF.

Naming: **Toponymy** with `PrecomputedClusterer`, `lowest_detail_level=0.5`, `highest_detail_level=1.0`, an `AsyncAnthropicNamer`, and a custom Jinja template that adds inputs 1, 4 and 5, the parent's anchors, and a style rule ("a place name for a world map, at most 4 words, use the language or country when the group is national"). Toponymy then supplies the bottom-up order, child names as context, and the disambiguation pass. It should be called with the whole hierarchy once, and then only for groups whose anchors changed (see 7.3).

Classification: in the same call, ask for one of the 24 Bluesky interests (or "other") as `topic`. Language and adult flags are not asked of the LLM, because they are measured. The output for contract L adds `facets` next to `name`, `keywords` (the keyphrases) and `top_dids` (the anchors, which also serve as the stable override key already planned in 50).

Speculation: Toponymy's prompt parsing expects `{"topic_name": ...}`. Returning extra fields (topic, description) needs a custom `extract_topic_name` in the template dict, which the template structure supports (`templates.py`), but this was not tested.

### 7.2 Sibling distinctness

Use what exists, in this order: Toponymy's disambiguation pass (tested to trigger: 13 calls in the dry run), anchors of sibling groups listed in the prompt (Clio's contrastive idea, a template change), and the review step. Do not write a separate sibling-renaming loop.

### 7.3 Stability across versions

Keep the policy from 10, section 5.3: a matched group keeps its name and override unless its anchors changed a lot (for example, Jaccard similarity of the top 10 anchors below 0.5). Anchors are a better change detector than keywords, because they do not depend on the bio sample.

### 7.4 Cost

From the dry run: 774 calls at about 2.6k characters each. With anchors, facets and pack names added, assume about 6k characters, roughly 2k tokens, per call (multilingual text tokenizes worse than English), and about 100 output tokens. Then a full rename is about 2M input and 0.1M output tokens. Prices from the Anthropic price table (cached 2026-11-03), per million tokens input / output:

| Model | Price | Full rename (about 920 groups) |
|---|---|---|
| Claude Haiku 5.5 | $0.10 / $0.50 | about $0.25 |
| Claude Sonnet 5.5 | $2 / $10 | about $5 |
| Claude Opus 5.5 | $4 / $20 | about $10 |

The Batches API halves this, but Toponymy's async wrapper sends normal requests, and the amounts do not justify extra code. Thinking tokens are billed as output on current models, so set a low effort. Suggestion: run Sonnet 5.5 for the first full naming, then Haiku 5.5 for incremental renames, and compare both on the review sample. A local model through LiteLLM's `api_base` (as OpenClio does with vLLM) is possible on the 5070 Ti, but PyTorch did not see the GPU on this machine, and quality is unknown (untested).

### 7.5 What not to do

- Do not invent a taxonomy (Bluesky interests and IAB exist).
- Do not name from random bios only (theo.io's weakness).
- Do not rank "top accounts" by global in-degree.
- Do not write a custom LLM naming loop with siblings. Toponymy already has the loop.

### 7.6 Review workflow for the owner

1. Naming writes `review.md` (already in 50) as one card per group, in hierarchy order: proposed name, topic facet, language share, adult share, size, cohesion, top 10 anchors with reach, top keyphrases, top 3 pack names, 4 exemplars, and the sibling names.
2. Automatic flags sort the cards: low anchor reach (top-3 mean below 0.1: the group has no shared reference point), mixed languages (largest language below 50%), name not supported by pack names, a reach near 1.0 (possible follow ring), adult share above a threshold, and names that Toponymy had to disambiguate.
3. The owner reviews the 84 regions and the 245 cities fully (about 330 cards), and only flagged neighbourhoods. Corrections go to `overrides.yaml`, keyed by the top anchors, and naming applies them last (as in 50).
4. Later versions re-run Toponymy only for groups whose anchors changed (7.3) and show a diff of old and new names.

This mirrors what Graphika ("machine learning and human expert verification") and Audiense ("manually edited names are never overwritten") do in production.

## 8. Open questions

1. Adult regions: name them neutrally, hide labels, or exclude accounts? This is an owner decision (also raised in 70). The adult share facet makes any of these policies a one-line filter.
2. Should the topic facet use the 24 Bluesky interests or the 37 IAB tier-1 categories? The interests are native and small. IAB covers more ("Religion", "Careers", "Law").
3. Is a starter pack and list crawl worth it for v1? It is the best independent check on names, but names can ship without it.
4. Should the language facet also drive biomes or label scripts (for example, Japanese labels in Japanese regions)? This is speculation, not researched here.
5. The grouping layer attached the test account to a French neighbourhood. Contract L should report this accurately, and the fix belongs in grouping (4).

## Files from this review

- `research/prototypes/labeling-prior-art/01_prep.py`: joins cached profiles with membership. Output `sample.parquet` (29,800 accounts, 22,047 with a bio).
- `02_toponymy_dryrun.py`: Toponymy with precomputed layers and a recording stub LLM. Outputs `prompts.jsonl`, `toponymy_names.json`.
- `03_langid.py`: language-ID truncation test. Output `langid.log` plus cached models.
- `04_anchors.py`: c-TF-IDF over follows with reach. Outputs `anchors.json`, `anchor_profiles.jsonl`.
- Not done: a real LLM naming run (no API key), ICU pre-segmentation inside Toponymy, a starter pack crawl, and a GPU run.

## Sources

Libraries and tools

- Toponymy: https://github.com/TutteInstitute/toponymy (MIT, PyPI 0.5.5, 2026-11-30), docs https://toponymy.readthedocs.io/ ; source files read: `toponymy.py`, `clustering.py`, `cluster_layer.py`, `prompt_construction.py`, `templates.py`, `keyphrases.py`, `llm_wrappers.py`, `doc/clusterers.ipynb`
- DataMapPlot: https://github.com/TutteInstitute/datamapplot (MIT, PyPI 0.7.3)
- EVoC: https://github.com/TutteInstitute/evoc (BSD-2-Clause)
- BERTopic: https://github.com/MaartenGr/BERTopic (MIT, PyPI 0.17.4); docs: representation models https://maartengr.github.io/BERTopic/getting_started/representation/representation.html , LLM representations https://maartengr.github.io/BERTopic/getting_started/representation/llm.html , manual topic modeling https://maartengr.github.io/BERTopic/getting_started/manual/manual.html , hierarchical topics https://maartengr.github.io/BERTopic/getting_started/hierarchicaltopics/hierarchicaltopics.html , c-TF-IDF https://maartengr.github.io/BERTopic/getting_started/ctfidf/ctfidf.html
- Grootendorst, "BERTopic: Neural topic modeling with a class-based TF-IDF procedure", arXiv 2203.05794, 2022
- KeyBERT: https://github.com/MaartenGr/KeyBERT (MIT)
- Top2Vec: https://github.com/ddangelov/Top2Vec (BSD-3, PyPI 1.0.36, 2024-11)
- Nomic Atlas topics: https://docs.nomic.ai/atlas/data-maps/topic-modeling , https://docs.nomic.ai/atlas/capabilities/topics
- Apple Embedding Atlas: https://github.com/apple/embedding-atlas (MIT, PyPI 0.27.0), `packages/component/src/lib/text_summarizer/text_summarizer.ts`; Ren, Hohman, Moritz, "A Scalable Approach to Clustering Embedding Projections", arXiv 2504.07285, 2025
- LLooM: Lam, Teoh, Landay, Heer, Bernstein, "Concept Induction: Analyzing Unstructured Text with High-Level Concepts Using LLooM", CHI 2024, arXiv 2404.12259; https://github.com/michelle123lam/lloom (BSD-3, `text_lloom` 0.8.2.1)
- TopicGPT: Pham, Hoyle, Sun, Resnik, Iyyer, NAACL 2024, arXiv 2311.01449; https://github.com/chtmp223/topicGPT (MIT)
- TnT-LLM: Wan et al., "TnT-LLM: Text Mining at Scale with Large Language Models", arXiv 2403.12173, 2024
- Clio: Tamkin et al., "Clio: Privacy-Preserving Insights into Real-World AI Use", arXiv 2412.13678, 2024; OpenClio https://github.com/Phylliida/OpenClio (MIT)
- GoalEx: Wang, Shang, Zhong, "Goal-Driven Explainable Clustering via Language Descriptions", EMNLP 2023, https://aclanthology.org/2023.emnlp-main.657 ; https://github.com/ZihanWangKi/GoalEx

User communities

- Satuluri et al., "SimClusters: Community-Based Representations for Heterogeneous Recommendations at Twitter", KDD 2020; https://github.com/twitter/the-algorithm
- X post annotations: https://docs.x.com/enterprise-api/fundamentals/post-annotations ; Twitter API annotations FAQ: https://developer.twitter.com/en/docs/twitter-api/annotations/faq
- CTM, "A Model for Large-Scale Multi-View Tweet Topic Classification", arXiv 2205.01603, 2022
- McQuillan, McAweeney, Bargar, Ruch (Graphika), "Cultural Convergence: Insights into the behavior of misinformation networks on Twitter", 2020, https://www.cmu.edu/ideas-social-cybersecurity/events/conference-archive/2020papers/cultural-convergence-mcquillan.pdf
- Audiense help centre: https://help.audiense.com/knowledge/faq-ai-generated-segment-names , https://help.audiense.com/knowledge/audience-breakdown-view-of-insights-reports , https://help.audiense.com/knowledge/audiense-segmentation (as indexed on 2026-12-09)
- Brandwatch, demographic insights: https://www.brandwatch.com/blog/demographic-insights/
- Bruns, Moon, Muench, Sadkowsky, "The Australian Twittersphere in 2016: Mapping the Follower/Followee Network", Social Media + Society, 2017, doi:10.1177/2056305117748162
- Sharma, Ghosh, Benevenuto, Ganguly, Gummadi, "Inferring Who-is-Who in the Twitter Social Network", WOSN 2012, doi:10.1145/2342549.2342563
- Greene, O'Callaghan, Cunningham, "Identifying Topical Twitter Communities via User List Aggregation", arXiv 1207.0017, 2012
- Drukerman, Minkov, "The X Types: Mapping the Semantics of the Twitter Sphere", arXiv 2409.14584, 2024
- theo.io map and Joel Gustafson: see 10, section 1

Taxonomies and language ID

- Bluesky interests: https://github.com/bluesky-social/social-app/blob/main/src/lib/interests.ts (MIT)
- IAB Tech Lab Content Taxonomy 3.1: https://github.com/InteractiveAdvertisingBureau/Taxonomies
- Google Cloud NL classifying content: https://docs.cloud.google.com/natural-language/docs/classifying-text
- fastText language identification: https://fasttext.cc/docs/en/language-identification.html ; Joulin et al., "Bag of Tricks for Efficient Text Classification", EACL 2017
- GlotLID: https://github.com/cisnlp/GlotLID , Kargaran et al., EMNLP 2023
- Lingua: https://github.com/pemistahl/lingua-py (Apache-2.0, 2.2.0)
- fast-langdetect: https://pypi.org/project/fast-langdetect/ (1.2.0)
- Lui, Baldwin, "Accurate Language Identification of Twitter Messages", LASM 2014, https://aclanthology.org/W14-1303/
- PyThaiNLP: https://pypi.org/project/pythainlp/ (5.4.1)
- ECMAScript `Intl.Segmenter` (ICU word segmentation in Node and browsers)

atproto

- Lexicons: https://github.com/bluesky-social/atproto/tree/main/packages/api/lexicons/app/bsky/graph (`starterpack.json`, `list.json`, `getListsWithMembership.json`), `app/bsky/feed/generator.json`, `app/bsky/unspecced/getSuggestedUsers.json`, `lexicons/com/atproto/label/defs.json`
- Smith, Amburg, Kumar, Foucault Welles, Landry, "A Blue Start: A large-scale pairwise and higher-order social network dataset", arXiv 2505.11608, 2025, doi:10.3886/ICPSR300499
- Balduf, Sokoto, Baronchelli, Krol et al., "Bootstrapping Social Networks: Lessons from Bluesky Starter Packs", ICWSM 2025, arXiv 2501.11605

Prices

- Anthropic model price table as bundled with the Claude API skill (cached 2026-11-03); batch discount 50%.
