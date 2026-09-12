# Search & Verification Pipeline

Design docs for recruiter-facing natural-language search over candidate profiles, where results rank not only by semantic similarity to the query but by **whether the candidate's resume claims are corroborated by their actual GitHub history**.

A recruiter should be able to ask:

> "Senior backend engineer who has actually shipped Go services in production, not just tutorials"

and get results where *actually* is a computed, evidence-backed property with a citation trail — not a keyword match.

These are design documents. No application code ships with them. Each numbered file describes one future PR.

---

## The core idea

> **Claim verification is an ingestion-time property of a candidate, not a query-time computation.**

Everything else follows from this.

When a candidate connects GitHub and uploads a resume, we:

1. Extract **atomic claims** from the resume — "led Go microservices at Acme, 2022–2024"
2. Gather the GitHub **evidence** bearing on each claim using plain SQL
3. Have a model **adjudicate** a verdict, once, and store it

At query time we only *select* which already-verified claims are relevant to this query and fold their verdicts into the score.

Three consequences, and they are the reason the product is feasible at all:

- **Cost is `O(candidates)`, not `O(candidates × queries)`.** Verifying at query time would mean re-adjudicating the same resume every time anyone searches.
- **Search stays fast.** A recruiter will not wait on a chain of LLM calls. Query-time work is vector math, a rerank, and one small synthesis call.
- **Failures are free.** The expensive reasoning happens inside a durable Inngest job, where a retry costs nothing and nobody is watching a spinner.

---

## Data flow

```text
INGESTION  (per candidate, once, then incrementally)

  connect GitHub ──► ingest repos, languages, commits ──┐
                                                        ├──► gather evidence ──► adjudicate ──► claim_evidence
  upload resume  ──► parse to structured experience ────┘         (SQL)           (LLM)          (verdicts)
                                │
                                └──────────────► extract claims ──► profile_claim
                                                     (LLM)

                     everything embeddable ──► chunk ──► embed ──► profile_chunk
                                                        (Voyage)   (pgvector)

QUERY  (per search, ~sub-second target)

  recruiter prose
        │
        ▼
  Stage 0  understand ........ LLM → SearchIntent (filters + claims to verify)
        ▼
  Stage 1  recall ............ vector ANN ║ full-text search    (both, in parallel)
        ▼
  Stage 2  fuse .............. Reciprocal Rank Fusion → ~50 candidates
        ▼
  Stage 3  rerank ............ Voyage rerank-2.5 → ~15 candidates
        ▼
  Stage 4  score ............. lookup precomputed verdicts + composite score
        ▼
  Stage 5  explain ........... score breakdown + cited evidence rows
```

The expensive, slow, careful work is on the top half. The bottom half is mostly arithmetic.

---

## The extensibility contract

This is what makes the pipeline extensible, and it is the part to preserve when adding data sources later (demo captures in Phase 2, LinkedIn, Stack Overflow, conference talks).

**There are exactly two seams. Search knows about these two and nothing else.**

### Seam 1 — everything embeddable becomes a `profile_chunk`

```text
resume experience  ─┐
repo summary       ─┤
commit cluster     ─┼──►  profile_chunk { candidateId, chunkType, sourceId, content, embedding }
demo transcript    ─┤
conference talk    ─┘
```

A new source adds a `chunkType` enum value and a function that turns its rows into chunk text. Retrieval code does not change.

### Seam 2 — everything verifiable becomes a `profile_claim` + `claim_evidence`

```text
resume claim   ─┐
LinkedIn title ─┼──►  profile_claim ──►  claim_evidence { verdict, confidence, evidenceRowIds }
portfolio copy ─┘          ▲
                           │
              evidence gatherers (one per source, plain SQL)
```

A new *evidence* source adds a gatherer. A new *claim* source adds an extractor. The adjudication prompt, the verdict enum, and the scoring model do not change.

**The rule:** if you find yourself adding a `if (source === "github")` branch inside retrieval or ranking, the abstraction has leaked. Push it back behind one of the two seams.

---

