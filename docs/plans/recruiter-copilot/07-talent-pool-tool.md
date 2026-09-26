# 07 — Talent pool tool

> **Parked — not in v1.** Decided 2026-09-24: talent-pool search stays in the separate Search page, and the v1 copilot reads only the workspace's own record. This doc is kept so the design isn't lost. Revisit after v1 (01–06) has real usage.

## Context

Every tool so far reads the organization's own record. Recruiters also ask *"Who else out there has shipped a payments ledger in Go?"*, which is the question the Search page answers today. This PR gives the copilot a `search_talent` tool over the same retrieval. It returns **recall only**: no rerank and no score, in keeping with facts-only (README constraint 2). Each match is annotated with whether the person is already in one of the workspace's roles.

It is parked (see the note above) because it reaches beyond the workspace's pipeline and spends paid calls (a query parse and an embedding).

## Depends on

- [05](05-workspace-tools-and-citations.md): `defineCopilotTool` with `cite`, the `P:` citation key, and the ranking-policy tool set.
- Search services in `src/server/services/search/`: `understandQuery` (`understand-query.ts`), `retrieveCandidates` (`retrieve-candidates.ts`), `loadCandidateEvidence` (`load-candidate-evidence.ts`).
- Caches: `src/server/cache/search-intent-cache.ts` and `query-embedding-cache.ts`. `embedQuery` (`src/server/ai/voyage.ts`).
- `listCandidateLeads` (`src/server/services/leads/list-candidate-leads.ts`).
- `applyIntentOverrides` and `parseSearchIntentDrops` (`src/lib/helpers/search/`).

## Reconciliation with what shipped

- **The pipeline is composed inside the route handler.** `src/app/api/search/stream/route.ts` runs `runSearchStream`: rate limit, then cached parse, overrides, cached embedding, `retrieveCandidates`, `rerankCandidates`, `scoreCandidates`, then leads. The comment above it (~L112–116) explains that the caches import `@/server/redis`, which "does" carry `server-only`, so a service reaching them would be unimportable from Hono.
- **That reason is stale.** `src/server/redis.ts` has no `server-only` import today, and doc 11's `server/routes/assessment-chat-ws.ts` already imports `redis` from it inside the Hono process. The recall half can become a Hono-safe service.
- **Two stages rank.** `rerankCandidates` orders by a cross-encoder ("our best order"), and `scoreCandidates` produces per-candidate scores and verdicts. Both are ranking by any reading. `retrieveCandidates` fuses vector and full-text recall by reciprocal rank. That is still an order, but it is **search relevance, not a judgement of the person**, the same kind of ordering a keyword search gives. The tool presents it as "search order", never as a ranking.
- **The rate limiter is file-local.** `searchRateLimiter` in the route (points `SEARCH_RATE_LIMIT`, keyed by organization) exists to bound paid spend. The copilot must draw from the same budget, or it becomes a way around it.

## Extraction

**New service.** `src/server/services/search/recall-talent.ts`:

```ts
/** Parse a talent query and recall matching people, spending from the workspace's search budget. */
export async function recallTalent(input: RecallTalentInput): Promise<TalentRecall>
// RecallTalentInput = { organizationId, query, drops: SearchIntentDrop[], signal }
// TalentRecall = { intent: SearchIntent; retrieval: CandidateRetrieval }
```

It does what `runSearchStream` does up to and including `retrieveCandidates`: consume the rate limit (throwing `SearchRateLimitError`), then read or write the intent cache, `understandQuery`, `applyIntentOverrides`, read or write the embedding cache, `embedQuery`, and `retrieveCandidates`.

**Rate limiter.** `searchRateLimiter` moves from the route into `src/server/services/search/helpers.ts`, unexported beyond the folder's use.

**The route after the extraction:**
- It calls `recallTalent`, then keeps its own rerank, score and lead steps, and its stage frames.
- `SearchStage.Understand` is emitted before the call and `SearchStage.Recall` after it. The stage granularity the UI shows today merges the first two stages. That's acceptable, because the parse is usually cached.
- The stale comment is removed, because its premise is gone.

**Behavior is unchanged for the Search page.** Verify it with the page itself and the existing search unit tests.

## `search_talent`

Registered in `build-workspace-tools.ts` and listed in `COPILOT_POLICY_TOOLS[FactsOnly]`:

```ts
search_talent { query: string(3..300) }
→ {
    searchOrderNote: "Search order by text relevance, not a ranking of candidates.",
    appliedFilters: string[],        // human-readable hard filters from the intent (location, seniority…)
    matches: CopilotTalentMatch[],   // ≤ COPILOT_TALENT_MATCH_LIMIT (10)
  }
// CopilotTalentMatch = { candidateProfileId, name, headline, matchedOn: string[], inWorkspace: { roleName, stage }[] }
```

- `matchedOn` comes from the retrieval's matched chunks: the chunk type plus a trimmed snippet (`COPILOT_TALENT_SNIPPET_MAX_CHARS`). It explains *why the search found them*, and it is text from the candidate's own profile. It is not a verdict.
- `inWorkspace` comes from one `listCandidateLeads` call for the page.
- **No rerank, no scores, no claim verdicts.** A recruiter who wants those opens the Search page. The tool description says so, and so does the model's answer.
- **Citations.** Every match cites `P:<candidateProfileId>`. The person route works only for people with a lead in the workspace, so for anyone else `resolveCopilotCitationHref` uses the Search page's profile view if one exists, and otherwise renders no link. That choice rests on the open question below.
- **Rate-limit exhaustion** returns `SearchRateLimitError` as an `isError` result ([01](01-tool-loop-hardening.md)). The model tells the recruiter the search budget is spent for the hour.
- **Cancel.** The tool passes the turn's `signal` to `recallTalent`, so Stop cancels an in-flight parse.

`COPILOT_TOOL_ENTITY_ARG[SearchTalent] = null`: it reads no specific entity, and the steps summary counts it as "searched the talent pool".

## Files added / changed

| Path | Change |
|---|---|
| `src/server/services/search/recall-talent.ts` | **new** |
| `src/server/services/search/helpers.ts` | the moved `searchRateLimiter` |
| `src/app/api/search/stream/route.ts` | calls `recallTalent`; stale comment removed |
| `src/server/services/copilot/build-workspace-tools.ts` | `search_talent` |
| `src/lib/enums/copilot.ts` | `CopilotToolName.SearchTalent` |
| `src/lib/constants/copilot.ts` | `COPILOT_TALENT_MATCH_LIMIT`, `COPILOT_TALENT_SNIPPET_MAX_CHARS`, `COPILOT_POLICY_TOOLS`, `COPILOT_TOOL_ENTITY_ARG` entries |
| `src/lib/types/copilot.ts`, `src/lib/types/search.ts` | `CopilotTalentMatch`; `RecallTalentInput` / `TalentRecall` if shared |
| `src/lib/schemas.ts` | `searchTalentToolInputSchema` |
| `src/lib/helpers/copilot/resolve-copilot-citation-href.ts` | out-of-workspace person handling |
| `tests/unit/copilot/search-talent-tool.test.ts` | **new** |

## Key decisions

- **Recall only.** Rerank and score are the product's ranking. Exposing them through the copilot would break facts-only on the day it ships. When a ranking policy arrives, `COPILOT_POLICY_TOOLS[RankWithRubric]` can add a `rank_talent` tool that calls the rest of the pipeline.
- **One budget.** Copilot searches count against the same per-workspace limit as the Search page, so the spend cap means what it says.
- **Extract rather than duplicate.** Copying the parse-embed-retrieve composition into the copilot would drift from the page within a release.

## Rejected alternatives

- **Calling the SSE route from Hono.** The web app and Hono don't call each other over HTTP (CLAUDE.md topology), and the route needs a browser session.
- **Letting the model pass structured filters.** `understandQuery` already turns prose into the intent, and the model's own parse would be a second, weaker one.

## Verification

- `bun run check` passes, and the existing search tests pass unchanged.
- Unit (`search-talent-tool.test.ts`, with a stubbed `recallTalent`):
  - Output has no score fields, and the note is present.
  - `inWorkspace` is joined correctly.
  - A rate-limit error becomes `isError`.
- By hand:
  - The Search page streams results exactly as before.
  - The copilot answers "Find engineers who've built payment systems in Go" with matches, their `matchedOn` snippets, the search-order note, and "already in Backend · Onsite" where relevant.
  - Exhaust the budget (lower `SEARCH_RATE_LIMIT` locally): the copilot explains the limit, and the turn doesn't fail.

## Open questions

- **Out-of-workspace people.** What can a recruiter open for a person who is not in their workspace? Is there a stable profile route, or should chips for them be plain text until the recruiter adds them as a lead?
- **Budget share.** Should the copilot get a separate, smaller slice of the search budget, so a chatty session can't starve the Search page?
