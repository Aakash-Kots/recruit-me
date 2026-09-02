# 07 — Search Retrieval

## Goal

Turn recruiter prose into a ranked shortlist of ~50 candidates: understand the query, run vector and full-text retrieval in parallel, fuse the results, and aggregate to candidate level.

This is the **recall** stage. Its job is to not miss anyone. Precision is PR 08's job.

## Depends on

`05-embedding-pipeline.md`.

---

## Stage 0 — query understanding

Recruiter prose mixes three different things that need different handling:

> "Senior backend engineer, Go or Rust, who has actually shipped distributed systems in production — not just side projects. Bay Area or remote."

- **Hard filters** — languages, location. These are constraints, not preferences. A Java-only candidate is not a worse match; they are not a match.
- **Semantic intent** — "distributed systems at scale." This is what gets embedded.
- **Claims to verify** — "actually shipped… not just side projects." This is the verification hook, and it is the part a keyword search cannot express at all.

Parse into a `SearchIntent` with structured outputs:

```ts
const completion = await createStructuredCompletion({
  model: MODEL_QUERY_UNDERSTANDING,
  schema: searchIntentSchema,
  schemaName: "search_intent",
  reasoningEffort: ReasoningEffort.Low,
  messages: buildQueryUnderstandingMessages(rawQuery),
});
```

> An earlier draft of this document wrote `reasoning: { effort: "low" }`. That was wrong: PR 01 shipped a `reasoningEffort` field taking the `ReasoningEffort` enum, and `createStructuredCompletion` builds the `reasoning` object itself. A string literal would also violate the enums-everywhere rule.

`ReasoningEffort.Low` — this is a small, well-specified parse on the user-facing latency path. It is the one stage where latency beats depth.

The rubric lives in `src/lib/helpers/search/build-query-understanding-messages.ts`, matching the shipped precedent of `build-claim-adjudication-messages.ts`: file-local constants joined into one artifact, emitted as the leading system turn so the provider caches it. The recruiter's text is wrapped in a `<recruiter-query>` delimiter — unlike a resume, this is arbitrary text a stranger typed whose parse becomes SQL filters.

`searchIntentSchema` lives in `src/lib/schemas.ts`, with the type derived via `z.infer`. Roughly:

```text
SearchIntent {
  semanticQuery: string            // what to embed
  languages: string[]              // normalized, hard filter
  minYearsExperience: number | null
  locations: string[]
  claimsToVerify: string[]         // drives PR 08's evidence lookup
  softSignals: string[]            // preferences, not constraints
}
```

Two rules the rubric must enforce:

**Never invent a hard filter.** If the recruiter did not mention location, `locations` is empty. An inferred filter silently removes matching candidates and the recruiter has no way to see why — the worst class of search bug, because it is invisible.

**Normalize language names against the same alias map** used in PRs 03, 04, and 06. `Golang` typed by a recruiter must match `Go` stored from GitHub.

Cache the parse in Redis keyed on a normalized query hash. Recruiter queries repeat heavily — the same search gets re-run across pagination, filter tweaks, and sessions.

> An earlier draft said `src/server/redis.ts` had zero call sites and that this PR should add cache helpers to it. Both were wrong. The resume-upload rate limiter in `src/app/dashboard/actions.ts` already uses it, and `redis.ts` carries `import "server-only"` — which throws at import time outside `react-server`. A service importing it would make the whole `services/search/` tree unimportable from the Hono server and the Inngest workers, breaking the framework-agnostic rule. The cache therefore lives in **`src/server/cache/search-intent-cache.ts`**, a Next-only module, and `redis.ts` is untouched.

The key is `sha256(promptVersion ∥ modelId ∥ normalizedQuery)`. Hashed, because recruiter free text routinely names a person and a readable key would turn Redis into an unmanaged log of who was searched for. The prompt version and model are *inside* the digest, so editing the rubric produces a dead key space rather than stale hits.

**Degradation matters more than the cache does.** `redis.ts` sets `enableOfflineQueue: false`, so an unreachable Redis rejects on the first command — a cache read *will* throw in local development. Both helpers swallow it: a search that fails because its optimization is down is worse than a slow one. Entries are re-validated against the schema on read, since one written before a schema change would otherwise flow on as a wrong shape TypeScript believes is a `SearchIntent`.

**Show the parse in the UI.** Rendering the interpreted filters as editable chips (PR 09) is what turns a misparse from an inexplicable empty result into something the recruiter can see and fix.

---

## Stage 1 — hybrid recall

Two retrieval paths over the same `profile_chunk.content`, run in parallel.

