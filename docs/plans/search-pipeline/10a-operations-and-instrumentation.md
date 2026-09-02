# 10a — Operations and Instrumentation

## Goal

Know what the pipeline spends, bound what it can spend, and make the one verdict with real human cost reviewable by hand.

This is the operations half of the original PR 10. It needs no corpus and no labels, so it is the only third of that work that pays off at today's scale.

## Depends on

`09-search-ui.md` — the search path must exist end to end before it can be metered or limited.

> **This document supersedes part of `10-evaluation-and-ops.md`**, which was written before PRs 01–09 shipped and never revised. Several of its premises about this codebase are false; each is corrected in place below. The evaluation half lives in `10b-evaluation-harness.md` and the bake-off in `10c-model-bakeoff.md`.

---

## Why this is a PR and not an afterthought

Adjudication is 82% of the ingestion bill, the rubric prefix that makes it affordable caches silently or not at all, and **nothing in this repo records a single token**. `createStructuredCompletion` reads `prompt_tokens` and `cached_tokens`, hands them up through `adjudicateClaim` to `verify-profile-claims`, accumulates them into an Inngest step return value, and drops them. The cost model in the original doc — $0.25 per candidate, ~$0.024 of it recovered by prefix caching — is an estimate that has never once been checked against a bill.

The same gap runs through the rest of operations. Search has no rate limit, so one loop spends real money. The query embedding is recomputed on every search even though the parse beside it is cached. And PR 08 promised to log every contradiction-penalty application for the false-positive review this PR was meant to build; it never shipped.

None of this needs a golden set. All of it is wrong today.

---

## Removing Sentry

`@sentry/nextjs`, `@sentry/bun`, and `@inngest/middleware-sentry` are installed. `next.config.ts` wraps the config in `withSentryConfig`. **Nothing imports any of them** — there are no `sentry.*.config.ts` files, no `instrumentation.ts`, and no `Sentry.init` call anywhere in `src/`, `server/`, or `workers/`.

> `10-evaluation-and-ops.md` says "check that the Sentry middleware from PR 01 is actually wired." **PR 01 deliberately wired nothing** and recorded it as an accepted decision ("No Sentry, no Axiom"), leaving "nothing reports errors" as an open question. There is no middleware to check.

So the build plugin has been uploading source maps for a client that never initializes, and three dependencies have been carried for a capability the project does not have. Removing them:

| File | Change |
|---|---|
| `next.config.ts` | Drop the import and the wrapper; `export default nextConfig` |
| `src/env.ts` | Delete `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, and the client `runtimeEnv` mapping |
| `.env.example` | Delete the `# --- Sentry (optional) ---` block |
| `.gitignore` | Delete `.env.sentry-build-plugin` and the `# sentry` / `.sentryclirc` lines |

```bash
bun remove @sentry/nextjs @sentry/bun @inngest/middleware-sentry
```

**After this the project has no error reporting of any kind.** The only failure signals are the Inngest dashboard's failed-run view, `console.error` and `console.warn` to a stdout that nothing aggregates and nothing retains, and the usage ledger below — which records spend, not errors. A server action or route handler that throws is invisible.

This is a real regression and it is stated here rather than buried, but it is a regression from *nothing to nothing*: `withSentryConfig` without a `Sentry.init` reports no errors either. What is removed is the appearance of coverage. Choosing a reporter is now an open question with nothing pretending to answer it, which is the honest state.

`workers/workflows/inngest-client.ts` already carries the accurate JSDoc — "No error-reporting middleware is wired, so failed runs are visible only in the Inngest dashboard." It is left unchanged.

---

## The usage ledger

### Schema changes

#### Enums

```ts
export const llmCallStageEnum = pgEnum("llm_call_stage", [
  "resume_parse",
  "resume_skill_classification",
  "claim_extraction",
  "commit_summary",
  "claim_adjudication",
  "query_understanding",
  "chunk_embedding",
  "query_embedding",
  "candidate_rerank",
  "claim_rerank",
]);
```

