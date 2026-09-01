# 05 — Embedding Pipeline

## Goal

Turn everything embeddable about a candidate into `profile_chunk` rows with Voyage embeddings, indexed for fast approximate nearest-neighbour search.

This builds **Seam 1** of the extensibility contract. Every future data source joins search by producing chunks.

## Depends on

`01-foundations.md` (pgvector enabled, Voyage client), `02-github-ingestion.md`, `03-resume-ingestion.md`.

> **Blocked** until the `vector` extension is enabled in the Supabase dashboard. See PR 01.

---

## Model selection

Verified against Voyage's documentation. **Re-verify before implementing** — this lineup moves fast, and embedding dimension is baked into the column type, so a wrong choice means a full re-embed.

| Model | Dims (default / options) | Context | Use |
|---|---|---|---|
| `voyage-4-large` | 1024 / 256, 512, 2048 | 32,000 | Highest quality general-purpose |
| `voyage-4` | 1024 / 256, 512, 2048 | 32,000 | Balanced |
| `voyage-4-lite` | 1024 / 256, 512, 2048 | 32,000 | Cost/latency optimized |
| `voyage-code-4` | 1024 / 256, 512, 2048 | 32,000 | Code retrieval |

### The shared embedding space changes the design

The voyage-4 general models — `voyage-4-large`, `voyage-4`, `voyage-4-lite`, `voyage-4-nano` — **share a compatible embedding space**. Vectors from one can be compared against vectors from another. Voyage calls this asymmetric retrieval and documents it explicitly: index with `voyage-4-large`, query with `voyage-4-lite`.

This is worth exploiting rather than ignoring:

- **Index with `voyage-4-large`.** Indexing is offline, batched, and happens once per chunk. Quality is worth more than cost here.
- **Query with `voyage-4-lite`.** Query embedding is on the user-facing latency path and happens on every search.

The important part is that this is **tunable after the fact**. If query quality disappoints, switch the query model to `voyage-4` or `voyage-4-large` — no re-embed, no migration, just a constant change. That is a rare thing to get for free and it materially de-risks the model choice.

**Start with `voyage-4-large` for indexing and `voyage-4` for queries.** Move the query model to `-lite` once there is a golden query set (PR 10) to measure the quality cost against, rather than guessing.

### `voyage-code-4` is a separate vector space — do not mix it in

Voyage documents the shared space for the general 4-series models. It does **not** document `voyage-code-4` as compatible with them.

Treat that silence as incompatibility. Mixing vectors from different spaces in one column does not error — it silently returns garbage rankings, which is far worse than a crash because nothing tells you it is happening.

So: **one model family in v1**, general only. Since v1 ingests no diffs (PR 02), the "code-ish" content is commit messages, repo names, descriptions, and topics — natural language that general models handle well. `voyage-code-4` earns its place when diffs land in Phase 2, and at that point it needs either a separate column, a partial index filtered on `embeddingModel`, or a separate table. The `embeddingModel` column below exists so that day is a backfill and not a migration.

---

## Schema changes

### Enums

`schema.ts`:

```ts
export const chunkTypeEnum = pgEnum("chunk_type", [
  "resume_experience",
  "resume_summary",
  "repo_summary",
  "commit_cluster",
  "claim_statement",
]);
```

`src/lib/enums/chunks.ts`:

```ts
/** What a profile chunk was derived from. New sources add a value here. */
export enum ChunkType {
  ResumeExperience = "resume_experience",
  ResumeSummary = "resume_summary",
  RepoSummary = "repo_summary",
  CommitCluster = "commit_cluster",
  ClaimStatement = "claim_statement",
}
```

### Table

```ts
export const profileChunk = pgTable(
  "profile_chunk",
  {
    id: text("id").primaryKey(),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    chunkType: chunkTypeEnum("chunk_type").notNull(),
    sourceId: text("source_id").notNull(),
    content: text("content").notNull(),
    embedding: vector("embedding", { dimensions: 1024 }),
    embeddingModel: text("embedding_model").notNull(),
    embeddingVersion: integer("embedding_version").notNull(),
    occurredAt: timestamp("occurred_at"),
    languages: text("languages").array().notNull().default([]),
    tokenCount: integer("token_count").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("profile_chunk_embedding_idx").using(
      "hnsw",
      table.embedding.op("vector_cosine_ops"),
    ),
    index("profile_chunk_content_fts_idx").using(
      "gin",
      sql`to_tsvector('english', ${table.content})`,
    ),
    index("profile_chunk_candidate_idx").on(table.candidateProfileId),
    uniqueIndex("profile_chunk_source_idx").on(
      table.chunkType,
      table.sourceId,
      table.embeddingVersion,
    ),
  ],
);
```