### Why both

Dense retrieval understands meaning and misses literals. Sparse retrieval matches literals and misses meaning. Recruiter queries need both in the same sentence.

| Query fragment | Dense | Sparse |
|---|---|---|
| "distributed systems at scale" | ✅ matches "microservices", "sharding", "high throughput" | ❌ only exact tokens |
| "gRPC" | ⚠️ blurs toward "REST", "API", "protobuf" | ✅ exact |
| "worked at Stripe" | ⚠️ drifts to "fintech", "payments" | ✅ exact |
| "k8s" | ⚠️ may or may not associate with Kubernetes | ✅ exact, if the alias map handles it |

A recruiter who types `gRPC` means gRPC. Dense retrieval will cheerfully return candidates who have never touched it, and the recruiter has no way to tell that the system substituted its own judgement for their query. Sparse retrieval is what keeps the system honest about literals.

### Vector path

PR 05's doc promised `embedQuery`; it was never written. This PR adds it beside `embedDocuments`, with `input_type: query` and a `VOYAGE_QUERY_MODEL` constant pinned to the index model — a stored vector and a query vector are only comparable inside one embedding space, and a mismatch does not error, it silently returns garbage rankings.

```ts
const distance = cosineDistance(profileChunk.embedding, queryEmbedding);

const rows = await dbRead.transaction(async (transaction) => {
  await transaction.execute(sql.raw(`SET LOCAL hnsw.ef_search = ${SEARCH_HNSW_EF_SEARCH}`));
  if (isIterativeScanEnabled) {
    await transaction.execute(sql.raw(`SET LOCAL hnsw.iterative_scan = relaxed_order`));
  }

  return transaction
    .select({
      id: profileChunk.id,
      candidateProfileId: profileChunk.candidateProfileId,
      chunkType: profileChunk.chunkType,
      score: sql<number>`1 - (${distance})`,
    })
    .from(profileChunk)
    .innerJoin(candidateProfile, eq(profileChunk.candidateProfileId, candidateProfile.id))
    .where(and(...buildHardFilters(intent)))
    .orderBy(distance)
    .limit(SEARCH_CHUNK_CANDIDATE_LIMIT);
});
```

> An earlier draft ordered by `desc(similarity)` where `similarity = 1 - cosineDistance(...)`. **That defeats the index.** Postgres matches an HNSW index only on the raw ordering operator ascending; wrapping it in `1 - x` and reversing makes the expression opaque to the planner, which then sequentially scans every chunk and sorts. Order by the distance ascending — the same ranking — and select the similarity separately, for humans reading debug output. Confirmed with `EXPLAIN`: the corrected query plans as `Index Scan using profile_chunk_embedding_idx` with **no Sort node**.

`SET LOCAL` cannot be parameterised (`= $1` is a syntax error), so the value is interpolated from a module constant. `LOCAL` is not optional either: the app runs on the Supabase transaction pooler, and a bare `SET` would persist on a backend pgbouncer then hands to an unrelated request.

Hard filters resolve against the columns denormalized onto the chunk in PR 05 (`languages`, `occurredAt`) plus a join to `candidateProfile` for `isSearchable = true`. That last condition is not optional — a candidate who has not opted in must never appear, and it belongs in the query rather than in a post-filter where it can be forgotten.

**Use Drizzle's `arrayOverlaps`, not a hand-written `&&`.** Interpolating a JS array into a `sql` template flattens it into one parameter per element, so a `::text[]` cast lands on a bare string and Postgres rejects it with `malformed array literal`. This was measured, not reasoned about: the hand-written form failed on the first real query carrying a language filter. An empty `languages` must emit no filter at all — `x && ARRAY[]::text[]` is false for every row.

**Two filters are parsed but deliberately not applied.** `candidate_profile.years_experience` and `.location` have no writer anywhere in the app, so every row is NULL and either filter would return nobody — reading as a retrieval bug rather than as missing data. They are surfaced in the UI under "parsed but not applied", which is this document's own rule about invisible filters applied to its own filter list.

**The filtered-ANN problem.** HNSW walks a graph built over *all* vectors. With a restrictive filter, the walk spends its budget on rows that the filter then discards, and can return far fewer than `limit` — silently. There is no error; results are just quietly incomplete.

Three mitigations, in order of preference:

1. **`hnsw.iterative_scan`** (pgvector 0.8+) — the index keeps scanning until enough rows survive the filter. Set `SET LOCAL hnsw.iterative_scan = relaxed_order` inside the query transaction. This is why PR 01 asks you to record the extension version.
2. **Raise `hnsw.ef_search`** — widens the search, trading latency for recall.
3. **Over-fetch and post-filter** — the crude fallback if the extension is older.

