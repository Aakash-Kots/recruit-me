# 10 — Evaluation and Operations

## Goal

Make the pipeline measurable and operable: know when it regresses, know which stage caused it, know what it costs, and know how to re-index without downtime.

## Depends on

`09-search-ui.md` — everything must exist before it can be measured end to end.

---

## Why this is a PR and not an afterthought

Every stage of this pipeline has tunable parameters: RRF's `k`, HNSW's `ef_search`, five scoring weights, chunk window sizes, embedding dimension, the query model. Tuning any of them without measurement is superstition — and worse, the pipeline is a chain, so a change in PR 05 shows up as "search got worse" with no indication of where.

The purpose here is **attribution**: when quality drops, name the stage.

---

## Golden query set

30–50 realistic recruiter queries with human-labeled relevance judgements over a fixed candidate corpus.

Build it from real queries once they exist. Until then, write them against the shapes the product claims to handle:

| Shape | Example | Tests |
|---|---|---|
| Literal technology | "Go and Kubernetes" | Sparse path, alias normalization |
| Semantic | "someone who's built systems that scale" | Dense path |
| Verification-dependent | "actually shipped Go in production, not tutorials" | The differentiator |
| Constrained | "senior Rust, remote, 5+ years" | Hard filter extraction |
| Adversarial | "React developer" against a corpus with one React expert and fifty who list React | Precision under a common term |
| Empty-by-design | "COBOL on mainframes" against a corpus with none | Honest zero results, not fabricated matches |

Label 3 relevance grades (irrelevant / relevant / ideal) rather than binary — nDCG needs graded judgements, and "relevant but not ideal" is most of the interesting middle.

**The corpus must be fixed and versioned.** Metrics computed against a moving corpus are meaningless. Snapshot it, and re-label when it changes.

---

## Per-stage metrics

The point is attribution, so measure each stage separately.

| Stage | Metric | Reads as |
|---|---|---|
| 0 — Understanding | Filter extraction F1 vs human parse | Are we reading the query correctly? |
| 1 — Recall (vector) | Recall@200 vs brute-force exact scan | Is ANN losing candidates? |
| 1 — Recall (FTS) | Recall@200 | Is the sparse path pulling its weight? |
| 2 — Fusion | Recall@50 | Did fusion preserve what either path found? |
| 3 — Rerank | nDCG@15 | Did the cross-encoder improve ordering? |
| 4 — Scoring | nDCG@15, final | Did evidence weighting help or hurt? |

**Recall against a brute-force exact scan is the single most valuable measurement here.** It is the only way to detect ANN under-return, which is otherwise completely silent — the filtered-HNSW problem from PR 07 does not error, it just quietly returns less. Run `SET LOCAL enable_indexscan = off` (or query without the index) over the fixed corpus and compare. If recall@200 is below ~0.95, raise `ef_search` or fix iterative scan before touching anything downstream.

A recall drop at stage 1 and an nDCG drop at stage 4 are entirely different bugs. Without per-stage numbers, both present as "search feels worse."

---

## Verification quality

Separate from search quality, and more consequential.

| Metric | Target | Why |
|---|---|---|
| **False-`Contradicted` rate** | As near zero as achievable | A false contradiction can cost someone a job. This is the metric with real human cost. |
| False-`Corroborated` rate | Low | Erodes trust in the product's core claim |
| `Unsupported` rate | Tracked, not minimized | Expected to be high. A *falling* rate is not automatically good — it may mean the adjudicator is getting looser. |
| Claim extraction recall | High | Missed claims are invisible failures |
| Verifiability labeling accuracy | High | A mislabeled `verifiable` claim produces a false `Unsupported` |

**Review every `Contradicted` verdict by hand** until the false-positive rate is measured and low. At current scale that is tractable, and it is the right place to spend human attention. PR 08 logs every contradiction-penalty application specifically to make this queue easy to build.

Track the `Unsupported` rate segmented by whether the candidate granted private-repo access (if that scope ever ships). If the two segments diverge sharply, the product is measurably fairer to one group than the other, and that is worth knowing before someone else discovers it.

---

## Model selection and the bake-off

Because every call routes through OpenRouter with the model as a constant (`01`), comparing models is a config change rather than a rewrite. That makes it cheap enough to actually do — so do it, rather than trusting a leaderboard.

