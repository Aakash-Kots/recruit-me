# 02 — Read API

## Goal

A versioned HTTP surface at `/api/v1` that lets an authenticated agent search the corpus and expand the candidates it finds, returning the platform's already-computed evidence with the interpretation attached. This is the PR the rest of the series is an adapter or a consequence of.

## Depends on

`01-machine-credentials.md`. Also blocked on the first open question in [`README.md`](./README.md) — whether agent access needs its own candidate opt-in, or whether `candidate_profile.isSearchable` is sufficient consent. That answer changes a `where` clause and a migration, and it is much cheaper before this PR than after.

---

## The endpoints

| Method | Path | Scope | Cost |
|---|---|---|---|
| `POST` | `/api/v1/search` | `search:read` | Paid — query understanding and rerank |
| `GET` | `/api/v1/candidates/:candidateProfileId` | `candidates:read` | Free — one row plus joins |
| `GET` | `/api/v1/candidates/:candidateProfileId/claims` | `candidates:read` | Free |
| `GET` | `/api/v1/candidates/:candidateProfileId/repositories` | `candidates:read` | Free |

One file, `server/routes/v1-candidates.ts` plus `server/routes/v1-search.ts`, registered `app.route("/api/v1/candidates", …)` and `app.route("/api/v1/search", …)` in `server/index.ts` — which calls `app.route()` for the first time. `zValidator("json", …)` with schemas from `src/lib/schemas.ts`, `{ data }` and `{ error: { code, message } }` envelopes, status as the second argument to `c.json()`, per `.claude/rules/api-conventions.md`.

Search is `POST` rather than `GET` because queries are prose, can be long enough to make a URL awkward, and end up in proxy and access logs verbatim when they sit in a query string. A recruiter's search is a description of a person; it does not belong in a load balancer's log file.

**There is no `offset` parameter and no list-all endpoint.** That is constraint 4, expressed as an absence. Results are capped, and walking past the cap requires writing a different query rather than incrementing a number.

### Why search returns summaries and detail is a second call

`searchTerminalResultSchema` carries everything — full claim statements, rationale, matched chunk content, cited evidence. Returning all of it for every hit would be the obvious move and it is the wrong one twice over.

It collapses the two read scopes into one. If `search:read` already hands back every claim and every chunk, then `candidates:read` grants nothing extra and the scope split is decoration.

And it makes bulk export the default. Ten searches at twenty-five full profiles each is two hundred and fifty complete candidate records in a third party's context window, obtained without a single deliberate act of reading anyone.

So `POST /api/v1/search` returns, per hit: the candidate profile id, name, headline, location, years of experience, the final score and its full breakdown, a verdict **tally by polarity**, and up to three cited evidence links. Enough to decide who is worth looking at. Expanding a candidate — their claim statements, their source quotes, their matched chunk text — is a separate call, needs a separate scope, and writes a separate kind of access-log row.

The N+1 shape this creates is a feature. An agent that expands three of twenty-five results has read three people, and the log says so.

---

## The blocker: `server-only` and the search orchestration

This is the only genuine engineering problem in the series, and it has to be solved here rather than routed around.

The search pipeline's orchestration — roughly 180 lines composing intent, embedding, recall, fusion, rerank and scoring — lives in `runSearchStream` inside `src/app/api/search/stream/route.ts`. It is not in a service, and the route file says why in a comment above it:

> `search-intent-cache.ts` carries no `"server-only"` itself, but it imports `@/server/redis`, which does — and that package throws on import outside React Server Components. A service reaching the cache would therefore stop being importable by the Hono server and the Inngest workers.

So a Hono route cannot call the search pipeline as it stands. There are three ways out and only one of them is right.

**Duplicating the orchestration into `server/` is the failure mode.** Two copies of a six-stage pipeline will drift, and the drift is silent: the API starts returning different people than the web app for the same query, and nothing fails. Naming it here so nobody chooses it under time pressure.

**Injecting a Redis client through every cache call** works and is invasive. Every cache function grows a parameter that exists solely to route around a marker on an import, and every call site has to supply it.

**Removing `import "server-only"` from `src/server/redis.ts` is the correct fix, and it makes the file conform to a rule it currently breaks.** `.claude/rules/api-conventions.md` is explicit: only add the marker to files using Next.js-specific APIs like `next/headers` or `next/cache`, and *"pure service/logic files shared with the Hono server must NOT include it."* `redis.ts` instantiates an ioredis client with `lazyConnect: true` and touches no Next.js API. Of the four files under `src/server/` carrying the marker, the other three — `auth.ts`, `organizations.ts`, `action-helpers.ts` — all genuinely use `next/headers` or `getUser()`. `redis.ts` is the odd one out.