### Full-text path

```ts
const tsQuery = sql`replace(plainto_tsquery('english', ${intent.semanticQuery})::text, '&', '|')::tsquery`;
const rank = sql<number>`ts_rank(${CONTENT_TS_VECTOR}, ${tsQuery})`;
```

> An earlier draft used `websearch_to_tsquery` unmodified. **That silently disables the sparse path.** Both `websearch_to_tsquery` and `plainto_tsquery` join lexemes with AND, so a phrase-length `semanticQuery` requires a chunk to contain *every* word. Measured against the real corpus, that returned **zero rows for four of six realistic queries** — collapsing the hybrid back to pure vector with no error and nothing to point at. Exactly the class of failure this document warns about two sections earlier.

The fix is to OR the terms. This is the recall stage: `ts_rank` still ranks by how many terms hit, RRF reads only position, and precision is PR 08's job. Measured on the same six queries, OR returned 8/2/9/7/10/1 rows where AND returned 8/0/0/0/0/1.

`plainto_tsquery` rather than `websearch_to_tsquery` as the base, which reverses the earlier draft's reasoning for a concrete cause: `plainto_tsquery` discards operator syntax entirely, so a stray `-term` cannot become a negation that OR-ing would invert into "match everything except". The lost capability — quoted phrases — is worth less here than the lost footgun. A query of only stop words yields an empty tsquery, which casts cleanly and matches nothing rather than throwing.

The GIN index from PR 05 must use the identical `to_tsvector('english', content)` expression, or Postgres will not use it and the query will sequentially scan every chunk. Build it once as a module constant and reuse it in both `WHERE` and `ORDER BY` so the two cannot drift. Verified with `EXPLAIN` under `enable_seqscan = off`: `Bitmap Index Scan on profile_chunk_content_fts_idx`.

---

## Stage 2 — Reciprocal Rank Fusion

```text
score(chunk) = Σ  1 / (k + rank_in_list)     k = 60
             lists
```

RRF reads **only ranks**, never raw scores. That is the whole point.

Cosine similarity lands in roughly 0.3–0.9 with a distribution that depends on the corpus. `ts_rank` is unbounded and depends on document length and term frequency. They are not comparable, and any attempt to normalize them into a weighted blend needs constants that will silently rot as the corpus grows — a slow-motion failure where search quality degrades and nothing points at the cause.

RRF sidesteps this entirely. `k = 60` is the standard value from the original paper and is not sensitive enough to be worth tuning before there is a golden set (PR 10) to tune against.

```ts
/** Fuse ranked lists by reciprocal rank; ignores incomparable raw scores. */
export function fuseByReciprocalRank(lists: RankedChunk[][]): FusedChunk[] {
  const scores = new Map<string, number>();
  for (const list of lists) {
    list.forEach((chunk, index) => {
      const current = scores.get(chunk.id) ?? 0;
      scores.set(chunk.id, current + 1 / (RRF_K + index + 1));
    });
  }
  // ...sort descending
}
```

A chunk that ranks well in both lists outscores one that ranks brilliantly in a single list — which is exactly the desired behaviour, since agreement between two independent retrieval methods is real evidence of relevance.

---

## Stage 3 — aggregate to candidates

Retrieval returns chunks; recruiters hire people. Collapse chunks to candidates:

```text
candidateScore = maxChunkScore + bonus(distinctChunkTypesMatched)
```

**Max, not sum.** Summing rewards volume: a candidate with 40 commit-cluster chunks would beat a better-matched candidate with 3, purely because they commit more. Max asks "what is this person's best evidence for this query," which is the right question.

**The bonus is for distinct chunk *types*, and it is capped.** A candidate matching on both a resume experience *and* a repo summary is genuinely stronger evidence than one matching twice within the same source — it means the claim and the code agree. Keep the bonus small; it is a tiebreak, not a second ranking signal.

Retain the top chunks per candidate. PR 08's reranker needs actual text to work with, and PR 09 needs them to show the recruiter which parts of a profile matched.