```ts
/** Which pipeline stage a vendor call was made for. One member per call site. */
export enum LlmCallStage {
  ResumeParse = "resume_parse",
  ResumeSkillClassification = "resume_skill_classification",
  ClaimExtraction = "claim_extraction",
  CommitSummary = "commit_summary",
  ClaimAdjudication = "claim_adjudication",
  QueryUnderstanding = "query_understanding",
  ChunkEmbedding = "chunk_embedding",
  QueryEmbedding = "query_embedding",
  CandidateRerank = "candidate_rerank",
  ClaimRerank = "claim_rerank",
}
```

Ten members for ten real call sites. **There is no `ResultSynthesis` member**: `MODEL_RESULT_SYNTHESIS` is declared in `src/lib/constants/models.ts` and has zero call sites because PR 08 deferred synthesis, and an enum member nothing writes is dead code. (`10c` deletes the constant.)

#### Tables

```ts
// The one durable record of what the pipeline spends. Deliberately carries no
// subject id: three stages have no candidate at all, and a column two-thirds
// populated is one nothing can be attributed from.
export const llmUsage = pgTable(
  "llm_usage",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    stage: llmCallStageEnum("stage").notNull(),
    // The model that served the call, never the constant that requested it:
    // under dynamic routing those differ, and attributing cost to the requested
    // slug attributes it to a name nothing was billed against.
    modelId: text("model_id").notNull(),
    providerSlug: text("provider_slug"),
    promptTokens: integer("prompt_tokens").notNull(),
    completionTokens: integer("completion_tokens").notNull(),
    // Null and zero are different answers: null is a vendor reporting no cache
    // accounting at all, zero is one reporting a miss. A stage re-sending a
    // byte-identical rubric must tell those apart before trusting the cache.
    cachedPromptTokens: integer("cached_prompt_tokens"),
    cacheWriteTokens: integer("cache_write_tokens"),
    // Nano-USD as an integer, because a float cannot sum money and micro-USD
    // rounds the cheapest stage toward zero. Null when the vendor reports no
    // cost, which is not the same fact as a free call.
    costNanoUsd: bigint("cost_nano_usd", { mode: "number" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("llm_usage_stage_created_idx").on(table.stage, table.createdAt),
  ],
);
```

**The nullable columns are load-bearing.** `cachedPromptTokens: null` means the provider reports no cache accounting; `0` means it reports a miss. Collapsing them to `0` makes a provider that never reports caching indistinguishable from one that is caching nothing — and telling those apart is most of why this table exists.

**`costNanoUsd` is `bigint`, not a float or a numeric.** Money that will be summed cannot be a float, and micro-USD rounds the commit-summary stage — $0.0034 per candidate — toward zero.

**There is no `candidateProfileId`.** Query understanding, query embedding, and candidate rerank have no candidate at all, so the column would be null on roughly a third of rows, and threading it through six call sites to populate something that untrustworthy is worse than not having it. Time-window and stage grouping answer the per-candidate question at this scale. This is the same discipline PR 06 applied when it dropped the `quantization` column rather than store a false audit signal.

### OpenRouter already reports everything

> An earlier draft of `10` planned to record `usage` by setting a request field, and listed `cache_discount` among the fields to store. **Both are wrong.** `usage: { include: true }` is deprecated and has no effect — OpenRouter returns full accounting on every response already: `usage.cost` (in credits, 1:1 with USD), `usage.cost_details.upstream_inference_cost`, `usage.prompt_tokens_details.{cached_tokens, cache_write_tokens}`, and `usage.completion_tokens_details.reasoning_tokens`. So no request change and **no local price table**, which is the important part: a hard-coded price table goes stale, and this series has already been bitten by stale model pricing twice. `cache_discount` appears in prose and on `GET /api/v1/generation` but has no documented position in the completion `usage` schema, so recording it would be exactly the false audit signal PR 06 rejected. `cache_write_tokens` is schema-documented and reconciles the same way.

