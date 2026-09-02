# 10b — Evaluation Harness and Golden Set

## Goal

Make the pipeline measurable stage by stage, so that when quality drops we can name the stage that caused it.

The purpose here is **attribution**. A recall drop at stage 1 and an nDCG drop at stage 4 are entirely different bugs; without per-stage numbers both present as "search feels worse."

## Depends on

`09-search-ui.md` — every stage must exist before it can be measured end to end. Independent of `10a-operations-and-instrumentation.md`; the two can be built in parallel.

> **This document supersedes the evaluation half of `10-evaluation-and-ops.md`**, which was written before PRs 01–09 shipped and never revised. Its stale claims are corrected in place below.

---

## Why this is a PR and not an afterthought

Every stage of this pipeline has tunable parameters: `SEARCH_RRF_K`, `SEARCH_HNSW_EF_SEARCH`, four scoring weights, `SEARCH_CLAIM_RELEVANCE_MIN_SCORE`, chunk window sizes, the embedding dimension, the query model. Tuning any of them without measurement is superstition — and worse, the pipeline is a chain, so a change in `05` surfaces as "search got worse" with no indication of where.

PR 08 shipped its weights as `0.55 / 0.25 / 0.12 / 0.08` and flagged them provisional pending this harness. PR 07 shipped `SEARCH_HNSW_EF_SEARCH = 200`, raised from pgvector's default of 40 by reasoning rather than measurement, and explicitly deferred the brute-force recall comparison here. PR 08 left the claim-relevance threshold as a measured open question. This PR is where those become numbers.

---

## What this PR does not do

**It builds the harness and writes the queries. It does not produce a baseline.**

The live corpus is roughly 22 embedded chunks across a handful of candidates. Metrics computed against it would be meaningless, and the honest thing is to say so in the output rather than print a number that reads as a result. So the deliverable here is the instrument, not the reading — and the instrument is designed so that labels and a real corpus can arrive later without rework.

One measurement does produce real signal on day one, and it needs no labels at all: whether the vector index is being used, and whether the ANN path is losing candidates.

---

## The brute-force recall check

**Recall against a brute-force exact scan is the single most valuable measurement in this PR.** It is the only way to detect ANN under-return, which is otherwise completely silent — the filtered-HNSW problem from `07` does not error, it just quietly returns less.

> `10` specifies this as "run `SET LOCAL enable_indexscan = off` over the fixed corpus, compare recall@200, and confirm it is ≥ 0.95." **At the current corpus that measures nothing.** `SEARCH_CHUNK_CANDIDATE_LIMIT` is 200 and the corpus is 22 rows, so both arms return every row and recall@200 is `1.000` by construction. Worse, Postgres will not choose an HNSW index scan on a 22-row table at all — so the "ANN arm" today *is* a sequential scan, and the comparison is an exact scan against an exact scan. `recall@200 = 1.000` would be a lie that looks like a pass.

Two changes make it honest:

**Measure at several depths.** `EVAL_RECALL_DEPTHS` is `[10, 25, 50, SEARCH_CHUNK_CANDIDATE_LIMIT]`, so the ANN list is actually truncated on a small corpus and the comparison has something to disagree about.

**Record whether the index was used.** `EXPLAIN (FORMAT JSON)` runs inside the same transaction, after the `SET LOCAL`s, and the plan is checked for `profile_chunk_embedding_idx`. `recall@10 = 1.000, but the index was not scanned` is an honest and useful day-one output; the bare recall number is not.

`runInstrumentedVectorScan` takes a discriminated input on `VectorScanMode`:

```ts
type InstrumentedVectorScanInput =
  | { mode: VectorScanMode.Exact; queryEmbedding: number[]; filters: SQL[]; depth: number }
  | { mode: VectorScanMode.Approximate; queryEmbedding: number[]; filters: SQL[]; depth: number; efSearch: number };
```