Design notes:

**`embedding` is nullable.** A chunk row is written first and embedded asynchronously. Nullable makes "needs embedding" a simple `where isNull(embedding)` query and lets embedding failures retry without losing the chunk text.

**`sourceId` is plain `text` with no FK.** Deliberate: it points at rows in different tables depending on `chunkType`, which is exactly what makes the seam extensible. The tradeoff is no referential integrity, so cascade deletes must be handled explicitly — when a repo is deleted, its chunks must be deleted too. Write that cleanup into the ingestion workflows rather than assuming the database will do it.

**`occurredAt` and `languages` are denormalized onto the chunk.** This is the single most important performance decision in the PR. Recruiter queries combine similarity with hard filters, and a filter that requires joining three tables cannot be pushed into the ANN scan. Denormalized here, filter and vector search resolve in one statement.

**The FTS GIN index lives here too**, over the same `content`. PR 07 needs both retrieval paths over identical text — indexing them separately would mean the two paths could disagree about what exists.

**`embeddingModel` + `embeddingVersion` ship on day one.** Cheap now, and they are what turn a future model change into a background backfill instead of a migration with downtime. The unique index includes `embeddingVersion` so a new version can be built alongside the old one and cut over atomically.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `profile_chunk`, `chunkTypeEnum` |
| `src/lib/enums/chunks.ts` | **new** |
| `src/server/ai/voyage.ts` | `embedDocuments`, `embedQuery` |
| `src/server/services/chunks/` | **new** — `build-chunks.ts`, `embed-chunks.ts`, `helpers.ts` |
| `workers/workflows/chunks/embed-profile.ts` | **new** |
| `workers/activities/chunks/*.ts` | **new** |
| `src/lib/constants/chunks.ts` | **new** — model names, dimensions, batch size, cluster window |

---

## Chunking strategy

Chunk boundaries determine what can be retrieved. Too large and a match on one sentence drags in unrelated content that dilutes the embedding; too small and there is no context to match against.

| `chunkType` | One chunk per | Content |
|---|---|---|
| `resume_experience` | Experience row | Title, company, dates, full description |
| `resume_summary` | Resume | Headline plus skills, as a single profile-level chunk |
| `repo_summary` | Non-excluded repo | Name, description, topics, language mix, activity window |
| `commit_cluster` | Repo × time window | Aggregated commit messages for one repo in one window |
| `claim_statement` | Verifiable claim | The claim statement itself |

**Commit clustering is the one that needs care.** One chunk per commit is wrong in both directions: `fix typo` carries no signal and would pollute the index, while a candidate with 20,000 commits would generate 20,000 chunks and dominate every search purely by volume.

Cluster by repository and time window (a quarter is a reasonable default) and synthesize a chunk that reads like a description of the work:

```text
Sustained backend work on `acme/payments-gateway` (Go, PostgreSQL) — Q1 2023.
142 commits across 38 files. Recurring themes: idempotency keys for retry-safe
settlement, Stripe webhook verification, connection pool tuning.
```

Synthesizing that summary costs an LLM call per cluster. **It is worth it, and this is not a stage to economize on.** Raw concatenated commit messages embed poorly — they are terse, repetitive, and full of ticket IDs and boilerplate prefixes, so the resulting vector describes a coding *style* more than a body of work. The synthesized summary is what makes a commit cluster retrievable by what it accomplished.

It runs as concurrency-controlled Inngest fan-out. OpenRouter's `:batch` variants are priced *higher* than standard endpoints, so there is no batch discount here; bound the concurrency instead, so a backfill cannot exhaust provider quota that live ingestion needs.

Only `exclusionReason IS NULL` commits and non-fork repos contribute. Anti-gaming filters from PR 02 must apply to chunking as well as to evidence, or excluded work leaks back in through retrieval.

Every chunk stays well inside the 32,000-token context, so truncation is not a concern.

---

## Embedding

Voyage has no official TypeScript SDK. Call the REST API with `fetch` from `src/server/ai/voyage.ts`.

Two things the client must get right:

**`input_type` matters.** Voyage distinguishes `document` from `query`. Embedding a query as a document measurably degrades retrieval. Expose two functions — `embedDocuments` and `embedQuery` — so a caller cannot get it wrong by passing a flag.

**Batch, and handle partial failure.** Embed in batches, and on a batch failure retry individual items rather than failing the whole batch — one oversized chunk should not block the other 127.