`src/lib/helpers/ai/read-openrouter-usage.ts` narrows this defensively, because the OpenAI SDK's `CompletionUsage` type does not model `cost`, `cost_details`, or `cache_write_tokens` — the same reason `readServingProvider` already reads `provider` off a bare `object`.

```ts
/** Read OpenRouter's usage block, including the fields the OpenAI SDK does not type. */
export function readOpenRouterUsage(usage: unknown): OpenRouterUsage;
```

The credits-to-nano-USD conversion lives here so it is testable, and returns `null` rather than `NaN` when `cost` is absent or non-finite.

### Where the write happens

Inside `createStructuredCompletion`, **once per HTTP attempt rather than once per successful call**. Schema-retry attempts and truncated responses are billed, and they are precisely the failure mode that costs most — a stage retrying three times against a large rubric is the expensive case, and recording only successes would hide it.

`recordLlmUsage` lives in `src/server/observability/record-llm-usage.ts`, a new peer of `src/server/cache/` and `src/server/streaming/`. It is infrastructure rather than business logic, so it is not a service; it writes to the database, so it does not belong in `src/server/ai/` beside the vendor clients. It carries **no `import "server-only"`** — the Hono server and the Inngest workers must be able to reach it.

The insert is `await`ed inside a swallowing `try`/`catch`. Awaited, because a floating promise in a Bun worker or a Next route can be killed before it flushes. Swallowing, because a ledger is an observation, and a search that fails because the observation failed is strictly worse than an unobserved search — the same argument `search-intent-cache.ts` already makes for the cache.

### What the result type loses

`StructuredCompletionResult` currently returns `promptTokens` and `cachedPromptTokens`. Once the ledger records them at the source, those fields exist only to be propagated and discarded, so they go — and the propagation chain goes with them:

- `StructuredCompletionInput` gains a required `stage: LlmCallStage`, so no call site can be metered as the wrong thing.
- `StructuredCompletionResult` becomes `{ data, servingModel, servingProvider, attemptCount }`.
- `ClaimAdjudicationOutcome` is **deleted**; `adjudicateClaim` returns `AdjudicatedVerdict` directly. A two-field wrapper whose second field no longer exists is a wrapper.
- The activity and workflow drop both token fields and both accumulators.

**`attemptCount` is added in the same edit.** It is `attempt + 1` on the success return — one field, no behavior change — and it answers a genuine operational question this repo cannot currently ask: how often does a given model fail its own schema? `10c` depends on it, because `claimAdjudicationSchema`'s refinement silently repairs an uncited verdict through a correction turn, which makes a model that only cites *after being told* look identical to one that cited first time.

### Voyage

> `10` assumed the Voyage calls could not be metered. **They report usage too** — both `POST /v1/embeddings` and `POST /v1/rerank` return `usage.total_tokens`. No local token counting is needed.

All three functions record. `completionTokens` is `0` — embedding and reranking generate nothing. `costNanoUsd` is `null`, not `0`: Voyage reports no cost, and writing `0` would assert the free tier as a fact the response confirmed rather than a belief about our account.

`rerankDocuments` gains `stage` on its input, because its two call sites mean genuinely different things — `CandidateRerank` in `rerank-candidates.ts`, `ClaimRerank` in the per-assertion pass in `load-claim-verdicts.ts`, and conflating them would hide that a single search can make four reranker calls. `embedDocuments` and `embedQuery` take no stage parameter: each function *is* its stage, and a parameter with one possible value is noise.

---

## Rate limiting and caching

> `10` says "`src/server/redis.ts` exports an ioredis singleton with **zero call sites**. `rate-limiter-flexible` is installed and **never imported**. Both get their first real use here." **All three claims are false.** `redis.ts` is imported by `src/server/cache/search-intent-cache.ts`, `src/app/dashboard/actions.ts`, and `src/env.ts`; `rate-limiter-flexible` backs the resume-upload limiter in `actions.ts` today. `10` also files the rate-limit helpers under `server/lib/helpers/rate-limit/*` — the wrong home, because search is a Next route handler and the Hono server never serves it.

