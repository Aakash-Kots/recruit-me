# 06 — Operations and Packaging

## Goal

Make the surface findable, installable and operable: a machine-readable spec, a Claude plugin a recruiter can install without reading a doc, a usage view an admin can act on, and the runbooks for the three things that will actually go wrong.

## Depends on

`03-mcp-server.md`.

---

## The OpenAPI spec, without a new dependency

`/api/v1` needs a machine-readable description. Any non-MCP client generates from it, the docs page renders from it, and an agent handed the spec can use the API without an SDK.

The obvious move is `@hono/zod-openapi`, and it is worth not making. That package requires swapping `new Hono()` for `OpenAPIHono` and rewriting every route through `createRoute()` — a restructuring of `server/index.ts` and every file `02` and `04` added, to produce a JSON document. It is also a third-party bridge to Zod, and this repo is on `zod/v4`, where bridge packages have had a rough time.

**Zod v4 generates JSON Schema natively.** `z.toJSONSchema()` is in the version already installed. The spec becomes a small builder — `scripts/dev/build-openapi.ts` — that walks a route table, converts the same `src/lib/schemas.ts` schemas the routes validate with, and assembles an OpenAPI 3.1 document. No dependency, no route restructuring, and the spec cannot drift from validation because both read the same objects.

The cost is hand-writing the OpenAPI skeleton: paths, methods, security schemes, response codes. That is perhaps 150 lines of literal, and it is the part that changes least.

The spec is served at `/api/v1/openapi.json` and committed at `docs/api/openapi.json`, so a diff shows up in review when a response shape changes. A CI check regenerates and fails on a difference — the same discipline as a lockfile.

> `@hono/zod-validator` has been installed and imported nowhere since the scaffold commit. `02-read-api.md` is its first use. Worth noting only because it is evidence about how long unused API infrastructure has sat here, which is the thing this series is fixing.

## The Claude plugin

A plugin bundle so a recruiter connects the workspace by pasting a key, not by editing JSON.

It carries the MCP server entry pointing at the hosted `/mcp` from `03`, and — the part that matters — **skills that encode the workflows**, not just the tools. A tool list tells a model what it *can* call. A skill tells it what a good screening pass looks like: search, read the top few, expand the ones with corroborated claims relevant to the query, cite evidence URLs when reporting, and never present an unsupported claim as a concern.

That last clause is constraint 2 appearing for the third time, in the third mechanism, at the workflow level rather than the tool or payload level. Same reason as before: whichever layer survives into the model's context, the framing comes with it.

Developer-facing docs sit at `docs/api/` — authentication, scopes, the endpoints, the error catalogue, and a page on what the verdicts mean that is written for a human integrator rather than for a model.

## Quotas and the usage view

`02` added per-key rate limits, which are a burst control. They do not bound a month. A key running at its hourly limit continuously is a spend and exposure profile nobody chose.

So: a monthly search quota per workspace, checked before the paid path, surfaced in the settings UI as a used-of-total figure rather than discovered as a 429 on the last Tuesday of the month. Reads are not quotaed — they are free per call, and `02`'s rate limit is the enumeration control.

The usage view lives beside the key manager in `/org/[orgSlug]/settings`: per key, searches and reads this period, `lastUsedAt`, and — from `llm_usage`'s `apiKeyId` and `organizationId` columns — what the searches cost. A key with a `lastUsedAt` two months old is a credential to revoke, and the view exists mainly to make that obvious.

**This is also a judgement surface, not only a meter.** "Your research agent read 400 profiles this week" is a number an admin should see and have a reaction to, and it is the workspace-side counterpart to the candidate's activity view in `05-consent-and-candidate-transparency.md`.

## Rotation

No mechanism needed, and that is the design.

Keys are named, a workspace may hold several, and each revokes independently — so rotation is: create a new key, deploy it, confirm the old key's `lastUsedAt` stops advancing, revoke it. Zero downtime, no overlap window to implement, no rotation endpoint.

What is needed is the *documentation* of that sequence, and the `lastUsedAt` display that makes step three checkable. A rotation feature would be a worse version of what the table already supports.

## Runbooks

Three failure modes are worth writing down, because each has a wrong instinct attached.

**A key leaks** — committed to a repo, pasted in a ticket. Revoke it first; it is one row and takes effect on the next request because resolution is a live lookup. Then read `api_access_log` filtered to that key to establish what was actually read, which is the question anyone affected will ask. Then rotate. The wrong instinct is investigating before revoking.

**Spend spikes.** `llm_usage` now carries `apiKeyId` and `organizationId`, so attribution is a query rather than a guess. The likely cause is a loop, not a busy recruiter — the shape distinguishes them, since a loop's inter-request gaps are uniform. Revoke, contact the workspace, adjust the quota. The wrong instinct is raising the limit to stop the errors.

**Redis is down.** Rate limiters fall back to `RateLimiterMemory` per instance, so limits become per-instance rather than global — looser, not absent. Search intent and query embedding caches miss, so cost goes up and latency goes up while correctness holds. `04-write-verbs.md`'s note idempotency degrades to at-least-once. The wrong instinct is failing requests closed: none of these is a correctness failure, and the `enableOfflineQueue: false` and insurance-limiter choices already in the codebase are what make degradation the default.