```text
workers/workflows/chunks/embed-profile.ts     id: "chunks-embed-profile"
  step.run("build-chunks")          → upsert rows, embedding null
  step.run("summarize-clusters")    → LLM fan-out, bounded concurrency
  step.run("embed-pending")         → batched, retry individually on failure
  step.run("prune-orphans")         → delete chunks whose source row is gone
```

`prune-orphans` exists because `sourceId` has no FK. Without it, deleted repos leave chunks that keep matching searches forever.

---

## Re-embedding

Bump `embeddingVersion` and backfill. Because the unique index includes the version, new-version chunks coexist with old ones; queries filter to the active version, and the cutover is a constant change. Delete the old version once traffic is confirmed healthy.

For a model change *within* the general voyage-4 family this may not even be necessary — the shared embedding space means an existing index remains queryable by a different family member. Re-embedding is only strictly required when moving to a genuinely different space, such as `voyage-code-4`.

---

## Index tuning

HNSW over ivfflat: better recall/speed tradeoff, and no need to rebuild as data grows. Start with pgvector's defaults (`m = 16`, `ef_construction = 64`) and tune only against the golden query set from PR 10 — tuning ANN parameters without a recall measurement is superstition.

Query-time recall is governed by `hnsw.ef_search`. Raising it improves recall at the cost of latency; this is the main knob for the filtered-ANN problem discussed in PR 07.

`halfvec` (2-byte floats) roughly halves index size at negligible recall cost and is worth evaluating once the index no longer fits comfortably in memory. Not needed at launch scale.

---

## Key decisions

**One vector column, one embedding space.** Mixing spaces fails silently. See above.

**Index with a large model, query with a small one.** The shared embedding space makes this free, and it puts quality where it is permanent and speed where it is felt.

**Denormalize filters onto the chunk.** Filter pushdown into the ANN scan is the difference between a fast query and a slow one.

**Cluster commits rather than embedding each one.** Prevents both noise and volume-based dominance.

---

## Rejected alternatives

- **One chunk per candidate.** Rejected: a single vector cannot represent someone who does both ML and frontend work; it averages into a centroid that matches neither query well.
- **One chunk per commit.** Rejected: noise and volume dominance. See above.
- **Fixed-size sliding-window chunking with overlap.** The generic RAG default. Rejected because our content already has natural semantic boundaries — an experience, a repo, a quarter of work. Sliding windows would cut across them arbitrarily and produce chunks that start mid-sentence in one job and end mid-sentence in the next.
- **Storing embeddings in Redis.** Rejected: loses the join with relational filters, which is the entire reason pgvector was chosen.

---

## Verification

1. Confirm `bun run db:generate` emits the `vector(1024)` column and the HNSW index; fails loudly if the extension is not enabled.
2. Embed a known candidate; confirm chunk counts per type are sane and no chunk is empty or truncated.
3. `explain analyze` a filtered similarity query; confirm the HNSW index is used and the language filter is pushed into the scan, not applied afterward.
4. Query with a paraphrase that shares no keywords with a chunk ("distributed systems" against a chunk saying "microservices at scale") and confirm it retrieves — this is what dense retrieval is for.
5. Confirm an excluded fork produces no chunks.
6. Confirm a candidate with 20,000 commits produces bounded cluster chunks, not thousands.
7. Delete a repo; confirm `prune-orphans` removes its chunks.
8. Embed the same query with `voyage-4-large` and `voyage-4-lite`; confirm both retrieve the same top results from a `voyage-4-large`-indexed corpus — this validates the shared-space assumption that the design rests on. **If it fails, the index/query split must be abandoned and both sides pinned to one model.**

---

## Open questions

- **Re-verify the Voyage model lineup, dimensions, and pricing before implementing.** Confirmed at time of writing; this changes often.
- **Is 1024 the right dimension?** 2048 may improve recall enough to justify double the index size; 512 may lose nothing at half. Matryoshka truncation means this is measurable without re-embedding — worth an experiment against the golden set.
- ~~Does the LLM-synthesized commit-cluster summary justify its cost?~~ **Resolved: keep it.** Summary quality feeds directly into the embedding, and a weak summary degrades retrieval for every query touching that candidate's work — it is not a cost line to trim. Still worth A/B-ing against raw concatenation in `10` to quantify the gain, but the default is synthesis.
- **Should `claim_statement` chunks exist at all?** They partly duplicate `resume_experience` chunks and may cause the same candidate to occupy several top slots for one query. Depends on how well the aggregation in PR 07 dedupes.