`Exact` sets `enable_indexscan`, `enable_indexonlyscan`, and `enable_bitmapscan` to `off`. `Approximate` sets `hnsw.ef_search` and, behind the same `pg_settings` probe `runVectorRetrieval` already uses, `hnsw.iterative_scan`. **Both modes then run the identical select** — same columns, same joins, same `and(...filters)`, same ascending raw-distance ordering — so the only difference between the two arms is the GUC. Ordering by raw `cosineDistance` ascending rather than `desc(1 - distance)` matters here for the same reason it mattered in `07`: the descending form defeats the index, which would make the ANN arm silently exact.

It owns its own transaction, for the reason `runVectorRetrieval` does. The script awaits the arms sequentially, so `SET LOCAL` never leaks onto a pooled backend between them.

The headline production number is still measured through **the real `runVectorRetrieval`**, not through the instrumented copy. The instrumented scan exists to sweep `EVAL_EF_SEARCH_SWEEP` and to establish the exact truth set; it never substitutes for measuring what production actually runs.

> Spike the `EXPLAIN` composition before building anything on it — composing a Drizzle query-builder's `SQL` into an `sql` template is the one genuinely uncertain step in this PR. If `getSQL()` composition misbehaves, fall back to `query.toSQL()` and the underlying client. Everything else in `10b` is independent of it.

`10`'s verification item "confirm vector recall@200 ≥ 0.95" is therefore reported as **not yet measurable, with the reason** — not as a pass.

---

## Honest degradation

The mechanism is a discriminated union, so that "no number" is a value the type system forces callers to handle rather than a zero that reads as a result:

```ts
/** A metric that is either a number or a named reason there is no number. */
export type EvalMetricOutcome =
  | { status: EvalMetricStatus.Measured; value: number; sampleSize: number }
  | { status: Exclude<EvalMetricStatus, EvalMetricStatus.Measured>; reason: string };
```

**There is no code path that computes an nDCG from absent labels.** The console prints the status word where a number would go.

| Condition | Reported as |
|---|---|
| `labels === null` on a query | nDCG and label-recall `Unlabeled`; brute-force recall and fusion preservation still `Measured` |
| Fewer than `EVAL_MIN_LABELED_QUERIES` labeled | Aggregate nDCG `Unlabeled`, naming both counts |
| `eligibleChunkCount <= depth` | Recall@depth `CorpusTooSmall`, naming both numbers |
| `candidateProfileCount <= SEARCH_RERANK_TOP_K` | nDCG `CorpusTooSmall` — every candidate fits the window, so ranking is trivially complete |
| `isIndexScanUsed === false` | Recall `Degraded` — the ANN arm was a sequential scan |
| `isRerankApplied === false` | Stage 3 and 4 `Degraded`, **excluded from the aggregate** |
| Golden-set fingerprint ≠ live fingerprint | Loud warning: labels were authored against a different corpus |
| Local aggregation ≠ `retrieveCandidates` output | `Degraded` — harness and production have drifted |

`isRerankApplied` is why PR 08 surfaced it. A search that silently degraded to recall order looks identical to a healthy one, and averaging a degraded run into a baseline poisons every comparison made against it afterwards.

---

## Golden query set

30–50 realistic recruiter queries with human-labeled relevance judgements over a fixed candidate corpus, built from real queries once they exist. Until then they are written against the shapes the product claims to handle.

| Shape | Target | Example | Tests |
|---|---|---|---|
| Literal technology | 9 | "Go and Kubernetes" | Sparse path, alias normalization |
| Semantic | 8 | "someone who's built systems that scale" | Dense path |
| Verification-dependent | 8 | "actually shipped Go in production, not tutorials" | The differentiator |
| Constrained | 7 | "senior Rust, remote, 5+ years" | Hard filter extraction |
| Adversarial | 5 | "React developer" against a corpus with one React expert and fifty who list it | Precision under a common term |
| Empty-by-design | 3 | "COBOL on mainframes" against a corpus with none | Honest zero results, not fabricated matches |

