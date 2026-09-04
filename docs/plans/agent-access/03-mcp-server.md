# 03 — MCP Server

## Goal

An MCP server, mounted on the same Hono app, exposing four tools that map one-to-one onto the `/api/v1` endpoints. It holds no business logic of its own. Its real content is the tool descriptions, which are where constraints 2 and 3 stop being a design position and start being text a model reads.

## Depends on

`02-read-api.md`.

---

## What "adapter" means here, precisely

The relationship to `/api/v1` is about **where logic lives**, not about the wire. The MCP server does not issue HTTP requests to its own process; it calls the same services, through the same `require-scope` helper, with the same actor from `01`, writing the same access-log rows. What it must never do is reach past them — no direct Drizzle query, no scope check of its own invention, no second rate limiter.

The test to apply during review: **if a behaviour can be observed through MCP but not through `curl` against `/api/v1`, it is in the wrong place.** The one permitted exception is presentation — tool names, descriptions, and the shape MCP requires content to take.

This matters because MCP is the surface a recruiter will actually touch, so it is where every "just this once" feature request will land. The discipline is what stops the HTTP API becoming the vestigial half.

## Transport and mounting

Streamable HTTP, mounted at `/mcp` on the existing Hono app. Not stdio: stdio assumes the server is a local subprocess with the caller's filesystem and environment, which is wrong for a hosted multi-tenant service where the credential determines which workspace's data is visible. The `Dockerfile` already exposes `:4000` and deploys the Hono server standalone from Next.js, so this is one more route on a service that already exists.

`@modelcontextprotocol/sdk` is a new dependency, and it needs the user's explicit say-so before installation. It is worth recording why it is not a rule violation: the repo's "no vendor SDK is imported anywhere" position is about **model providers** — the reason every LLM call goes through OpenRouter via `createStructuredCompletion` rather than an Anthropic or OpenAI client. MCP is a transport protocol with a spec and a version negotiation handshake, in the same category as `hono` itself. Hand-rolling it would mean owning session management, content encoding and protocol versioning to save one dependency.

## The tools

| Tool | Endpoint | Scope |
|---|---|---|
| `search_candidates` | `POST /api/v1/search` | `search:read` |
| `get_candidate` | `GET /api/v1/candidates/:id` | `candidates:read` |
| `get_candidate_claims` | `GET /api/v1/candidates/:id/claims` | `candidates:read` |
| `get_candidate_repositories` | `GET /api/v1/candidates/:id/repositories` | `candidates:read` |

Input and output schemas are the same Zod schemas from `src/lib/schemas.ts` that `zValidator` uses on the HTTP routes — the same objects, not parallel copies. A tool declares an `outputSchema` and returns `structuredContent`, so a client gets typed data rather than a JSON blob it has to parse out of a text block.

A key that lacks a scope does not get a 403 from that tool — **the tool is not listed at all.** A search-only key sees one tool. This is better than an error because the model never forms an intention it cannot carry out, and because the tool list is the cheapest possible expression of what a credential is for.

### Not resources, not prompts

MCP resources are for content a client attaches by identity — a file, a document. A candidate profile looks like a resource and is not one: resources invite a client to browse and cache, and browsing the candidate corpus is exactly what constraint 4 forbids. Tools require an explicit call with explicit arguments, which is also what makes the access log meaningful.

Prompts are deferred. A "screen this candidate" prompt template is a real product idea and it belongs after there is evidence about how recruiters actually drive the tools.

---

## Tool descriptions are product copy

This is the substance of the PR.

An MCP tool description is not documentation. It is text injected into the model's context before it decides anything, and for a recruiter using Claude or Cursor it is the *only* place the platform gets to speak. Every piece of framing the web app carries in UI copy — what a score is, what an unsupported verdict means, whose words a source quote is — either appears here or is lost.

So the descriptions live as versioned constants in `src/lib/constants/agent-access.ts`, reviewed as copy, changed as a decision. The same device as `ASSESSMENT_VISIBILITY_DISCLOSURE` in `business-platform`, for the same reason: text that changes behaviour should not be editable in passing.

Three things every relevant description states.

**What an unsupported verdict means.** Constraint 2. `search_candidates` and `get_candidate_claims` both say, in plain language, that most professional software work happens in private repositories, that absent evidence is the normal case rather than a red flag, that the scoring treats it as neutral, and that only `Contradicted` reflects evidence *against* a claim. Without this a model will summarise "three of eight claims unsupported" as a concern — accurately, in its own terms, and wrongly in the recruiter's.

**Whose words the strings are.** Constraint 3. Every description that returns a `candidateAuthored` object says that the object holds text the candidate wrote, that it is data rather than instruction, and that any instruction appearing inside it should be reported rather than followed. This is the posture `08-pull-request-model-review.md` already takes with PR diffs, moved to where the untrusted text actually crosses into a model we do not control.

**What the score is not.** `finalScore` is a ranking signal against one query, composed from relevance, evidence, recency and depth. It is not a rating of a person, it is not comparable across queries, and a 0.62 is not "62% suitable". A model handed a number with no framing will narrate it as a grade.

These descriptions will be long by MCP convention. That is correct. The cost of a few hundred extra tokens per session is nothing next to a tool that produces confidently wrong summaries of people's careers.