## Decision log

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Vector store | pgvector in the existing Supabase Postgres | Pinecone / Qdrant / Weaviate | Recruiter queries always combine similarity with hard relational filters (languages, years, availability). One datastore means one SQL statement. A separate vector DB means either duplicating filter metadata into it or a two-phase fetch, plus a sync job that can drift. We are nowhere near the scale where a dedicated ANN engine pays for that. |
| Embeddings | Voyage AI | OpenAI, Cohere | Voyage ships a code-specialized model for when we ingest diffs, *and* a first-party reranker, so one vendor covers retrieval and reranking. The voyage-4 series' shared embedding space is a real operational win (see PR 05). Also: 200M free tokens per model, which makes the entire vector layer $0 at MVP scale. Retained after the OpenRouter migration because OpenRouter does not serve embeddings or reranking. |
| LLM access | OpenRouter for every call | Anthropic or OpenAI SDK directly | Open-weight models now sit within benchmark range of frontier models at a fraction of the price, and the field ships a new frontier-grade release roughly monthly. Routing through a gateway makes model choice a constant rather than an integration — which is also what makes the bake-off in PR 10 cheap enough to actually run. No vendor SDK is imported by our servers. |
| Default models | Kimi K3 (heavy) / GLM-5.3-Flash (volume) | A single model everywhere | The pipeline's stages differ enormously in difficulty. Adjudication gates the product's credibility; query understanding is a small parse on the latency path. One model for both would either overpay on the cheap stages or underperform on the hard one. |
| Structured output | Validate-and-retry wrapper | Trusting `strict: true` | Enforcement varies by endpoint, and a provider that treats schemas as guidance corrupts claims or verdicts with no error. Three layers: routing (`require_parameters`), provider (`strict`), ours (Zod + bounded retry). |
| Verification timing | Ingestion time, precomputed | Query time, on demand | `O(candidates)` vs `O(candidates × queries)`. See "The core idea". |
| Retrieval | Hybrid vector + full-text | Pure vector | Embeddings blur exact tokens. A recruiter who types `gRPC` or `Kubernetes` or a specific employer means that literal string, and dense retrieval will happily return "similar" things that are not it. |
| Fusion | Reciprocal Rank Fusion | Weighted score blend | Cosine distance and `ts_rank` are not on comparable scales and their distributions shift with corpus size. RRF only reads *ranks*, so it needs no per-corpus tuning and cannot be broken by a scale change. |
| Rerank | Cross-encoder before any LLM call | LLM-based reranking of the top 50 | A cross-encoder gives most of the precision gain at a fraction of the cost and latency, and it costs zero LLM tokens. Spending LLM tokens on candidates a reranker would have dropped is pure waste. |

---

## Fairness constraint

Called out here because it is a product-defining constraint, not an implementation detail, and every downstream doc depends on it:

> **`Unsupported` must never be read as "lying."**

Absent evidence is the *overwhelmingly common* case. Most professional software work happens in private repositories that we will never see. A senior engineer with fifteen years at large companies may have a near-empty public GitHub.

The scoring model therefore treats `Unsupported` as **neutral** — it neither helps nor hurts. Penalty is reserved exclusively for `Contradicted`, which requires positive evidence *against* a claim, not merely the absence of evidence for it.

Getting this backwards would build a system that systematically ranks down exactly the senior candidates it exists to surface, while ranking up junior developers with time to maintain public side projects. That is not a tuning bug; it is the product failing at its purpose.

See `06-claim-verification.md` for how the verdict enum enforces this, and `08-ranking-and-explanation.md` for how the scoring model does.

---

## PR index