The guard being given up is bundler-level protection against a client component importing Redis. That protection is already asserted by a different rule — *"never import `src/server/` modules from client components"* — and the module holds no secret beyond a connection URL that lives in `env`. `lazyConnect` already covers the build-time concern the file's own comment is about.

With the marker gone, the orchestration lifts into `src/server/services/search/execute-search.ts`: framework-agnostic, no Zod, no `getUser()`, importable by Next, Hono and the workers alike. It takes `{ query, drops, organizationId, signal, onStage? }` and returns results. The SSE route keeps its generator and its `SearchStreamEvent` vocabulary, and yields from the `onStage` callback; the Hono route ignores the callback entirely. One implementation, two presentations.

Rate limiting and membership assertion stay *out* of the service — those are per-caller policy. The Next route keeps `findOrganizationMember` and its per-workspace limiter; the Hono route uses the actor from `01` and a per-key limiter.

---

## The response contract

### Verdicts carry polarity, always

Constraint 2, made mechanical.

```ts
/** Whether a verdict argues for a candidate, against them, or neither. */
export enum ClaimVerdictPolarity {
  Supporting = "supporting",
  Neutral = "neutral",
  Detracting = "detracting",
}
```

`Corroborated` and `PartiallyCorroborated` map to `Supporting`. `Unsupported` and `NotVerifiable` map to `Neutral` — **not** to `Detracting`, and this is the whole point. `Contradicted` is the only member that maps to `Detracting`, because it is the only verdict that required positive evidence *against* the claim.

The mapping is a pure function in `src/lib/helpers/agent-access/to-verdict-polarity.ts` with an exhaustive unit test, not a `Record` someone can extend without noticing. The API never emits a bare verdict enum; polarity travels beside it in every payload that contains one, including the search tally.

Every payload carrying a verdict also carries `VERDICT_INTERPRETATION_NOTICE`, a versioned constant in `src/lib/constants/agent-access.ts` stating in one sentence that unverified is not disputed and that most professional work is not publicly visible. It is the same device `business-platform` uses for `ASSESSMENT_VISIBILITY_DISCLOSURE`: copy that is load-bearing gets a name and a version so changing it is a decision.

This is belt and braces, deliberately. Polarity is the machine-readable answer; the notice is what a model actually reads when it writes a sentence to a human.

### Candidate-authored strings are grouped and labelled

Constraint 3. Every entity in a response splits into platform-computed fields and a `candidateAuthored` object holding the strings the candidate controls — resume prose, `sourceQuote`, chunk `content`, repository descriptions, the headline. `UNTRUSTED_CONTENT_NOTICE` sits in the envelope beside it, and `03-mcp-server.md` repeats it in every tool description.

Grouping rather than inline sentinel-wrapping, because a recruiter is going to have their agent paste a source quote into an email. A value the transport has mutated is a value that arrives wrong.

The name and headline in a search summary are candidate-authored too, and are grouped the same way. A headline is the shortest field on the wire and the most attractive place to put an instruction.

### Ids

`candidateProfileId` is the identifier on the wire. `userId` is not returned: it is the key to the auth tables and an agent has no use for it. Ids are opaque, stable, and safe to hold across sessions — which raises the last open question in [`README.md`](./README.md), about what happens when an agent presents an id for a candidate who has since turned `isSearchable` off.

---

## Rate limits

Reuse the pattern already established at `src/app/api/search/stream/route.ts:65` and in `src/app/dashboard/actions.ts`: `RateLimiterRedis` with a `RateLimiterMemory` insurance limiter, so a Redis outage degrades to per-instance counting rather than refusing every call.

Two limiters, keyed by `apiKey.id`, not one:

- **Search** — paid, and the thing worth a spend cap.
- **Reads** — free per call, and the thing worth an abuse cap. The number here is about enumeration, not money.

`SEARCH_RATE_LIMIT` (60/hour per workspace) is not reused. It was sized in `10a-operations-and-instrumentation.md` for a human working a shortlist, and an agent iterating a research task has a completely different distribution — the same number reads as broken to an honest caller while still permitting a patient scrape. New constants, new justification, per key rather than per workspace so one runaway integration does not starve the others.

`429` responses carry `Retry-After`. An agent that gets a bare 429 will retry immediately.