### The search rate limit

Search has no limit today, and every accepted search is a paid parse plus one to four paid reranker calls. The limiter is constructed in the route file's `Constants` section and consumed in the handler, mirroring `src/app/dashboard/actions.ts` exactly, down to the `RateLimiterMemory` insurance limiter — so a Redis outage degrades to per-instance counting rather than blocking every search, and local development needs no Redis at all.

`SEARCH_RATE_LIMIT` is 60 per `SEARCH_RATE_LIMIT_WINDOW_SECONDS` (3,600). A recruiter working a shortlist iterates hard and the intent cache makes repeats nearly free, so the limit sits above real use and below a loop.

**The budget is consumed as the first statement inside `runSearchStream`'s `try`, and the error is thrown, not returned.** The existing catch already turns any `AppError` into a `SearchStreamEvent.Failed` frame carrying `error.message`, which the terminal renders as an error line — so a spent budget needs no new frame type and no new copy. Returning a 429 instead would be worse than useless: `use-event-stream.ts` renders a non-2xx as "The stream could not be opened (429)", which shows a recruiter a status code.

Only `RateLimiterRes` is a rate limit. A Redis failure must rethrow, or an outage reads to the user as though they had searched too much.

### The query embedding cache

The intent parse is cached; the embedding beside it is recomputed every search. `src/server/cache/query-embedding-cache.ts` mirrors `search-intent-cache.ts` structurally — same hashed key, same swallow-and-return-null failure mode.

**Keyed on `intent.semanticQuery`, not the raw query.** That is what `retrieveCandidates` actually embeds, so it is the only key that can be correct; it also means two differently-worded queries that parse to the same phrase share one vector, and dropping a filter chip never touches `semanticQuery`, so it stays free. `VOYAGE_QUERY_MODEL` and `CHUNK_EMBEDDING_DIMENSIONS` sit inside the digest for the reason the intent cache puts the rubric version there: changing either must produce a dead key space rather than stale hits, and **a vector from the wrong embedding space does not error — it silently returns garbage rankings.**

Stored as base64 of a `Float32Array`: 5,462 characters against roughly 20 KB for `JSON.stringify` of 1,024 doubles. No fidelity is lost that matters, because `profile_chunk.embedding` is a pgvector column and float32 is already the precision of record on the other side of the comparison. Reads reject any buffer whose length is not `CHUNK_EMBEDDING_DIMENSIONS * 4`, which is the counterpart of the intent cache re-validating against its schema.

The TTL matches the intent cache at 86,400 seconds. Both entries are written on the same miss, and a split lifetime means a search paying for half a cached pair.

**This forces a service change, and the right one.** `redis.ts` is `server-only`, so the cache cannot be composed inside `retrieveCandidates` without making `services/search/` unimportable from Hono and Inngest — the constraint PR 07 established. So `RetrieveCandidatesInput` gains `queryEmbedding` and the `embedQuery` call moves into the route. `retrieveCandidates` becomes purely a database service, and the route becomes the single place both caches compose, which is what its own comment already says the boundary is.

### Full search results stay uncached

Unchanged from `10`, and still right. The corpus grows as candidates are ingested, and a stale result set hides new candidates — a failure that looks like "we have no candidates" and is nearly impossible to diagnose from the outside.

### The global vendor concurrency cap already exists

> `10` asks for "global Voyage and OpenRouter concurrency caps, so a backfill cannot starve live search of quota." **This shipped with the workflows.** All five Inngest functions set a global `concurrency` limit of 5, and `verify-profile-claims.ts` documents it in exactly those terms.

The realized ceiling on background vendor pressure is 15 concurrent OpenRouter calls and 5 concurrent Voyage embeddings; adjudication is sequential *within* a run. Live search competes against that with one embedding and one to four reranker calls, now bounded per recruiter.