| # | Doc | Goal | Depends on |
|---|---|---|---|
| 01 | [`01-foundations.md`](./01-foundations.md) | pgvector enabled, candidate profile, AI clients, typed Inngest | — |
| 02 | [`02-github-ingestion.md`](./02-github-ingestion.md) | Repos, languages, commits ingested with anti-gaming filters | 01 |
| 03 | [`03-resume-ingestion.md`](./03-resume-ingestion.md) | Resume uploaded, stored, parsed to structured experience | 01 |
| 04 | [`04-claim-extraction.md`](./04-claim-extraction.md) | Resume prose decomposed into atomic, checkable claims | 03 |
| 05 | [`05-embedding-pipeline.md`](./05-embedding-pipeline.md) | Chunks embedded and HNSW-indexed | 01, 02, 03 |
| 06 | [`06-claim-verification.md`](./06-claim-verification.md) | Evidence gathered, verdicts adjudicated and stored | 02, 04 |
| 07 | [`07-search-retrieval.md`](./07-search-retrieval.md) | Query understanding, hybrid recall, RRF fusion | 05 |
| 08 | [`08-ranking-and-explanation.md`](./08-ranking-and-explanation.md) | Rerank, composite scoring, evidence citations | 06, 07 |
| 09 | [`09-search-ui.md`](./09-search-ui.md) | Recruiter search page with evidence drill-down | 08 |
| 10a | [`10a-operations-and-instrumentation.md`](./10a-operations-and-instrumentation.md) | Usage ledger, rate limiting, caching, contradiction review, runbooks | 09 |
| 10b | [`10b-evaluation-harness.md`](./10b-evaluation-harness.md) | Golden queries, per-stage metrics, brute-force recall | 09 |
| 10c | [`10c-model-bakeoff.md`](./10c-model-bakeoff.md) | Citation and calibration gates across candidate models | 06, 10a |

PRs 02 and 03 are independent of each other and can run in parallel. So can 05 and 06 once their inputs land, and so can 10a and 10b.

The original `10-evaluation-and-ops.md` was split into the three above. It was the only doc never revised after its dependencies shipped, so a dozen of its premises had gone stale — each correction is recorded in place in the doc that replaced it.

---

## Glossary

| Term | Meaning |
|---|---|
| **Chunk** | A unit of text that gets embedded — one resume experience, one repo summary, one commit cluster. Rows in `profile_chunk`. |
| **Claim** | An atomic, checkable assertion extracted from a resume. "Used Go professionally between 2022 and 2024." Rows in `profile_claim`. |
| **Evidence** | Objective facts pulled from ingested data by SQL, never invented by a model. Language byte counts, commit counts in a date range. |
| **Verdict** | The adjudicated relationship between a claim and its evidence. One of `Corroborated`, `PartiallyCorroborated`, `Unsupported`, `Contradicted`, `NotVerifiable`. |
| **Dossier** | The bundle of a candidate's claims plus gathered evidence, assembled for one adjudication call. |
| **RRF** | Reciprocal Rank Fusion. Combines ranked lists via `Σ 1/(k + rank)`, ignoring raw scores. |
| **Cross-encoder** | A reranking model that reads query and document *together*, rather than embedding each separately. Far more accurate, far too slow to run over a whole corpus — hence its use only on the top ~50. |
| **Bi-encoder** | The ordinary embedding model. Encodes query and document independently, which is what makes precomputed ANN search possible. |

---

## Repo conventions these docs assume

Every doc follows the rules in `CLAUDE.md` and `.claude/rules/`. The ones that shape the design most:

- **Never hand-write migrations.** All schema changes go in `src/server/db/schema.ts`; the user runs `bun run db:generate`. This is why pgvector extension enablement is a manual dashboard step (PR 01) rather than SQL in a migration.
- **DB enums are declared twice** — a `pgEnum` in `schema.ts` and a matching TS enum in `src/lib/enums/<domain>.ts`, with identical string values, edited in the same change.
- **`src/lib/` is bundled to the client.** No SDK or infra client ever goes there. OpenRouter and Voyage clients live in `src/server/`.
- **All LLM calls go through OpenRouter**, with per-stage model IDs in `src/lib/constants/models.ts` and one shared provider-preferences constant. No vendor SDK is imported anywhere. The one exception is `@anthropic-ai/claude-agent-sdk` under `sandbox-daemon/`, which runs the candidate's own Claude subscription inside their E2B sandbox — OpenRouter has no equivalent, and nothing it touches leaves that process.
- **Services throw typed errors** and are framework-agnostic — no `getUser()`, no Zod, no `import "server-only"`, so the Hono server and Inngest workers can import them.
- **Workflows orchestrate; activities do I/O.** All external calls live in `workers/activities/<domain>/*.ts` and are invoked inside `step.run(...)`.