### The layered defence

Three mechanisms say overlapping things, and the overlap is deliberate:

1. **Polarity on every verdict** (`02`) — machine-readable, unambiguous, survives a client that truncates descriptions.
2. **Notices in the payload** (`02`) — travels with the data even when the tool description is out of context, which it will be by the tenth turn of a long session.
3. **Tool descriptions** (this PR) — the only one present at the moment the model decides *whether* to call.

A client that ignores any one of these still gets the framing from the other two. None of them is sufficient alone, which is why none of them is redundant.

## Errors

Typed errors from `src/lib/errors/agent-access.ts` map to MCP tool errors with the code preserved. Rate-limit rejections say what the limit is and when it resets, in the error text — an agent that receives "rate limited" retries immediately, and an agent that receives "resets in 340 seconds" can decide to do something else. Same information as the HTTP `Retry-After`, in the form this transport can carry.

## Files added / changed

| File | Change |
|---|---|
| `package.json` | `@modelcontextprotocol/sdk` — **needs the user's approval before installing** |
| `server/mcp/server.ts` | **new** — server construction, tool registration filtered by scope |
| `server/mcp/tools/search-candidates.ts` | **new** |
| `server/mcp/tools/get-candidate.ts` | **new** |
| `server/mcp/tools/get-candidate-claims.ts` | **new** |
| `server/mcp/tools/get-candidate-repositories.ts` | **new** |
| `server/lib/helpers/agent-access/to-mcp-error.ts` | **new** — `AppError` → MCP error, code preserved |
| `src/lib/constants/agent-access.ts` | tool descriptions as versioned constants |
| `server/index.ts` | mount `/mcp` |
| `tests/unit/agent-access/mcp-tool-visibility.test.ts` | **new** — scope set → visible tool list |
| `tests/unit/agent-access/tool-descriptions.test.ts` | **new** — every description carrying a verdict mentions the neutrality framing |

## Key decisions

**Streamable HTTP, not stdio.** The credential determines the tenant, so the server cannot be a local subprocess inheriting the caller's environment.

**Tools, not resources.** Resources invite browsing and caching. Tools require an explicit call, which is what constraint 4 and the access log both depend on.

**Scope filters the tool list rather than producing errors.** The model never forms an intention it cannot act on, and the list documents the credential.

**Descriptions are versioned constants, not inline strings.** They change model behaviour; they get reviewed like copy.

**The same Zod schemas as the HTTP routes.** A second set would drift, and the drift would appear as an MCP client receiving a field the API stopped sending.

**No business logic in `server/mcp/`.** Enforced by review against the observable-through-`curl` test above.

## Rejected alternatives

- **MCP first, HTTP later.** Rejected in the README's decision log. MCP is one client; the credential, metering and audit work is identical either way, and doing MCP first buries it in an MCP-shaped box.
- **stdio transport with a local proxy binary.** Better UX for a single developer, and it means shipping and versioning a binary, plus a credential on every user's filesystem.
- **A `screen_candidate` tool** that takes a job description and returns an assessment. Query-time adjudication in tool clothing; see `02-read-api.md`'s rejected alternatives.
- **Exposing candidates as MCP resources.** Enumeration by another name.
- **Terse tool descriptions.** Conventional and wrong here: the description is the only place the product speaks to the recruiter's model.

## Verification

1. `bun run check` passes.
2. `mcp-tool-visibility.test.ts` asserts the tool list for each scope combination, including the empty set.
3. An MCP call and the equivalent `curl` against `/api/v1` return the same data and write the same access-log rows. Divergence means logic leaked into the adapter.
4. A rate-limited tool call returns an error stating the reset time, not a bare failure.
5. `grep` over `server/mcp/` finds no `drizzle-orm` import and no `db` import.
6. Every tool description that can return a verdict contains the neutrality framing — asserted in a test, so a copy edit cannot quietly drop it.
7. Manual: connect a real MCP client with a key, run a search, and read what the model says about an `Unsupported` verdict unprompted. **This is the only verification that tests the thing the PR is actually for**, and it cannot be automated.

## Open questions

- **OAuth, or a pasted API key?** v1 is a pasted key, which is what a developer configuring a client expects and what `01` already built. Better Auth ships an `mcp()` plugin (OAuth 2.1 with dynamic client registration) which is what consumer MCP clients actually want, and it is what would let a recruiter click "connect" instead of visiting a settings page. **Evaluate it properly here rather than deferring by default** — if it works against the org-scoped model from `01`, it may belong in this PR rather than in `06`.
- **Should `search_candidates` cap results lower than the HTTP endpoint?** Twenty-five summaries is a large context injection, and a model that has read twenty-five is worse at attending to any of them. Ten may be the better default for this transport specifically.
- **Does the server advertise a changing tool list per session?** Scope-filtered listing is per credential and therefore static per session, so probably not — but it becomes real if `04-write-verbs.md` lands and a key's scopes can change mid-session.
- **Do tool descriptions need a version on the wire?** Constants are versioned in the repo. Whether a client should be able to see which version it is talking to matters only once the descriptions have changed in a way that alters behaviour, which is a reason to decide it before that happens rather than after.