---

## Audit

```ts
/** Which v1 endpoint served a read. */
export const apiEndpointEnum = pgEnum("api_endpoint", [
  "search",
  "candidate",
  "candidate_claims",
  "candidate_repositories",
]);

export const apiAccessLog = pgTable(
  "api_access_log",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Set null rather than cascade: revoking a key must not erase what it read.
    apiKeyId: text("api_key_id").references(() => apiKey.id, {
      onDelete: "set null",
    }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    endpoint: apiEndpointEnum("endpoint").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("api_access_log_candidate_created_idx").on(
      table.candidateProfileId,
      table.createdAt,
    ),
    index("api_access_log_org_created_idx").on(
      table.organizationId,
      table.createdAt,
    ),
  ],
);
```

No `updatedAt`, following `llm_usage`: nothing updates a ledger row.

**One row per candidate returned, not one row per request.** A search that returns fifteen people writes fifteen rows with `endpoint: "search"`; expanding one of them writes a sixteenth with `endpoint: "candidate"`. That is what makes `05-consent-and-candidate-transparency.md` able to say "you appeared in eleven searches and two workspaces opened your profile" — two genuinely different facts that a request-level log cannot separate. The write is a single batched insert off the response path.

The candidate index is first because the candidate-facing query is the one that has to stay fast; the org index serves the workspace's own usage view in `06-operations-and-packaging.md`.

`candidateProfileId` cascades from `candidate_profile`: a candidate who deletes their account takes the record of who read them with them. This is the same answer `business-platform/README.md` gives for leads and calls.

### Cost attribution

`llm_usage` gains two nullable columns: `apiKeyId` (`set null`) and `organizationId` (`set null`). Both, not one — `apiKeyId` alone would lose the workspace when a key is deleted, and the whole point of the column is answering which workspace spent the money. Null on both means the web app or the ingestion pipeline, which is the existing behaviour unchanged.

Note the deliberate asymmetry with `api_access_log`, which cascades: **a financial ledger row must survive the deletion of everything it refers to; a record of who read a person must not.** Different tables, different obligations.

`LlmCallStage` needs no new members. The stages an agent search runs through are the same stages a web search runs through; what changed is who asked.

---

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `apiEndpointEnum`, `apiAccessLog`; `llmUsage` gains `apiKeyId`, `organizationId` |
| `src/lib/enums/agent-access.ts` | `ApiEndpoint`, `ClaimVerdictPolarity` |
| `src/lib/constants/agent-access.ts` | `AGENT_SEARCH_RATE_LIMIT`, `AGENT_READ_RATE_LIMIT`, window seconds, `AGENT_SEARCH_RESULT_LIMIT`, `AGENT_SEARCH_RESULT_MAX`, `VERDICT_INTERPRETATION_NOTICE`, `UNTRUSTED_CONTENT_NOTICE` |
| `src/lib/schemas.ts` | `agentSearchRequestSchema`, `agentSearchResultSchema`, `agentCandidateSchema`, `agentClaimSchema`, `agentRepositorySchema` |
| `src/lib/helpers/agent-access/to-verdict-polarity.ts` | **new** — the exhaustive verdict → polarity map |
| `src/lib/helpers/agent-access/to-agent-search-result.ts` | **new** — terminal result → summary, grouping candidate-authored fields |
| `src/server/redis.ts` | **remove `import "server-only"`** |
| `src/server/services/search/execute-search.ts` | **new** — the orchestration lifted out of the SSE route |
| `src/app/api/search/stream/route.ts` | `runSearchStream` becomes a thin generator over `executeSearch` |
| `src/server/services/agent-access/read-candidate.ts` | **new** |
| `src/server/services/agent-access/read-candidate-claims.ts` | **new** |
| `src/server/services/agent-access/read-candidate-repositories.ts` | **new** |
| `src/server/services/agent-access/record-api-access.ts` | **new** — batched access-log insert |
| `server/routes/v1-search.ts` | **new** |
| `server/routes/v1-candidates.ts` | **new** |
| `server/lib/helpers/agent-access/require-scope.ts` | **new** — actor + scope → 403 or pass |
| `server/lib/constants/agent-access.ts` | **new** — the two rate limiters |
| `server/index.ts` | first `app.route()` calls; CORS reconsidered for non-browser callers |
| `tests/unit/agent-access/to-verdict-polarity.test.ts` | **new** — exhaustive over `ClaimVerdict` |
| `tests/unit/agent-access/to-agent-search-result.test.ts` | **new** — no candidate-authored string outside `candidateAuthored`; polarity always present |
| `tests/unit/agent-access/require-scope.test.ts` | **new** |

