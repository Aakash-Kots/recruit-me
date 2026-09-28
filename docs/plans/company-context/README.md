# Company context: plan series

This series lets a workspace bring in what it knows about itself. That means handbooks, engineering docs, PRDs, roadmaps and the engineering blog now, and Linear, Jira, Notion and GitHub later. We use it to:

- ground the recruiter copilot;
- draft briefs and suggest roles;
- grade candidates against how this company actually works.

Written 2026-09-28 against main `7c1b2bb`. Linear parent: **AAK-20**. Each PR has its own doc. Where a PR doc and this README disagree, the PR doc wins.

## Why

Today the only company fact any prompt sees is `organization.name`, in the copilot system turn (`src/lib/helpers/copilot/build-copilot-messages.ts`). The `organization` table has no description or website, and nothing ingests, chunks or searches workspace documents.

We don't brute-force the whole dump into every prompt. **The expensive understanding happens once, when a document arrives.** At question time we only select context that is already processed.

## The three layers

| Layer | What it holds | Table | How prompts get it |
|---|---|---|---|
| 1. Brief | A 1–2k-token distilled summary: what the company does, stage, stack, values, hiring bar, team shape | `company_brief`, one versioned row per org, generated from layer 2 and editable by a human | Always included, as a byte-stable block in the copilot system turn |
| 2. Facts | Typed claims (team, product, tech, initiative, value, hiring bar, comp band, open role, person, engineering practice, AI policy), each citing chunks | `company_fact` + `company_fact_citation` | Copilot tools and SQL recipes, filtered by kind or subject |
| 3. Chunks | Every chunk of every document | `company_chunk`, with an embedding and FTS | Hybrid search, per task |

**Why three layers:**
- **The brief** is needed by almost every prompt, so it must not depend on search, which will sometimes miss it.
- **Facts** support reasoning over structure. For example: "the roadmap says ML platform, the team has 0 ML engineers". Vector search can't find a gap like that.
- **Chunks** are for specifics, such as their payments architecture when judging a system-design answer.

**Role context packs** sit on top of the three layers. A pack is computed once per role and reused by every candidate evaluation for it, so nothing is searched per candidate.

## Decisions

| Topic | Decision |
|---|---|
| Where the UI lives | A **Company context** settings tab (Sources, then Facts and Brief sub-pages in 04), plus an **optional full-screen onboarding step** at `/org/onboarding/<slug>/company-context`, right after workspace creation. It sits outside `[orgSlug]` because that layout forces the sidebar shell, and it always exits to the workspace overview. Both surfaces render one shared component, so each later source kind appears in both at once. |
| Which facts feed downstream | **Only `accepted` and `pinned`** facts feed the brief, role packs and evals. `proposed` facts are visible only to copilot tools, labelled unreviewed. |
| Evals | **Only eval-relevant context** goes in: engineering practices for code quality and engineering process, AI policy for AI collaboration. It is never the whole brief. If nothing clears the relevance floor, no block is injected and the prompt is byte-identical to today's. **No eval prompt-version bump.** A separate `EVAL_COMPANY_STANDARDS_VERSION` and a "standards changed" re-run offer cover it, so existing runs aren't marked stale. |
| Brief edits | Human edits win. Once a human has edited the brief, a regeneration becomes a *suggested* version shown as a diff, never an overwrite. |
| Citations | Mandatory wherever context influences a decision. They use the `K:<chunkId>` evidence key, which the copilot and evals share. In evals, `K:` keys go in a separate `standards` field, never in `citations`, so a judgement can't be backed by a style guide alone. `K:` keys are stripped from any candidate-facing text, such as drafted brief bodies. |
| Untrusted input | Uploaded and synced content is data, never instructions. It is delimited with `quoteUntrustedText` / `escapeTagDelimiters`, as the evals already do. |
| Org scoping in HNSW | `SET LOCAL hnsw.iterative_scan = relaxed_order` + `ef_search`, as `runVectorRetrieval` already does, plus the org filter inside the query. |
| Embeddings | Voyage `voyage-4-large`, 1024 dims, the same as `profile_chunk`, reusing `src/server/ai/voyage.ts`. |
| Parsing | MD/TXT passthrough. DOCX via mammoth → HTML → turndown, to keep headings. PDF via unpdf. Scanned PDFs get their own markdown-transcription call, because the resume fallback returns structured resume data, not text. HTML via turndown. Chunking parses markdown with `mdast-util-from-markdown`, since turndown emits setext headings. |
| Small-org brute-force fallback | **Deferred.** It is a second code path, it weakens citations, and the layered path works at every size. |
| Brief contents | Built from accepted and pinned facts, one row per version. `comp_band` facts stay out of the brief, because the brief feeds candidate-facing drafting. They remain available through `get_company_facts`. |
| First connector | GitHub repo docs, **after** this series, via the existing GitHub App. |