Three grades — irrelevant, relevant, ideal — rather than binary. nDCG needs graded judgements, and "relevant but not ideal" is most of the interesting middle. `RELEVANCE_GRADE_GAINS` maps them to `2^grade - 1`.

**`labels: null` and `labels: []` mean different things, and the distinction is load-bearing.** `null` is unlabeled, and every label-dependent metric reports `Unlabeled`. `[]` is *labeled, and nothing in the corpus is relevant* — the correct answer for an empty-by-design query, and fully measurable, because any non-empty result set scores zero against it.

```json
{
  "id": "adversarial-react",
  "shape": "adversarial",
  "query": "React developer",
  "expectedIntent": {
    "languages": ["react"],
    "locations": [],
    "minYearsExperience": null,
    "claimsToVerify": []
  },
  "notes": "Expected to return nobody today. profile_chunk.languages holds GitHub repository languages, so 'react' overlaps nothing and arrayOverlaps eliminates the whole corpus. The harness surfacing this is the point.",
  "labels": null
}
```

`expectedIntent.languages` is refined to already be `normalizeSkillName` output, so a hand-authored "Golang" cannot silently fail to match a stored "go".

**The corpus must be fixed and versioned.** Metrics against a moving corpus are meaningless. `readCorpusSnapshot` fingerprints the eligible chunk set — `md5(string_agg(id))` over rows passing `isSearchable`, the current `CHUNK_EMBEDDING_VERSION`, and a non-null embedding — and the diff tool refuses to compare across fingerprints.

**Stage-0 parses are cached on disk**, not in Redis. Re-running at a different `ef_search` must not smear a paid, non-deterministic parse difference into stage 1. The Redis intent cache is the wrong instrument here — wrong TTL, wrong key, and `server-only`.

---

## Per-stage metrics

| Stage | Metric | Labels? | Reads as |
|---|---|---|---|
| 0 — Understanding | Filter-extraction F1, **applied** and **parsed** | No | Are we reading the query correctly? |
| 1 — Recall (vector) | Recall@{10,25,50,200} vs exact scan, per `ef_search`, with `isIndexScanUsed` | **No** | Is ANN losing candidates? |
| 1 — Recall (FTS) | Hit count and share of the fused top 50 | No | Is the sparse path pulling its weight? |
| 2 — Fusion | Preservation recall@50 | **No** | Did fusion keep what either path found? |
| 2 — Fusion | Label recall@50 | Yes | Did fusion keep what matters? |
| 3 — Rerank | nDCG@`SEARCH_RERANK_TOP_K` | Yes | Did the cross-encoder improve ordering? |
| 4 — Scoring | nDCG@`SEARCH_RERANK_TOP_K`, **and Δ against stage 3** | Yes | Did evidence weighting help or hurt? |
| 4 — Scoring | Mean weighted share of each `ScoreBreakdown` term | No | Which term is actually deciding the ranking? |

**Filter-extraction F1 is split in two, because only one half currently does anything.** `buildHardFilters` derives exactly one clause from the query — `arrayOverlaps` on `languages`. `minYearsExperience` and `locations` are parsed and then ignored, because no writer populates those columns. The **applied** F1 measures retrieval correctness; the **parsed** F1 measures the model's reading. Reporting one number would credit the parser for filters that never run, or blame it for a gap that is a schema gap.

**Fusion preservation recall needs no labels**, and it is exactly the question `10` asks: candidates surviving into the fused top 50 as a share of those either raw path found. A fusion bug shows up here without a single human judgement.

**Stage 4's headline is the delta, not the absolute.** nDCG@15 after scoring, on its own, cannot distinguish "evidence weighting helped" from "the reranker was already good." The difference against stage 3 can.

---

## Sweeping the constants

The knobs are hard-coded module constants, and **no production file gains a runtime knob for test convenience.** Three mechanisms, chosen per constant:

| Constant | How |
|---|---|
| `SEARCH_HNSW_EF_SEARCH` | Natively, by the instrumented scan over `EVAL_EF_SEARCH_SWEEP`. The scan already needs its own transaction and its own `SET LOCAL`, so varying the GUC costs nothing extra |
| `SEARCH_WEIGHT_*` | **Offline and free.** Every `ScoreBreakdown` term is already weight-multiplied, so `term / weight` recovers the raw sub-score exactly, and any other weighting is recomputable from a recorded run with **zero API calls** |
| Everything else | Edit the constant, re-run, `bun run eval:diff`. Every run pins every constant *by importing it*, so two output files are self-describing and the diff names the knob that moved |

The offline weight sweep is the one worth noticing: the most-likely-to-be-tuned parameters in the whole pipeline can be explored exhaustively from a single recorded run. **One caveat, recorded in the run file:** `contradictionPenalty` is capped and unweighted, so it is a separate axis and does not re-scale with the others.

Env-var overrides were rejected — they put a test-only branch in production code. A params object threaded through a script-local re-implementation was rejected too: it measures a copy, which is not measuring.

---

## How the runner composes

**No composable pipeline service is extracted.** The orchestrator lives in the route handler deliberately (`09`), because the intent cache is `server-only` and a service reaching it would break Hono and Inngest importability. Wrapping that composition in a service for the harness would pay that cost for no gain — and the runner does not want production's composition anyway. It must not touch the Redis cache, and it needs intermediate artifacts the orchestrator discards.

So the runner walks the stages itself, calling the real production functions at every step: `understandQuery` → `buildHardFilters` → `embedQuery` → the instrumented scans → `runVectorRetrieval` and `runFullTextRetrieval` → `fuseByReciprocalRank` and `aggregateChunksToCandidates` → `retrieveCandidates` → `rerankCandidates` → `scoreCandidates`.

`retrieveCandidates` re-runs both retrieval paths internally, so the runner issues one duplicated query pair per query. That is deliberate: reproducing its glue means duplicating the private `findCandidateProfiles`, and exporting that would be a production export whose only consumer is a script. The runner instead **asserts its locally-fused candidate ids match `retrieval.candidates`**, and reports `Degraded` when they diverge — a free drift detector between the harness and production, bought with a query.

---

## PR 08's open question — the claim-relevance rule

`08` left this measured and unresolved: two assertions over 40 claims scored 0.198–0.523, not the full 0..1 range, so `SEARCH_CLAIM_RELEVANCE_MIN_SCORE = 0.4` may be cutting an interval that does not mean what an absolute threshold assumes. It asked whether a **relative** rule separates better.

`run-claim-relevance-sweep.ts` answers it without a pipeline run, without ground truth, and within Voyage's free tier. It reranks every stored claim statement against every assertion in the golden set — roughly 20× PR 08's sample — and reports:

- The score distribution per assertion, and where the largest consecutive gap falls. This alone confirms or refutes the compression finding at real sample size.
- Selection size under each rule: fixed thresholds, top-N, largest-gap, and mean + σ.
- **How often the live `0.4` selects zero claims.** That is the case where `loadClaimVerdicts` silently falls back to subject matching and the evidence term quietly stops varying — the failure `08` describes as looking identical from the outside whether the threshold is too high or too low.
- Pairwise Jaccard between rules, because where they agree the constant does not matter.

The JSONL output doubles as the labeling worksheet: fill in `isRelevant` and re-run to get precision and recall per rule. Two modes, one artifact, and the day-one mode needs no human.