Output: ~50 candidates with fused scores and their matching chunks.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/lib/schemas.ts` | `searchIntentSchema` |
| `src/lib/types/search.ts` | **new** — `RankedChunk`, `FusedChunk`, `CandidateMatch` |
| `src/lib/helpers/search/fuse-by-reciprocal-rank.ts` | **new** — pure, unit-testable |
| `src/server/services/search/understand-query.ts` | **new** |
| `src/server/services/search/retrieve-candidates.ts` | **new** |
| `src/server/services/search/helpers.ts` | **new** — filters and both retrieval paths |
| `src/server/cache/search-intent-cache.ts` | **new** — Next-only, so `redis.ts` stays out of the service tree |
| `src/lib/constants/search.ts` | **new** — `SEARCH_RRF_K`, limits, cache TTLs |
| `src/lib/helpers/search/aggregate-chunks-to-candidates.ts` | **new** — pure, unit-testable |
| `src/lib/helpers/search/build-query-understanding-messages.ts` | **new** — the rubric |
| `src/lib/helpers/chunks/to-chunk-type.ts` | **new** — chunk types now flow *out* of the DB |
| `src/server/ai/voyage.ts` | `embedQuery`, which PR 05 promised but never wrote |
| `src/lib/constants/chunks.ts` | `VOYAGE_QUERY_MODEL`, `CHUNK_TYPE_LABELS` |
| `src/app/dashboard/search/` | **new** — the recall harness page (see below) |
| `src/server/services/candidate-profile/{set,find}-profile-searchability.ts` | **new** — the opt-in this PR discovered was missing |

RRF is a pure function over ranked lists, so it belongs in `src/lib/helpers/search/` and is directly unit-testable with no database. Per `.claude/rules/testing.md`, it is legitimately exported because production code imports it — not merely because a test wants it. The same argument puts candidate aggregation there: verification item 8 below is a unit test in disguise, and burying the arithmetic in a service would make that test need a database.

`10-evaluation-and-ops.md` lists the RRF test in *its* file table. It ships here anyway. Deferring it means PRs 07, 08, and 09 all build on untested ranking arithmetic whose failure mode is "results are subtly wrong" — invisible without a test, and invisible without a golden set.

---

## The recall harness

`/dashboard/search` ships in this PR so the pipeline is exercisable now rather than after PR 09. It is a **harness, not the product UI**: a query box, the parsed intent rendered read-only, and a plain list of people with their matching chunk snippets.

It deliberately carries **no verdict badges, no evidence drawer, no score breakdown, and no editable intent chips**. That is not a shortcut — PR 08 has not produced verdicts or composite scores yet, so there is literally nothing to badge and nothing to break down. PR 09 owns their design.

Two things the harness does carry, because they are what makes it a diagnostic:

- **Languages are shown in their stored, normalized form** (`go`, `cpp`), not prettified. That is the exact string the filter matches on, and the gap between what the recruiter typed and what got matched is the failure this page exists to expose.
- **Per-path hit counts.** `8 vector hits · 0 full-text hits` is what turned the AND-versus-OR bug above from invisible into obvious.

State lives in the URL rather than in a server action: a search is a read, PR 09 mandates URL state anyway, and it makes the cache check a browser reload. The tradeoff is that recruiter prose lands in the URL bar and request logs — acceptable for an internal harness, and worth PR 09 revisiting with a POST-then-redirect.

**The page needed an opt-in toggle to work at all.** `candidateProfile.isSearchable` defaults to `false` and nothing in the shipped app ever wrote it, so every retrieval query correctly returned nobody. A "Appear in recruiter search" switch on the dashboard closes that gap; without it the whole PR is unverifiable.

---

## Key decisions

**Hybrid, not pure vector.** Recruiters type literals and mean them.

**RRF, not weighted blending.** No incomparable-scale problem, no constants to rot.

**Max chunk score, not sum.** Prevents volume from masquerading as relevance.

**Cache the intent parse, not the results.** The parse is deterministic given the query; results change as candidates are ingested. Caching results would show recruiters a stale corpus.

**Any-term, not all-terms, on the sparse path.** Measured: AND semantics returned nothing for four of six realistic queries, which silently reduced the hybrid to pure vector. Recall is this stage's job.

**A searcher currently sees themselves in their own results.** Deliberate and temporary, so a corpus holding one profile returns anything at all during dogfooding. `01-foundations.md` and `09-search-ui.md` both asked for this to be settled before the query was written; it is now settled in writing, with the reversal — `ne(candidateProfile.userId, viewerUserId)` — named in a comment at the exact place it belongs. **Remove it before anyone outside the team searches.**

**`minYearsExperience` and `locations` are parsed but not applied.** No profile records either field, so filtering on them would return nobody and read as a retrieval bug. Shown in the UI as unapplied rather than acting invisibly.

**No `src/lib/errors/search.ts`.** Every failure already has a typed `AppError`: `StructuredCompletionError`, `VoyageRequestError`, and a Redis outage that is deliberately not an error. An error class that only wraps another one is the "no simple wrapper functions" rule wearing a different hat. PR 08 can create the file when it needs `SearchRerankError`.

---

## Rejected alternatives

- **Pure vector search.** Rejected: fails on exact tokens. See the table above.
- **Weighted score blending instead of RRF.** Rejected: incomparable scales, corpus-dependent constants, silent decay.
- **Skipping query understanding and embedding raw recruiter prose.** Rejected: hard filters would become soft, so "must know Go" would return Java developers who are otherwise similar — and the recruiter would have no way to enforce the constraint.
- **A `tsvector` generated column instead of an expression index.** Slightly faster reads, but a stored column must be kept in sync on every write and duplicates the content. Revisit if FTS latency ever shows up in profiling.
- **Filtering after retrieval instead of pushing filters into the query.** Rejected: guarantees under-return, and risks leaking non-opted-in candidates.

---

## Verification

Items marked ✅ were run against the live corpus (22 embedded chunks, pgvector 0.8.2) while building this PR.

1. Parse 20 realistic recruiter queries; confirm hard filters match human judgement and nothing is invented. *(Partial: a handful checked by hand, all clean — notably "senior" never became a fabricated `minYearsExperience`.)*
2. ✅ Alias normalization end to end. `"TS and React frontend engineer"` → `languages: ["typescript", "react"]`; `"python and machine learning engineer"` → `["python"]`. The `k8s → kubernetes` case is the same code path.
3. ✅ The sparse path contributes. It returned 8 and 4 hits on the two queries above — and returned **0 on every phrase-length query** before the AND→OR fix, which is how that bug was found.
4. ✅ The dense path contributes: 8 and 6 vector hits, including chunks the sparse path missed.
5. Restrictive filter with a full result set — iterative scan is **on** (`isIterativeScanEnabled: true`, pgvector 0.8.2 confirmed). Brute-force recall comparison needs a corpus this size cannot support; deferred to PR 10, which already owns the `enable_indexscan = off` comparison.
6. `isSearchable = false` never appears. The condition is in both queries and visible in the plan as `Filter: is_searchable`; the end-to-end toggle check is still worth doing by hand.
7. ✅ `explain analyze` both paths. At 22 rows Postgres correctly prefers a sequential scan, so this was run under `enable_seqscan = off` to prove the *expressions match the indexes*: vector plans as `Index Scan using profile_chunk_embedding_idx` **with no Sort node**, full-text as `Bitmap Index Scan on profile_chunk_content_fts_idx`.
8. ✅ 40 weak chunks do not outrank 3 strong ones — `tests/unit/search/aggregate-chunks-to-candidates.test.ts`.
9. Second identical query hits the Redis intent cache — reload the same URL and confirm the card reads `cached`.
10. Stop Redis and search again: results must still return, the card must read `parsed`, and the console must show one `[redis] Unreachable…` line and nothing more.

---

## Open questions

- ~~**Does a searcher see themselves in their own results?**~~ **Resolved: yes, temporarily.** See Key decisions. Reverse before anyone outside the team searches.
- **Is `k = 60` right for this corpus?** Standard, but untested here. Tune against the golden set in PR 10 or leave it alone.
- **Chunk-level language filtering is stricter than "is a Go developer".** `languages` lives on the chunk, so filtering on `go` means retrieval only ever sees a candidate's Go-tagged chunks — their best semantic match in a TypeScript repo is invisible. That is correct for *evidence* recall and it is why PR 05 denormalized the column, but the semantic is worth stating plainly: "must know Go" currently means "has at least one Go-tagged chunk matching this query." The follow-up, if it proves too tight, is two-stage: filter candidates by any-chunk-language, then retrieve across all their chunks.
- **Should the sparse path get its own query string?** It now receives `semanticQuery`, which is written for embedding. A literal-oriented variant (technology names and proper nouns only) might serve it better than a phrase does. Needs measurement.
- **Should chunk types be weighted in fusion?** A `resume_experience` match may deserve more weight than a `commit_cluster` match, or less — a commit cluster is arguably harder evidence since it is derived from actual work. Needs measurement, not intuition.
- **How should hard filters degrade when they return nothing?** Zero results for an over-constrained query is a bad experience. Relaxing filters automatically is worse — it silently ignores what the recruiter asked for. Probable answer: return empty, name the binding constraint, and offer a one-click relax.
- **Synonym expansion for the sparse path?** A curated map (`k8s → Kubernetes`, `RN → React Native`) would help, but these lists rot and over-expansion hurts precision.
