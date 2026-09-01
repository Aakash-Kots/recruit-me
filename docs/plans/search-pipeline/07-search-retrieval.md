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
const intent = await createStructuredCompletion({
  model: MODEL_QUERY_UNDERSTANDING,
  schema: searchIntentSchema,
  schemaName: "search_intent",
  reasoning: { effort: "low" },
  messages: [
    { role: "system", content: QUERY_UNDERSTANDING_RUBRIC },
    { role: "user", content: rawQuery },
  ],
});
```

`effort: "low"` — this is a small, well-specified parse on the user-facing latency path. It is the one stage where latency beats depth.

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

Cache the parse in Redis keyed on a normalized query hash. Recruiter queries repeat heavily — the same search gets re-run across pagination, filter tweaks, and sessions. `src/server/redis.ts` exists with an ioredis singleton and currently has **zero call sites**; this is its first consumer.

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

```ts
const queryEmbedding = await embedQuery(intent.semanticQuery);

const vectorHits = await dbRead
  .select({
    id: profileChunk.id,
    candidateProfileId: profileChunk.candidateProfileId,
    similarity: sql<number>`1 - (${cosineDistance(profileChunk.embedding, queryEmbedding)})`,
  })
  .from(profileChunk)
  .where(and(...buildHardFilters(intent)))
  .orderBy((t) => desc(t.similarity))
  .limit(CHUNK_CANDIDATE_LIMIT);
```

Hard filters resolve against the columns denormalized onto the chunk in PR 05 (`languages`, `occurredAt`) plus a join to `candidateProfile` for `isSearchable = true`. That last condition is not optional — a candidate who has not opted in must never appear, and it belongs in the query rather than in a post-filter where it can be forgotten.

**The filtered-ANN problem.** HNSW walks a graph built over *all* vectors. With a restrictive filter, the walk spends its budget on rows that the filter then discards, and can return far fewer than `limit` — silently. There is no error; results are just quietly incomplete.

Three mitigations, in order of preference:

1. **`hnsw.iterative_scan`** (pgvector 0.8+) — the index keeps scanning until enough rows survive the filter. Set `SET LOCAL hnsw.iterative_scan = relaxed_order` inside the query transaction. This is why PR 01 asks you to record the extension version.
2. **Raise `hnsw.ef_search`** — widens the search, trading latency for recall.
3. **Over-fetch and post-filter** — the crude fallback if the extension is older.

### Full-text path

```ts
const ftsHits = await dbRead
  .select({
    id: profileChunk.id,
    candidateProfileId: profileChunk.candidateProfileId,
    rank: sql<number>`ts_rank(to_tsvector('english', ${profileChunk.content}), websearch_to_tsquery('english', ${intent.semanticQuery}))`,
  })
  .from(profileChunk)
  .where(and(
    sql`to_tsvector('english', ${profileChunk.content}) @@ websearch_to_tsquery('english', ${intent.semanticQuery})`,
    ...buildHardFilters(intent),
  ))
  .orderBy((t) => desc(t.rank))
  .limit(CHUNK_CANDIDATE_LIMIT);
```

`websearch_to_tsquery` over `plainto_tsquery` — it accepts quoted phrases and `or`, which is closer to how recruiters actually type. It also never throws on malformed input, unlike `to_tsquery`.

The GIN index from PR 05 must use the identical `to_tsvector('english', content)` expression, or Postgres will not use it and the query will sequentially scan every chunk.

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
| `src/server/services/search/helpers.ts` | **new** — filter building |
| `src/server/redis.ts` | first consumer; add namespaced cache helpers |
| `src/lib/constants/search.ts` | **new** — `RRF_K`, limits, cache TTLs |

RRF is a pure function over ranked lists, so it belongs in `src/lib/helpers/search/` and is directly unit-testable with no database. Per `.claude/rules/testing.md`, it is legitimately exported because production code imports it — not merely because a test wants it.

---

## Key decisions

**Hybrid, not pure vector.** Recruiters type literals and mean them.

**RRF, not weighted blending.** No incomparable-scale problem, no constants to rot.

**Max chunk score, not sum.** Prevents volume from masquerading as relevance.

**Cache the intent parse, not the results.** The parse is deterministic given the query; results change as candidates are ingested. Caching results would show recruiters a stale corpus.

---

## Rejected alternatives

- **Pure vector search.** Rejected: fails on exact tokens. See the table above.
- **Weighted score blending instead of RRF.** Rejected: incomparable scales, corpus-dependent constants, silent decay.
- **Skipping query understanding and embedding raw recruiter prose.** Rejected: hard filters would become soft, so "must know Go" would return Java developers who are otherwise similar — and the recruiter would have no way to enforce the constraint.
- **A `tsvector` generated column instead of an expression index.** Slightly faster reads, but a stored column must be kept in sync on every write and duplicates the content. Revisit if FTS latency ever shows up in profiling.
- **Filtering after retrieval instead of pushing filters into the query.** Rejected: guarantees under-return, and risks leaking non-opted-in candidates.

---

## Verification

1. Parse 20 realistic recruiter queries; confirm hard filters match human judgement and nothing is invented.
2. Query "k8s" and confirm Kubernetes candidates return — validates alias normalization end to end.
3. Query "gRPC" and confirm results actually mention gRPC rather than generic API work — validates that the sparse path is contributing.
4. Query "distributed systems" against a candidate whose text says only "microservices at scale" and confirm they return — validates the dense path.
5. Apply a restrictive filter (a rare language) and confirm the vector path still returns a full result set — validates the iterative-scan mitigation. Compare against a brute-force exact scan to measure real recall.
6. Confirm a candidate with `isSearchable = false` never appears under any query.
7. `explain analyze` both paths; confirm HNSW and GIN indexes are both used.
8. Confirm a candidate with 40 matching chunks does not outrank a better-matched candidate with 3.
9. Confirm the second identical query hits the Redis intent cache.

---

## Open questions

- **Is `k = 60` right for this corpus?** Standard, but untested here. Tune against the golden set in PR 10 or leave it alone.
- **Should chunk types be weighted in fusion?** A `resume_experience` match may deserve more weight than a `commit_cluster` match, or less — a commit cluster is arguably harder evidence since it is derived from actual work. Needs measurement, not intuition.
- **How should hard filters degrade when they return nothing?** Zero results for an over-constrained query is a bad experience. Relaxing filters automatically is worse — it silently ignores what the recruiter asked for. Probable answer: return empty, name the binding constraint, and offer a one-click relax.
- **Synonym expansion for the sparse path?** A curated map (`k8s → Kubernetes`, `RN → React Native`) would help, but these lists rot and over-expansion hurts precision.