**A Redis semaphore in `src/server/ai/` is rejected outright.** `structured-completion.ts` and `voyage.ts` are imported transitively by every service, and services are imported by the Hono server and the workers. Importing `server-only` Redis there would break both. Inngest's concurrency is the one place a cross-process cap can live without that cost.

---

## The contradiction review queue

Every `Contradicted` verdict gets reviewed by hand until the false-positive rate is measured and low. It is the verdict with real human cost, and at this scale the review is tractable.

> `10` says "PR 08 logs every contradiction-penalty application specifically to make this queue easy to build." **It does not.** `compute-composite-score.ts` computes the capped penalty with no logging and `score-candidates.ts` has none either. PR 08 committed to it and the commitment is **withdrawn here rather than honoured**, because it was the wrong mechanism: `compute-composite-score.ts` is a pure function bundled to the client and must stay that way, and a log line saying "this person had N contradicted claims" is a strictly worse copy of a `claim_evidence` row that already exists, is already indexed by `claim_evidence_verdict_idx`, and carries the rationale, the confidence, the citations, and the exact evidence snapshot the model read.

`findContradictedVerdicts` reads that row. `findClaimVerdicts` was considered and does not fit — it is scoped to one `userId`, capped at a display limit, and sorted for a candidate reading their own dashboard, while the review queue is cross-candidate, uncapped, and needs `modelId` and `providerSlug` so false positives can be segmented by the provider that served them. Bending a dashboard read into an ops read would produce neither.

`evidenceVersion` is a required input rather than a default, so a review after a rubric bump examines the generation it means to.

The consumer is a script, not a page. An internal review page needs a role concept the app does not have; a runbook SQL string is a four-table join that breaks silently the day a column is renamed, where a Drizzle service fails `bun run typecheck` instead — and that checkability is the entire argument.

---

## Runbooks

### Re-embed after a model or chunking change

1. Bump `CHUNK_EMBEDDING_VERSION` in `src/lib/constants/chunks.ts`.
2. Backfill new-version chunks alongside the existing ones — `profile_chunk_source_idx` is unique on `(chunkType, sourceId, embeddingVersion)`, so the two generations coexist.
3. Compare golden-set metrics between versions (`10b`).
4. Flip the active version constant.
5. Delete the old version after a soak period.

No downtime, and rollback is a constant change. **A switch within the general voyage-4 family may need none of this** — the shared embedding space means existing vectors stay queryable by another family member. Note that `VOYAGE_INDEX_MODEL` and `VOYAGE_QUERY_MODEL` are currently the same string, so the index/query split `05` described was never actually taken.

### Re-adjudicate after a rubric change

1. Bump `CLAIM_EVIDENCE_VERSION` in `src/lib/constants/verification.ts`.
2. Backfill via bounded-concurrency Inngest fan-out. There is no batch discount to plan around — OpenRouter's `:batch` variants cost *more* (`01`).
3. **Diff verdicts against the previous version.** Any claim moving to `Contradicted` gets human review via `bun run ops:contradictions` before the new version goes live. This is the change most likely to harm someone.
4. Flip the active version.

> `10` names these constants `embeddingVersion` and `evidenceVersion`. Those are the *column* names; the constants are `CHUNK_EMBEDDING_VERSION` and `CLAIM_EVIDENCE_VERSION`.

### GitHub rate-limit exhaustion

Symptom: ingestion stalls, `syncStatus` stuck on `syncing`.

> `10` says to check the ETag hit rate first. **There are no ETags.** `02` reversed from REST to GraphQL because `GET /repos/.../commits` returns no `stats`, and GraphQL responses carry no `etag` header — so there is no free-304 resync path and none to diagnose.

Check GraphQL point consumption and the adaptive batch-halving path in `workers/activities/github/sync-repository-commits.ts`. Resync is bounded by `pushedAt` plus a backdated `since` window, and by the day-keyed Inngest dedup id plus the `singleton` guard from `02`.