## Versioning

`/api/v1` puts the version in the path from day one, which is the easy half. The half that matters to anyone building against it is the commitment, and this is where it gets written down: **when v2 ships, v1 answers for at least six months, and breaking changes never land inside a version.** Additive fields are not breaking; removing a field, changing a type, and narrowing an enum are.

The verdict-to-polarity map is explicitly part of the contract. A new `ClaimVerdict` member is additive; changing what `Unsupported` maps to is not, and would be a v2.

## Files added / changed

| File | Change |
|---|---|
| `scripts/dev/build-openapi.ts` | **new** — `z.toJSONSchema()` over the route table |
| `docs/api/openapi.json` | **new** — committed, regenerated in CI |
| `docs/api/README.md` | **new** — auth, scopes, endpoints |
| `docs/api/verdicts.md` | **new** — what the verdicts mean, for a human integrator |
| `docs/api/errors.md` | **new** — the error-code catalogue |
| `server/routes/v1-openapi.ts` | **new** — serves the spec |
| `plugin/` | **new** — Claude plugin manifest, MCP server entry, screening skills |
| `src/server/db/schema.ts` | monthly quota counter, or a Redis-backed equivalent |
| `src/lib/constants/agent-access.ts` | `AGENT_MONTHLY_SEARCH_QUOTA` |
| `src/server/services/agent-access/read-key-usage.ts` | **new** |
| `src/app/org/[orgSlug]/components/api-usage-panel.tsx` | **new** |
| `package.json` | an `openapi:build` script |
| `.env.example` | any new variable, and a note on the Hono host |
| `docs/runbooks/agent-access.md` | **new** — the three above |
| `tests/unit/agent-access/openapi-spec.test.ts` | **new** — every v1 route appears; regeneration is stable |

## Key decisions

**Generate OpenAPI from Zod v4 natively rather than adopting `@hono/zod-openapi`.** No dependency, no route restructuring, and the spec is derived from the same schemas that validate — so it cannot drift.

**Commit the spec and check it in CI.** A generated artefact nobody reviews is a generated artefact nobody notices changing.

**The plugin ships skills, not just tools.** Workflow-level framing is the third layer of the same defence.

**Monthly quota per workspace, rate limit per key.** Different questions: one bounds the bill, one bounds the burst.

**No rotation mechanism.** Named, independently revocable keys already make rotation a documented sequence.

**Six-month v1 support after v2, written down before anyone depends on it.**

## Rejected alternatives

- **`@hono/zod-openapi`.** Restructures every route to produce a document Zod v4 can already produce.
- **Hand-writing the OpenAPI document.** Drifts from the schemas within one PR of shipping.
- **Generating the spec at request time only.** Nothing to review; a breaking change ships silently.
- **A rotation endpoint with an overlap window.** Reimplements what having several named keys already gives.
- **Quotaing reads as well as searches.** Reads are free per call; `02`'s rate limit is the enumeration control, and a monthly read cap would break a legitimate high-volume integration for no cost reason.
- **Failing closed when Redis is down.** Turns a degradation into an outage, against the grain of every choice already in the codebase.

## Verification

1. `bun run check` passes.
2. `bun run openapi:build` is idempotent, and the committed spec matches; CI fails on a difference.
3. Every route registered in `server/index.ts` under `/api/v1` appears in the spec — asserted from the route table, so a new route cannot be forgotten.
4. A generated client from the spec authenticates and completes a search.
5. Installing the plugin in a clean Claude client and pasting a key yields a working search with no other configuration.
6. Exceeding the monthly quota returns a distinct error code from the rate limiter's, and the settings UI showed the approach before it happened.
7. Revoking a key takes effect on the next request.
8. With Redis stopped: searches still succeed, limits become per-instance, and nothing 500s.

## Open questions

- **Is the Hono server publicly reachable today?** It runs on `:4000` behind the `Dockerfile`, serving webhooks and the Inngest handler. Whether it has a public hostname, a TLS terminator and edge rate limiting in front of it is an infrastructure question this series has assumed rather than checked, and every other PR depends on the answer.
- **Does `/api/v1` belong on the web app's domain?** Auth is bearer, so there is no cookie or CORS reason for it. A subdomain is tidier and is a DNS and certificate decision rather than a code one.
- **What is the monthly quota, and is it per plan?** There is no billing in the product, so it is a single number for now. It becomes a pricing question the moment there is a plan to attach it to.
- **Should the plugin ship a candidate-side variant?** The whole series is recruiter-side by decision. A candidate skill — "which of my claims are unsupported, and what would fix that" — reuses the credential design unchanged and pairs with the shipped resume-revision flow. Out of scope, and it is the most obvious next series.
- **Do the docs get a public home?** `docs/api/` in the repo serves an integrator with repo access. A public reference is a different artefact with a different maintenance cost, and it is not needed before there is a second consumer.