## Built for connectors

Linear, Jira, Notion and GitHub are not in this series. They must plug in later **without touching anything downstream of "a document arrived"**. Five rules make that true.

### 1. Auth is separate from ingestion

- **Connections** hold OAuth tokens. They belong to the integrations work: a per-provider connection table, sealed with `src/server/lib/crypto/encrypt-secret.ts`, and signed OAuth state generalized from `src/server/github/install-state.ts`. This respects doc 11's argument against one generic `organization_integration` table: cardinality, sync lifecycle and cascade rules differ per provider.
- **`company_source`** is *what to ingest*. It is uniform across kinds:
  - `organizationId`, `kind` (`CompanySourceKind`), `config` jsonb, `syncCursor` jsonb, `status` (`idle`; PR 03 adds `syncing`, `error`, `reauth_required`), `lastSyncedAt`, `lastSyncError`, `createdByUserId`.
  - PR 03 adds `nextSyncAt` and `syncCursorVersion`. `syncCursorVersion` stops two page chains for one source from running in parallel.
  - `config` is validated by `companySourceConfigSchema`, a Zod discriminated union on `kind` in `src/lib/schemas.ts`.
  - The first OAuth connector adds a nullable `connectionId`. Upload and URL sources never need one.

### 2. A source adapter contract

The types live in `src/lib/types/company-context.ts`, because they are bundle-safe and the client reads them. The registry and adapters live in `src/server/services/company-context/sources/`. It is a `type`, since interfaces are reserved for class contracts.

```ts
type CompanySourceAdapter =
  | { mode: SourceSyncMode.Push }                               // upload: documents created by an action
  | {
      mode: SourceSyncMode.Pull;
      listChanges(input: ListSourceChangesInput): Promise<SourceChangePage>;
      fetchDocument(input: FetchSourceDocumentInput): Promise<FetchedSourceDocument>;
    };

type SourceChangePage = {
  upserts: SourceDocumentRef[];   // { externalId, sourceUpdatedAt, title?, uri? }
  deletions: string[];            // externalIds
  nextCursor: SourceSyncCursor | null;
  hasMore: boolean;
};

type FetchedSourceDocument =
  | ({ format: SourceDocumentFormat.Markdown; markdown: string } & SourceDocumentMeta)              // Notion / Linear / Jira emit markdown
  | ({ format: SourceDocumentFormat.File; bytes: Uint8Array; mimeType: string } & SourceDocumentMeta); // upload / URL go through the parser

type SourceDocumentMeta = {
  externalId: string;
  title: string;
  uri: string | null;             // deep link used by citations
  sourceUpdatedAt: Date;
  documentType: CompanyDocumentType; // handbook, prd, roadmap, engineering_standards, issue, page, blog, repo_doc, other
  extractFacts: boolean;          // thousands of Linear issues: search, but don't fact-extract
};
```

- The registry is `COMPANY_SOURCE_ADAPTERS: Record<CompanySourceKind, CompanySourceAdapter>`. A new enum value fails to compile until its adapter exists, the same trick as `CHUNK_TYPE_LABELS`.
- Credentials reach an adapter as a `getAccessToken()` closure resolved inside the activity. A decrypted token never crosses an Inngest step boundary.

### 3. One generic sync engine

It is built in PR 03 for URLs and reused unchanged by every connector. It is doc 12's Gmail pattern.

- **`company-context/source.sync`**
  - Concurrency is keyed by `sourceId` with limit 1.
  - Each run does one bounded page, then re-sends itself with the cursor, and advances the cursor last.
  - Steps return ids and counts only.
- **`company-context/sources.schedule`** is a cron with `singleton: skip`. It fans out the pull sources whose `nextSyncAt` has passed.
- **Webhooks** go through `webhook_delivery` + `WebhookIngressConfig` (`server/lib/helpers/webhooks/log-delivery.ts`), then emit `source.sync`. No new substrate is needed.

### 4. Everything downstream of a document is kind-agnostic

- `company_document` is unique on `(sourceId, externalId)`.
- `contentHash` is computed over the normalized markdown, so an unchanged document is skipped. A changed hash bumps `version` and rebuilds that document's chunks and facts.
- Deletions from `listChanges` and source removal cascade to documents, chunks and facts, then mark the brief and packs stale.

### 5. One UI component, two surfaces

A shared `CompanyContextSourcesEditor` lives in `src/shared-components/company-context/`: a dropzone plus a source/document list with status.

- It renders in the onboarding step and in the settings tab.
- Every later source kind (URL in PR 03, connectors after) adds a row inside this component. Onboarding and settings then pick it up without further edits.