### Ingestion appears to succeed but nothing is verified

The Inngest serve handler swallows thrown errors for retry semantics, so a workflow failing on every retry is visible **only** in the Inngest dashboard's failed-run view. After the Sentry removal above there is no second place to look. Check the dashboard first, then the `llm_usage` ledger — a stage that made no calls at all wrote no rows, which localizes the failure faster than reading logs.

---

## Files added / changed

| Path | Change |
|---|---|
| `next.config.ts` | Sentry wrapper removed |
| `src/env.ts` | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` removed |
| `.env.example`, `.gitignore` | Sentry entries removed |
| `src/server/db/schema.ts` | `llmUsage`, `llmCallStageEnum` |
| `src/lib/enums/ai.ts` | `LlmCallStage` |
| `src/lib/types/ai.ts` | `OpenRouterUsage`, `LlmUsageRecord`; `stage` on input, `attemptCount` on result |
| `src/lib/helpers/ai/read-openrouter-usage.ts` | **new** |
| `src/server/observability/record-llm-usage.ts` | **new** |
| `src/server/ai/structured-completion.ts` | Records usage; `readCachedPromptTokens` deleted |
| `src/server/ai/voyage.ts` | Usage recorded on all three calls; `stage` on rerank input |
| `src/server/services/{resume,claims,chunks,verification,search}/*` | Six call sites gain `stage` |
| `src/lib/types/claims.ts` | `ClaimAdjudicationOutcome` **deleted**; `ContradictedVerdictReview` added |
| `workers/{activities,workflows}/verification/*` | Token propagation removed |
| `src/lib/constants/search.ts` | `SEARCH_RATE_LIMIT`, `SEARCH_RATE_LIMIT_WINDOW_SECONDS`, query-embedding cache prefix and TTL |
| `src/lib/errors/search.ts` | **new** — `SearchRateLimitError` |
| `src/server/cache/query-embedding-cache.ts` | **new** |
| `src/server/cache/to-cache-key.ts` | **new** — shared hashed-key derivation |
| `src/server/cache/search-intent-cache.ts` | Adopts the shared key helper |
| `src/server/services/search/retrieve-candidates.ts` | Takes `queryEmbedding`; no longer embeds |
| `src/app/api/search/stream/route.ts` | Rate limit, embedding cache composition, `userId` threading |
| `src/server/services/verification/find-contradicted-verdicts.ts` | **new** |
| `scripts/ops/list-contradicted-verdicts.ts` | **new** |
| `package.json` | `ops:contradictions` |
| `tests/unit/ai/read-openrouter-usage.test.ts` | **new** |

The second cache made the hashed-key derivation duplicate, so it was extracted to
`to-cache-key.ts` and both callers adopted it. The digest inputs are unchanged —
`[...parts, normalizedValue]` in the same order — so entries written before the
refactor still hit.

No test was added for the contradiction-penalty cap: `compute-composite-score.test.ts`
already pins it against `SEARCH_CONTRADICTION_PENALTY_CAP` with ten contradicted
claims, and a second case would be duplication.

`tests/setup.ts` stays a no-op: no test imports the vendor clients, the recorder, or the caches, so no infra mock is needed. `scripts/check.sh` already exports a placeholder `DATABASE_URL`, so the new `db/client` import path survives a credential-free build.

> Confirm before running — `CLAUDE.md` forbids agents removing packages or touching migrations. The user runs `bun remove @sentry/nextjs @sentry/bun @inngest/middleware-sentry`, then `bun run db:generate` and `bun run db:migrate` for `llm_usage`.

---

## Key decisions

**The ledger is a table, not a log line.** Once Sentry is gone it is the only durable sink in the project, and the questions it exists to answer — "is the rubric prefix actually caching?", "what did a candidate really cost against the $0.25 estimate?" — are aggregate SQL over a window, not grep over a stdout nothing retained. Cardinality is roughly 40 rows per candidate, on a code path already writing to Postgres.

**Usage is recorded per attempt, not per success.** Retries and truncations are billed, and a stage failing its schema three times against a large rubric is the expensive case. Recording only successes would hide exactly the spend worth finding.

**No local price table.** OpenRouter returns realized `cost` on every response. A hard-coded table would be one more thing that silently goes stale, and this series has already corrected model pricing twice.

**Null and zero are kept distinct on every cache and cost column.** A provider that reports no cache accounting and one that reports a miss are different facts, and only one of them means "fix the prefix."

**The rate limit throws an `AppError` rather than returning a 429.** The stream's existing catch renders any `AppError` as an error line; a status code would reach the recruiter as "(429)".

**The contradiction queue reads `claim_evidence` instead of a log.** PR 08's logging promise is withdrawn: the row already exists and carries strictly more than the log line would, and the function that would have logged is pure and client-bundled.

**Sentry is removed rather than wired.** It reported into nothing, and removing it makes the absence of error reporting legible instead of apparently solved.

---

## Rejected alternatives

- **A Redis semaphore for global vendor concurrency.** Rejected: `src/server/ai/` is imported transitively by every service, and `server-only` Redis there breaks the Hono server and the workers. Inngest's per-function `concurrency` already provides a cross-process cap.
- **`candidateProfileId` on `llm_usage`.** Rejected: null for a third of rows, and a column that untrustworthy is worse than its absence.
- **Structured JSON logging instead of a table.** Rejected: nothing aggregates stdout, so the aggregate questions stay unanswerable.
- **Keeping `promptTokens` on `StructuredCompletionResult`.** Rejected: once the ledger records at the source, the field is dead plumbing through four files.
- **An internal review page for contradictions.** Rejected: needs a role concept the app does not have, for a queue currently a handful of rows. Revisit when the queue outgrows a terminal.
- **Caching full search results.** Rejected, unchanged from `10`: staleness hides newly-ingested candidates.

---

## Verification

1. `bun run check` passes after the Sentry removal, and again after the ledger lands.
2. Run one search; confirm an `llm_usage` row for `query_understanding` with non-zero `prompt_tokens` and non-null `cost_nano_usd`.
3. Adjudicate a profile twice. Confirm `select sum(cached_prompt_tokens), sum(prompt_tokens) from llm_usage where stage = 'claim_adjudication'` shows **non-zero cached tokens on the second run**. This is the ~$0.024-per-candidate claim from `10`, checkable for the first time. A flat zero means the rubric prefix is not byte-identical — look for an interpolated timestamp or a reordered JSON key.
4. Force a schema-validation retry; confirm **two** `llm_usage` rows for one logical call.
5. Run the same search twice; confirm the second hits both the intent cache and the query-embedding cache and is measurably faster.
6. Stop Redis and search. Confirm the search still succeeds — insurance limiter, swallowing caches — rather than failing.
7. Exceed `SEARCH_RATE_LIMIT`; confirm a clean in-stream error line, **not a 500 and not a raw "(429)"**.
8. `bun run ops:contradictions` lists every contradicted verdict with its rationale, citations, serving model, and provider.
9. Confirm no `Sentry` identifier remains: `grep -rn "Sentry\|SENTRY" src server workers next.config.ts .env.example` returns nothing.

---

## Open questions

- **What reports errors now?** Nothing, and after this PR that is visible rather than disguised. The Inngest dashboard covers workflow failures; server actions and route handlers have no reporting at all. Worth choosing deliberately — the previous state was three unused packages, which is not an answer.
- **Is 60 searches per hour the right ceiling?** Set by judgement, not measurement. The ledger makes the actual distribution visible within a week of real use; revisit then rather than now.
- **Should `llm_usage` have a retention policy?** Not at 20k rows per 500 candidates. It becomes a real question at a scale this project is not near, and adding a sweep before then is speculative.
- **Does the rubric prefix actually cache?** The entire reason verification item 3 exists. Nothing in these docs answers it — measurement does, and until this PR lands there is no way to ask.