## Key decisions

**Search summarises; detail is a deliberate second call.** Makes the scope split mean something, makes bulk export cost N explicit reads, and makes the access log able to distinguish appearing in a result from being looked at.

**One search implementation, lifted into a service.** The alternative is not a design, it is a drift bug with a long fuse.

**`src/server/redis.ts` loses `server-only`.** Not a workaround — the file is currently in violation of `.claude/rules/api-conventions.md`, and removing the marker is what brings it into line.

**Polarity is a derived field, never a stored column.** It is a presentation of `claimVerdictEnum`, and storing it would create a second thing to keep in sync with a pgEnum that already has two copies.

**Access rows are per candidate.** The extra volume buys the only two questions a candidate will ever ask.

**Fresh rate-limit constants rather than reusing `SEARCH_RATE_LIMIT`.** A limit whose justification does not describe the caller is a number, not a limit.

## Rejected alternatives

- **A `POST /api/v1/candidates/:id/evaluate` endpoint** taking a job description and adjudicating that candidate against it. This is the single most requested-sounding endpoint in the product and it is query-time adjudication, which is the exact `O(candidates × queries)` cost the search series was built to avoid. It would also be the most expensive thing here by an order of magnitude.
- **Streaming the agent search over SSE.** The staged progress events exist because a human is watching a terminal render. An agent waits for the result either way, and SSE makes the MCP adapter and the OpenAPI spec in `06` harder for no gain.
- **`GET /api/v1/candidates?query=…` with pagination.** Conventional, and it is the enumeration endpoint constraint 4 exists to prevent.
- **Returning `userId`.** No agent use, and it is the join key to the auth tables.
- **Inline sentinel wrapping of untrusted strings.** Mutates values that get pasted into emails.
- **Deferring the access log to `05`.** `10a-operations-and-instrumentation.md` is the precedent: instrumentation deferred is instrumentation that does not exist when it is first needed.

## Verification

1. `bun run check` passes, and the Inngest workers still import `services/search/` cleanly after the `server-only` removal — that import path is the thing the marker was protecting and the thing most likely to break.
2. The same query through the SSE route and through `POST /api/v1/search` returns the same candidates in the same order. If it does not, the orchestration was copied rather than lifted.
3. Every verdict in every response carries a polarity; no `Unsupported` or `NotVerifiable` ever maps to `Detracting`. The unit test is exhaustive over `ClaimVerdict`, so adding a verdict member later fails the build rather than silently defaulting.
4. No candidate-authored string appears outside a `candidateAuthored` object, asserted structurally rather than by inspection.
5. A key holding only `search:read` gets 403 on `/candidates/:id`, and a key holding only `candidates:read` gets 403 on `/search`.
6. A search returning fifteen candidates writes fifteen `search` access rows and zero `candidate` rows.
7. Exceeding either limiter returns 429 with `Retry-After`. Stopping Redis degrades to the memory limiter rather than failing the request.
8. A candidate with `isSearchable: false` is absent from search results and 404s on direct read.

## Open questions

- **Does `GET /api/v1/candidates/:id` resolve for a candidate who has turned `isSearchable` off since the agent saw them?** 404 is the private answer and breaks an agent holding a legitimate id from an hour ago. 200-with-a-staleness-flag is the useful answer and lets a workspace hold a set of ids that keeps resolving after consent is withdrawn. Leaning 404, on the grounds that the flag is the consent.
- **Should the search response carry the interpreted `SearchIntent`?** It is genuinely useful — an agent could see that "senior" was read as eight-plus years and re-query. It also exposes the query-understanding prompt's structure, and it is one more surface to keep stable across versions.
- **What is `/api/v1`'s deprecation contract?** The version is in the path from day one, which is the cheap part. Committing to how long v1 answers after v2 exists is the part that matters to anyone building against it, and `06-operations-and-packaging.md` is where it gets written down.
- **Does CORS change?** `server/index.ts` currently allows only `FRONTEND_URL` with credentials. Agent callers are not browsers and need no CORS at all, but a browser-based MCP client would. Leaning: leave `/api/v1` without CORS headers entirely until something asks.
- **How long does `api_access_log` retain?** Fifteen rows per search is not a volume problem, but "who read me" over an unbounded window is a different product than over ninety days. `05` owns the answer.