## Pipeline

```text
Sources ─► document.ingest ─────────► document.index ───────────────► document.extract-facts ─► brief.rollup
(upload,   (fetch/normalize, hash,     (split, context prefix,         (cited, grounded,          (accepted facts,
 url, …)    version, persist md)        embed; layer 3)                 supersede/conflict; L2)    fingerprinted; L1)
                                                                              │
                                                                              ▼
                                           role-context/pack.build  (per role / role assessment, cited, fingerprinted)
                                                                              │
                                                                              ▼
                                           eval context snapshot  (per role assessment, eval-relevant only)
```

Every step is an Inngest step, and each one only reprocesses what changed.

## PRs

| Doc | PR | What it does |
|---|---|---|
| [01](01-ui-onboarding-upload-ingest.md) | `feat(company-context): settings tab, onboarding step and upload ingest` | Adds `company_source` + `company_document` (migration), the adapter contract and push adapter, signed uploads, the markdown normalizer and the `document.ingest` workflow. The shared editor appears in a new settings tab, in an optional full-screen onboarding step after workspace creation, and as an Overview checklist step. |
| [02](02-chunks-embeddings-search.md) | `feat(company-context): chunk, embed and search company docs` | Adds `company_chunk` (migration), a heading-aware splitter, contextual prefixes, Voyage embedding, org-scoped hybrid search (`searchCompanyContext`) and the copilot `search_company_context` tool with `K:` citations. |
| [03](03-url-sources-sync-engine.md) | `feat(company-context): URL sources and the pull sync engine` | Adds the `url` adapter (page or bounded same-origin crawl, SSRF guard, robots.txt) and the generic `source.sync` + `sources.schedule` engine connectors reuse. "Add URL" shows up in onboarding and settings. |
| [04](04-facts-review-brief.md) | `feat(company-context): cited facts, review queue and company brief` | Adds `company_fact`, `company_fact_citation` and `company_brief` (migration). Grounded extraction, supersede/conflict handling, a review queue, brief rollup with an edit-preserving suggestion flow, and a brief editor. The brief goes into the copilot system turn, plus a `get_company_facts` tool. |
| [05](05-role-packs-drafting-suggestions.md) | `feat(company-context): role context packs, brief drafting and role suggestions` | Adds `role_context_pack` + citations (migration). Packs are built on role and role-assessment edits and wired into copilot brief drafting. A `find_role_gaps` tool and cited `create_role` proposals provide role suggestions. |
| [06](06-eval-company-standards.md) | `feat(evals): cite company engineering standards in evals` | Adds per-eval recipes, a relevance floor, a `<company_standards>` block in `buildEvalSystemTurn` and the code-review prompt, the `K:` evidence key, a standards fingerprint on `assessment_eval_run` (migration), `EVAL_COMPANY_STANDARDS_VERSION` and a "standards changed" re-run offer. There is no prompt-version bump. |

## Order

```text
01 ─► 02 ─┬─► 03              (URL + sync engine; parallel with 04–06)
          └─► 04 ─► 05 ─► 06
```

- **02 needs 01**, for documents to chunk.
- **03 needs 02** only because a newly synced document must flow on to indexing. It can be written in parallel with 04.
- **04 needs 02**, because facts cite chunks. It is the biggest PR, and its doc names facts-then-brief as the fallback split point.
- **05 needs 04**, because packs draw on accepted facts and the brief. **06 needs 05**, because the eval snapshot derives from the pack.

## What the user runs

| After | Command / action |
|---|---|
| 01, 02, 03, 04, 05, 06 | `bun run db:generate` then `bun run db:migrate` |
| 01 | `bun install`, for the new `turndown` dependency |
| 02 | `bun install`, for `mdast-util-from-markdown`, now a direct dependency |
| 03 | `bun install`, for the new `@mozilla/readability` and `linkedom` dependencies |
| Each PR | Manual QA as listed in its doc, with the stack + Inngest dev server running |

## Later (not planned yet)

- **GitHub repo docs connector:** READMEs, `/docs`, ADRs and CONTRIBUTING through the existing installation (`src/server/github/app-auth.ts`). No new OAuth. It is the natural source for `engineering_standards`.
- **Connections substrate:** owned by the integrations charter. Per-provider tokens, generalized signed state, reauth status, and it adds `company_source.connectionId`.
- **Linear, Jira and Notion adapters.** Each one is an adapter, a config variant, an enum value, a row in `CompanyContextSourcesEditor`, and optionally a `WebhookIngressConfig`.
- **Workspace MCP:** exposes `search_company_context` / `get_company_facts` as `workspace:read` tools when `/mcp` lands (AAK-23).
- **Small-org fallback**, if cost data ever argues for it.