If a relative rule wins, `selectByLargestScoreGap` moves from `src/lib/helpers/eval/` into `src/lib/helpers/search/` and `selectByRerank` calls it — a later PR, not this one.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/lib/enums/eval.ts` | **new** — `GoldenQueryShape`, `RelevanceGrade`, `EvalStage`, `EvalMetricStatus`, `VectorScanMode` |
| `src/lib/constants/eval.ts` | **new** |
| `src/lib/types/eval.ts` | **new** |
| `src/lib/schemas.ts` | `goldenQueryLabelSchema`, `goldenQuerySchema`, `goldenQuerySetSchema` |
| `src/lib/helpers/eval/compute-ndcg.ts` | **new** |
| `src/lib/helpers/eval/compute-recall-at-k.ts` | **new** |
| `src/lib/helpers/eval/compute-set-f1.ts` | **new** |
| `src/lib/helpers/eval/to-intent-facets.ts` | **new** |
| `src/lib/helpers/eval/read-index-usage-from-plan.ts` | **new** |
| `src/lib/helpers/eval/diff-ranked-lists.ts` | **new** |
| `src/lib/helpers/eval/select-by-largest-score-gap.ts` | **new** |
| `src/lib/helpers/eval/summarize-score-distribution.ts` | **new** |
| `src/server/services/eval/run-instrumented-vector-scan.ts` | **new** |
| `src/server/services/eval/read-corpus-snapshot.ts` | **new** |
| `src/server/services/eval/load-all-claim-verdicts.ts` | **new** |
| `scripts/eval/golden-queries.json` | **new** — checked in, an authored artifact |
| `scripts/eval/load-golden-queries.ts` | **new** |
| `scripts/eval/write-eval-run.ts` | **new** |
| `scripts/eval/run-golden-set.ts` | **new** |
| `scripts/eval/run-brute-force-recall.ts` | **new** |
| `scripts/eval/run-claim-relevance-sweep.ts` | **new** |
| `scripts/eval/diff-eval-runs.ts` | **new** |
| `package.json` | `eval:golden`, `eval:recall`, `eval:claim-relevance`, `eval:diff` |
| `.gitignore` | `/eval-runs` |
| `tests/unit/eval/*.test.ts` | **new** — eight files |

`SearchIntentFacet` already exists in `src/lib/enums/search-terminal.ts` and is **reused**, not re-declared.

Three of the four unit tests `10` lists as new are wrong. `tests/unit/search/fuse-by-reciprocal-rank.test.ts` shipped with `07` and `tests/unit/search/compute-composite-score.test.ts` with `08`; `tests/unit/claims/normalize-subject.test.ts` names a function that does not exist — the normalizer is `normalizeSkillName`, already tested at `tests/unit/resume/normalize-skill-name.test.ts`. **None of the three is created here.**

`tests/setup.ts` stays a no-op: every eval helper is pure, so nothing needs an infra mock. `10`'s "register infra mocks" line belongs to `10a`, not here.

The golden-set runner is a script, not a unit test. It needs a real corpus and real API calls, so it runs deliberately rather than in CI. The scripts deliberately do **not** set `SKIP_ENV_VALIDATION` the way `scripts/check.sh` does — failing on a missing `VOYAGE_API_KEY` before spending anything is correct.

---

## Key decisions

**Per-stage metrics, not just end-to-end.** Attribution is the whole point, and a single quality number has none.

**A metric is a number or a named reason, never a silent zero.** `EvalMetricOutcome` makes "we could not measure this" a value the caller must handle. At a 22-chunk corpus this is not a nicety — it is the difference between a harness that reports honestly and one that manufactures a baseline.

**Brute-force recall is measured at several depths, with the query plan recorded.** Recall@200 alone is `1.000` by construction on a small corpus, and the index is not even being scanned. Depth plus `isIndexScanUsed` is what makes the check non-vacuous today.

**Scoring weights are swept offline, from a recorded run.** Each breakdown term is already weight-multiplied, so re-weighting costs nothing. The most-tuned constants in the pipeline become free to explore.

**The runner composes stages rather than extracting a pipeline service.** The route's composition exists for a `server-only` reason that has not changed, and the harness needs artifacts production discards.

**The harness asserts against production rather than trusting it.** Comparing locally-fused candidates to `retrieveCandidates` costs one query pair and catches the harness drifting from the thing it measures.

**A degraded run is never averaged into a baseline.** `isRerankApplied === false` excludes stage 3 and 4 from the aggregate, because PR 08 surfaced that flag precisely so this PR would not have to debug blind.

---

## Rejected alternatives

- **Running the golden set in CI.** Rejected: needs a real corpus and real API spend on every push. Run it on demand and before any tuning change.
- **Env-var overrides for the tunable constants.** Rejected: a test-only branch in production code. Edit, re-run, diff.
- **A script-local re-implementation of the pipeline for sweeping.** Rejected: measures a copy, which is not measuring.
- **Extracting a composable pipeline service.** Rejected: breaks Hono/Inngest importability for no gain, and the harness wants a different composition anyway.
- **Optimizing for click-through instead of labeled relevance.** Deferred. Clicks encode recruiter bias as much as candidate quality, and optimizing for them risks amplifying exactly the biases this product should reduce. Worth revisiting deliberately, not by default.
- **A single end-to-end quality number.** Rejected: no attribution.
- **Seeding a synthetic corpus to get a baseline now.** Deferred: labels against synthetic candidates measure the generator, not the pipeline. The harness is built so a real corpus can arrive later without rework.

---

## Verification

1. `bun run eval:recall` on the live corpus reports `CorpusTooSmall` and `Degraded` with reasons — **not** a fabricated `recall@200 = 1.000`. This is the honest-degradation path, and it is the one most likely to rot into a silent zero.
2. `bun run eval:golden` completes. Every label-dependent metric reports `Unlabeled`; the label-free ones — applied filter F1, fusion preservation — report real numbers.
3. Confirm `adversarial-react` returns nobody, and that the run record says so rather than scoring it as a pass.
4. Deliberately break one stage: drop `SEARCH_HNSW_EF_SEARCH` very low, re-run, `bun run eval:diff`. Confirm the damage **localizes to stage 1** rather than smearing across all of them, and that the constants delta names exactly the knob that moved.
5. Force a `VoyageRequestError`; confirm stage 3 and 4 metrics are marked `Degraded` and excluded from the aggregate.
6. Run the same golden set twice without `--refresh-intents`; confirm the second run reuses the disk-cached parses and makes no query-understanding calls.
7. Edit `scripts/eval/golden-queries.json` to an unnormalized language ("Golang"); confirm the schema rejects it rather than silently matching nothing.
8. `bun run eval:claim-relevance` reports the score distribution and how often the live threshold selects zero claims.
9. Once a corpus exists: confirm vector recall@200 ≥ `EVAL_VECTOR_RECALL_MIN` against brute force, with `isIndexScanUsed` true. **Not yet measurable** — this is the item `07` deferred here, and it stays deferred until the corpus supports it.
10. `bun run check` passes.

---

## Open questions

- **Who labels the golden set?** Relevance judgement for technical hiring needs someone who can read a profile and assess it. This is real, recurring effort, not a one-off — and until it happens, stages 3 and 4 have no quality number at all.
- **How often does it get re-labeled?** The corpus grows; judgements go stale. The fingerprint makes staleness detectable, not self-correcting.
- **Is there a fairness metric beyond the obvious one?** The one concrete proposal so far is to track the `Unsupported` rate **segmented by whether the candidate granted private-repo access** — if the two segments diverge sharply, the product is measurably fairer to one group than the other, and that is worth knowing before someone else discovers it. That scope has not shipped, so the segmentation cannot be computed yet. The broader question is harder and matters more: does the pipeline systematically rank differently by region, by career stage, or by whether someone has time for open source? A system that quietly encodes "has public GitHub activity" as "is a good engineer" would be a real harm, **and it would not show up in nDCG.** The run record makes this measurable; nothing here measures it.
- **Is `adversarial-react` a harness finding or a schema bug?** `profile_chunk.languages` holds GitHub repository languages, so no framework name can ever match a hard filter. Either the query understanding should stop putting frameworks in `languages`, or the column should carry more than repository languages. The harness will say which costs more.
- **Does `SEARCH_CHUNK_TYPE_BONUS` earn its place?** At `0.001` it is a tie-breaker, and no measurement has ever justified the value. Cheap to sweep offline once a corpus exists.