**The published benchmarks do not measure what this pipeline needs.** SWE-bench, Terminal-Bench, and LiveCodeBench measure coding agents. Adjudication is a judgment-and-calibration task, and the specific property that matters — correctly saying *"I cannot check this"* rather than *"this is false"* — appears in no public eval, because on every benchmark those two answers score identically. Yours is the rare task where they must not.

### Gate 1 — citation validity (automatic, no humans)

Run N adjudications through a candidate model and count verdicts citing a repository or commit ID that does not exist in the database. `06` already requires every verdict to cite its evidence, so this is a pure SQL join.

This is the cheapest high-signal test available and it should run before any human looks at anything. Published comparisons flag **citation rigor** as where open-weight models most often trail frontier models — this measures exactly that, on your data, for the price of the API calls. A model failing this gate is disqualified regardless of how it scores elsewhere.

### Gate 2 — calibration (sampled human review)

On a fixed set of claims with known ground truth, measure per model:

- **False-`Contradicted` rate** — the metric with real human cost
- **`Unsupported` → `Contradicted` confusion** specifically, which is the failure mode weaker models exhibit
- **`Unsupported` rate overall** — a model that returns far fewer than its peers is not more capable, it is less calibrated

### The comparison that matters most

**`kimi-k3` vs `deepseek-v4-pro` on adjudication.** At $3.00/$15.00 vs $1.60/$3.20, Kimi is roughly 3× the cost on the stage that is 82% of the ingestion bill. Kimi K3 leads the open-weight field on aggregate benchmarks; DeepSeek V4-Pro is noted for analytical depth and multi-entity comparison, which is arguably closer to what adjudication actually is. Nothing in the public data settles it. Run both.

Include `z-ai/glm-5.2` as a third arm — there is a `z-ai/glm-5.2:free` endpoint useful for cheap iteration on the harness itself before spending on real runs.

### Also worth benchmarking

- **Resume parse on scanned PDFs.** `03` replaced a frontier-model PDF fallback with GLM-5.3-Flash's native multimodality. That model is days old and the substitution is unproven on real scanned resumes. Measure field-level extraction accuracy against a hand-labeled set.
- **Commit summary quality.** `05` keeps LLM synthesis over raw concatenation. Quantify the retrieval gain so the decision is measured rather than assumed.

### Pin the run

Model comparison is meaningless if the runs are not comparable. Every bake-off run records and pins `model`, `provider`, and `quantization` — a run served at `bf16` and one at `int4` are different experiments. Use `only` plus a `quantizations` filter for evaluation runs, and record all three alongside the results.

---

## Cost model

Token volumes below are estimates from a representative candidate (one resume, ~20 claims, ~15 commit clusters) and should be re-measured against real data. Prices are OpenRouter list, verified at time of writing.

### Per candidate ingested

| Stage | Model | Tokens (in / cached / out) | Cost |
|---|---|---|---|
| Resume parse | `glm-5.3-flash` | 4k / — / 2k | $0.0008 |
| Commit summaries (~15) | `glm-5.3-flash` | 30k / — / 4.5k | $0.0034 |
| Claim extraction | `kimi-k3` | 3k / 4k / 2k | $0.040 |
| **Adjudication (~20 claims)** | `kimi-k3` | 20k / 80k / 8k | **$0.204** |
| Embedding (~50 chunks) | `voyage-4-large` | 15k | $0 (free tier) |
| | | **Total** | **~$0.25** |

### Per search

| Stage | Model | Cost |
|---|---|---|
| Query understanding | `glm-5.3-flash` | ~$0.0001 |
| Query embedding + rerank | Voyage | $0 (free tier) |
| Synthesis | `glm-5.3-flash` | ~$0.0003 |
| | **Total** | **~$0.0004** |

**500 candidates + 2,000 searches ≈ $126.** Voyage's 200M free tokens per model cover roughly 13,000 candidates of embedding and 13,000 searches of reranking, so the entire vector layer is $0 at this scale.

### Where the money actually is

**Adjudication is 82% of ingestion cost**, and it is entirely `kimi-k3`. Two consequences:

1. **This is the only stage where model choice materially matters.** Swapping adjudication to `deepseek/deepseek-v4-pro` ($1.60/$3.20 vs $3.00/$15.00) drops it from $0.204 to ~$0.070 per candidate — total falls from ~$0.25 to ~$0.12, roughly halving the bill. Everything else is rounding.
2. **Cache hits on the shared rubric are worth ~$0.024 per candidate.** With ~20 adjudications each sharing a byte-identical rubric prefix, a silent cache miss is one of the larger unforced costs available.

The commit-summary stage is deliberately *not* the place to economize despite being high-volume — at $0.0034 per candidate it is 1.4% of the bill, and summary quality feeds directly into retrieval (see `05`).

### Instrumentation

Record `usage` on every OpenRouter call:

- **`usage.prompt_tokens_details.cached_tokens`** — zero across repeated adjudications means the rubric is not caching. Most likely cause is a non-identical prefix: an interpolated timestamp, a reordered JSON key, or a rubric edit between runs.
- **`cache_write_tokens`** and **`cache_discount`** — the realized saving, for reconciling against the estimate above.
- **`model` and provider metadata** — under dynamic routing these vary per call, and cost attribution is wrong without them.

---

## Caching and rate limiting

`src/server/redis.ts` exports an ioredis singleton with **zero call sites**. `rate-limiter-flexible` is installed and **never imported**. Both get their first real use here.

| Cached | Key | TTL | Why |
|---|---|---|---|
| Query intent parse | Normalized query hash | Hours | Deterministic given the query; recruiter queries repeat heavily |
| Query embedding | Same hash | Hours | Same reason |
| Full search results | — | **Not cached** | The corpus changes as candidates are ingested; a stale result set hides new candidates |

Namespace keys (`search:intent:<hash>`) and add a version segment so a rubric change can invalidate en masse.

Rate limits worth having:

- Per-recruiter search rate — each search costs LLM tokens
- Per-candidate ingestion trigger — prevents resync mashing (complements the Inngest dedup ID from PR 02)
- Global Voyage and OpenRouter concurrency caps, so a backfill cannot starve live search of quota. This matters more than it did with a single vendor: adjudication backfill is ~20 calls per candidate against a provider whose rate limits you do not control and which may be shared across OpenRouter's users.

---

## Runbooks

### Re-embed after a model or chunking change

1. Bump `embeddingVersion` in `src/lib/constants/chunks.ts`
2. Backfill new-version chunks alongside existing ones — the unique index in PR 05 includes the version, so they coexist
3. Compare golden-set metrics between versions
4. Flip the active version constant
5. Delete the old version after a soak period

No downtime, and rollback is a constant change. Note that a switch *within* the general voyage-4 family may not need this at all — the shared embedding space means existing vectors stay queryable by another family member.

### Re-adjudicate after a rubric change

1. Bump `evidenceVersion` in `src/lib/constants/verification.ts`
2. Backfill via bounded-concurrency Inngest fan-out (no batch discount exists — OpenRouter's `:batch` variants cost more)
3. **Diff verdicts against the previous version.** Any claim moving to `Contradicted` gets human review before the new version goes live — this is the change most likely to harm someone.
4. Flip the active version

### GitHub rate-limit exhaustion

Symptom: ingestion stalls, `syncStatus` stuck on `syncing`. Check the ETag hit rate first — a drop means conditional requests stopped working and every resync is now consuming quota that should have been free.

### Ingestion appears to succeed but nothing is verified

Check that the Sentry middleware from PR 01 is actually wired. The Inngest serve handler swallows thrown errors for retry semantics, so without it a workflow failing on every retry is completely invisible. Also confirm Sentry itself is initialized — the packages are installed and `next.config.ts` calls `withSentryConfig`, but there are no `sentry.*.config.ts` files, so the middleware may be reporting into nothing.

---

## Files added / changed

| Path | Change |
|---|---|
| `tests/unit/search/fuse-by-reciprocal-rank.test.ts` | **new** |
| `tests/unit/search/compute-composite-score.test.ts` | **new** |
| `tests/unit/claims/normalize-subject.test.ts` | **new** |
| `scripts/eval/run-golden-set.ts` | **new** |
| `scripts/eval/golden-queries.json` | **new** |
| `scripts/eval/run-model-bakeoff.ts` | **new** — citation gate + calibration across candidate models |
| `scripts/eval/adjudication-fixtures.json` | **new** — claims with known ground truth |
| `server/lib/helpers/rate-limit/*` | **new** |
| `src/server/redis.ts` | namespaced cache helpers |
| `tests/setup.ts` | register infra mocks (currently a no-op `void vi;`) |

Per `.claude/rules/testing.md`: unit tests live in `tests/unit/<domain>/`, `tests/setup.ts` globally mocks infra so no test opens a real connection, and mock modules are `tests/unit/_mock-*.ts` with a `resetXMocks()` for `beforeEach`.

The pure functions — RRF fusion, composite scoring, subject normalization — are the right unit-test targets: they hold the logic most likely to be tuned and most likely to break silently. They are legitimately exported because production code imports them, not because tests want them.

The golden-set runner is a script, not a unit test. It needs a real corpus and real API calls, so it runs deliberately rather than in CI.

---

## Key decisions

**Per-stage metrics, not just end-to-end.** Attribution is the whole point.

**Brute-force recall comparison.** The only way to catch silent ANN under-return.

**False-`Contradicted` is the headline verification metric.** It is the one with real human cost.

**Do not cache search results.** Staleness would hide newly-ingested candidates — a failure mode that looks like "we have no candidates" and is nearly impossible to diagnose from the outside.

**Citation validity is an automatic gate, not a review item.** It is machine-checkable, it targets the property published benchmarks say open models most often lack, and it costs nothing but API calls. Anything that can be a hard gate should not be a human queue.

**Pin provider and quantization for every measured run.** Without it, model comparison measures routing luck. This is a new class of error that a single-vendor SDK did not have.

---

## Rejected alternatives

- **Running the golden set in CI.** Rejected: needs a real corpus and real API spend on every push. Run it on demand and before any tuning change.
- **Optimizing for click-through instead of labeled relevance.** Deferred. Clicks encode recruiter bias as much as candidate quality, and optimizing for them risks amplifying exactly the biases this product should reduce. Worth revisiting deliberately, not by default.
- **A single end-to-end quality number.** Rejected: no attribution.

---

## Verification

1. Run the golden set; record baseline metrics per stage. This is the artifact — without a baseline there is nothing to regress against.
2. Deliberately break one stage (drop `ef_search` very low) and confirm the metrics localize the damage to stage 1 rather than smearing across all of them.
3. Confirm vector recall@200 ≥ 0.95 against brute force on the fixed corpus.
4. Run the same search twice; confirm the second hits the Redis intent cache and is measurably faster.
5. Exceed the per-recruiter rate limit; confirm a clean error, not a 500.
6. Run the re-embed runbook end to end on a staging corpus; confirm zero downtime and a working rollback.
7. Confirm `usage.prompt_tokens_details.cached_tokens > 0` on repeated adjudications.
8. Run the citation-validity gate against each candidate model; confirm it produces a usable pass/fail signal and that a deliberately bad model fails it.
9. Confirm every golden-set run records the `model`, `provider`, and `quantization` that served it — re-run with a different quantization pinned and confirm the results are stored as distinct experiments rather than overwriting.
8. `bun run check` passes.

---

## Open questions

- **Who labels the golden set?** Relevance judgement for technical hiring needs someone who can read a profile and assess it. This is real, recurring effort, not a one-off.
- **How often does it get re-labeled?** The corpus grows; judgements go stale.
- **Is there a fairness metric beyond the `Unsupported` segmentation above?** Worth thinking about seriously before scale: does the pipeline systematically rank differently by region, by career stage, by whether someone has time for open source? A system that quietly encodes "has public GitHub activity" as "is a good engineer" would be a real harm, and it would not show up in nDCG.
- **What is the alerting threshold for verification drift?** A sudden change in verdict distribution after an ingestion change should page someone. Under dynamic routing this now has a second cause: the provider serving your model changed. Alert on verdict distribution *segmented by `providerSlug`* to tell the two apart.
- **How often is the bake-off re-run?** The open-weight field ships a frontier-grade model roughly monthly. Re-running on every release is wasteful; never re-running means paying 3× for a model that was overtaken. A quarterly cadence, plus an ad-hoc run when a release claims a large jump, is a reasonable default.
- **Is `kimi-k3` worth 3× `deepseek-v4-pro` on adjudication?** The single largest open cost question in the pipeline, and the reason the bake-off exists. Nothing in these docs answers it — measurement does.
