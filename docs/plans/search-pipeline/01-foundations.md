# 01 — Foundations

## Goal

Put in place everything the rest of the pipeline assumes exists: the pgvector extension, the candidate profile table, the OpenRouter and Voyage clients, and a typed Inngest setup.

Nothing user-visible ships here. This is the PR that makes PRs 02–10 possible.

## Depends on

Nothing. This is the first PR.

---

## Prerequisite: enable pgvector (manual, one time)

**This is a human step and it blocks PR 05.** Do it first.

`CREATE EXTENSION vector` cannot be expressed in `src/server/db/schema.ts`, and `.claude/rules/database.md` forbids hand-writing migration SQL. Rather than fight that rule, treat extension enablement as what it actually is — an infrastructure step, not a schema change.

In the Supabase dashboard: **Database → Extensions → search `vector` → enable.**

Once enabled, `vector` columns and HNSW indexes are ordinary Drizzle declarations that flow through `bun run db:generate` normally. Nothing else about the migration workflow changes.

Verify before moving on:

```sql
select extname, extversion from pg_extension where extname = 'vector';
```

Record the version. pgvector 0.8+ matters for PR 07 — it added iterative index scans, which is the mitigation for filtered-ANN under-return.

---

## Schema changes

### No roles

There is no `user_role` enum, no `role` column, and no `business_profile` table. **Every user is implicitly a candidate.** See the key decision below for why, and what it costs to reverse.

### Tables

One profile table, keyed 1:1 to a user:

```ts
export const candidateProfile = pgTable("candidate_profile", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  headline: text("headline"),
  location: text("location"),
  yearsExperience: integer("years_experience"),
  isSearchable: boolean("is_searchable").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
```

`isSearchable` is deliberately **default `false`**. A candidate appears in recruiter search only after explicitly opting in. Defaulting to `true` would mean the first GitHub connection silently publishes someone into a hiring marketplace.

Two firsts for this repo, both established here:

- **Id generation.** Existing tables are Better Auth's, and it supplies their ids, so there was no precedent. `$defaultFn(() => crypto.randomUUID())` on a `text` column keeps every primary key the same type (a `uuid` column here would make joins and generic id types inconsistent), needs no new dependency, and makes `id` optional in `$inferInsert`. The trade-off is no DB-level default, so a raw `INSERT` outside Drizzle must supply an id.
- **`$onUpdate`.** The Better Auth tables omit it because Better Auth passes `updatedAt` explicitly on every write. This table is written by our own services, so without it `updated_at` silently freezes at creation time and becomes a lie. It is a client-side Drizzle hook and produces no DDL difference — but note it does *not* fire on raw SQL or in an `onConflictDoUpdate` set clause.

Row types go in `src/server/db/types.ts` alongside the existing `User`:

```ts
export type CandidateProfile = InferSelectModel<typeof candidateProfile>;
```

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`. Never run these autonomously.

---

## Profile provisioning

Nothing in the original plan said where a `candidate_profile` row comes from, yet PRs 02 and 03 both assume a `candidateProfileId` already exists. It is created at signup by a Better Auth `databaseHooks.user.create.after` hook in `src/server/auth-hooks.ts`.

**The hook must never throw.** This is not defensive style; it is the difference between a working signup and a permanently unusable email address. Verified against the pinned `better-auth@1.4.22` source:

1. `db/with-hooks.mjs` inserts the user, commits, then awaits every `after` hook **with no try/catch**. The drizzle adapter's `transaction` option defaults to `false`, so there is no enclosing transaction to roll back.
2. In `api/routes/sign-up.mjs`, a throw from the hook is caught and rethrown as `FAILED_TO_CREATE_USER` — which means **`linkAccount` never runs**.
3. The `user` row survives holding a `UNIQUE` email, with no credential account attached. The person cannot sign in and cannot re-register.

So provisioning is best-effort and logged, and the real guarantee lives at the point of use:

```ts
// src/server/services/candidate-profile/ensure-candidate-profile.ts
export async function ensureCandidateProfile(
  input: EnsureCandidateProfileInput,
): Promise<CandidateProfile>
```

Select by `userId` → insert with `onConflictDoNothing` → re-read on a lost race → throw `CandidateProfileProvisioningError` only if all three miss. Select-first is deliberate: the steady-state path costs one query and only a missing profile pays for the rest.

There is deliberately **no** `getCandidateProfile` that can return `null`. Because get-or-create is the only API, a caller cannot forget to repair, and that is what makes swallowing the hook error acceptable — a hook failure degrades to a cache miss rather than a silent data gap.

Two consequences worth recording:

- **Never set the drizzle adapter's `transaction: true`.** Better Auth exposes its transaction only through an `AsyncLocalStorage` that its own adapter reads. A service using our `db` handle would run on a different pooled connection and hit a foreign key violation against the uncommitted `user` row.
- `server/middleware/auth.ts` imports `auth-config.ts`, so the Hono server now transitively loads this service. That is fine, and is exactly why pure services must not `import "server-only"` — adding it (or `next/headers`) would break the Hono server at import time.

No backfill script ships. There is no `/login` page and no authenticated surface yet, so the user table is effectively empty and lazy repair covers whatever exists.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `candidate_profile` |
| `src/server/db/types.ts` | `CandidateProfile` row type |
| `src/server/services/candidate-profile/ensure-candidate-profile.ts` | **new** — get-or-create |
| `src/lib/errors/candidate-profile.ts` | **new** — `CandidateProfileProvisioningError` |
| `src/server/auth-hooks.ts` | **new** — never-throwing signup hook |
| `src/server/auth-config.ts` | wire `databaseHooks` |
| `src/server/ai/openrouter.ts` | **new** — OpenRouter client singleton |
| `src/server/ai/structured-completion.ts` | **new** — schema-validated call wrapper |
| `src/server/ai/voyage.ts` | **new** — Voyage client (`voyageRequest`) |
| `src/lib/constants/models.ts` | **new** — per-stage model IDs |
| `src/lib/constants/openrouter.ts` | **new** — shared provider preferences |
| `src/lib/enums/ai.ts` | **new** — `ReasoningEffort`, `VoyageInputType` |
| `src/lib/types/ai.ts` | **new** — completion input/result types |
| `src/lib/errors/ai.ts` | **new** — `StructuredCompletionError`, `VoyageRequestError` |
| `src/env.ts` | `OPENROUTER_API_KEY`, `VOYAGE_API_KEY` |
| `.env.example` | same two, documented |
| `src/lib/constants/inngest-events.ts` | first real event-name constants |
| `src/lib/schemas.ts` | first real Zod schemas (Inngest event payloads) |
| `workers/workflows/inngest-client.ts` | typed event schemas |
| `workers/activities/` | **new** — documented in `CLAUDE.md`, did not exist |
| `src/lib/auth-client.ts` | read the typed `env` instead of raw `process.env` |

Add dependencies: `openai`. Voyage has no official TypeScript SDK — call its REST API with `fetch` from `src/server/ai/voyage.ts`.

`src/server/ai/voyage.ts` ships only the authenticated `voyageRequest` primitive here; `embedDocuments` / `embedQuery` land in PR 05 and `rerankDocuments` in PR 08, since those need the model and dimension constants those PRs define.

> **The `openai` package name refers to the wire protocol, not the provider.** OpenRouter is OpenAI-API-compatible and documents this SDK as its integration path. No request in this pipeline reaches OpenAI. This note exists so nobody re-litigates it in review.

> Per `CLAUDE.md`, never install packages without asking. Confirm before adding.

---

## AI clients

Both live in `src/server/` and never in `src/lib/`, which is bundled to the client. Neither takes `import "server-only"` — Inngest workers and the Hono server must be able to import them, and `server-only` would break that.

**Every LLM call in this pipeline goes through OpenRouter.** No stage is tied to a vendor, and switching a model is a constant change rather than a migration. Given the open-weight field is currently producing a frontier-grade release roughly monthly, the architecture treats model churn as routine.

```ts
// src/server/ai/openrouter.ts
import OpenAI from "openai";

/** OpenRouter client. All LLM calls route through here — never a vendor SDK. */
export const openrouter = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: env.OPENROUTER_API_KEY,
});
```

### Provider preferences

Routing is dynamic, so the same model ID can be served by different providers at different quantizations under different data policies. One shared constant is applied to **every** call so no site can omit it:

```ts
// src/lib/constants/openrouter.ts

/** Applied to every OpenRouter call. Never construct a provider block inline. */
export const OPENROUTER_PROVIDER_PREFERENCES = {
  require_parameters: true,
  data_collection: "deny",
  zdr: true,
  quantizations: ["bf16", "fp16", "fp8"],
} as const;
```

Each field prevents a specific silent failure:

| Field | Prevents |
|---|---|
| `require_parameters: true` | Routing to an endpoint that ignores `response_format`, so schemas become suggestions |
| `data_collection: "deny"` | Sending resumes to a provider that retains or trains on them |
| `zdr: true` | Any retention at all — Zero Data Retention endpoints only |
| `quantizations` | Silently receiving an int4 build whose quality differs from what you benchmarked |

`data_collection` and `zdr` are not optional hygiene. This pipeline transmits **resumes** — names, addresses, phone numbers, full employment history. Some of the cheapest first-party endpoints are cheap partly because they retain input. Expect roughly double the headline price once constrained, and budget on that number.

### Per-stage models

```ts
// src/lib/constants/models.ts

/** Heavy reasoning: decomposition and adjudication quality gate everything downstream. */
export const MODEL_CLAIM_EXTRACTION = "moonshotai/kimi-k3";
export const MODEL_CLAIM_ADJUDICATION = "moonshotai/kimi-k3";

/** High-volume and latency-sensitive stages. */
export const MODEL_COMMIT_SUMMARY = "z-ai/glm-5.3-flash";
export const MODEL_RESUME_PARSE = "z-ai/glm-5.3-flash";
export const MODEL_QUERY_UNDERSTANDING = "z-ai/glm-5.3-flash";
export const MODEL_RESULT_SYNTHESIS = "z-ai/glm-5.3-flash";
```

| Stage | Model | `reasoning.effort` | Why |
|---|---|---|---|
| Claim extraction (04) | `moonshotai/kimi-k3` | `high` | Offline. Decomposition quality determines every downstream verdict. |
| Claim adjudication (06) | `moonshotai/kimi-k3` | `high` | Offline, and the judgement *is* the product. |
| Commit summary (05) | `z-ai/glm-5.3-flash` | `medium` | High volume, but summary quality feeds the embedding — not a place to cut. |
| Resume parse (03) | `z-ai/glm-5.3-flash` | `medium` | Natively multimodal, so it also handles scanned PDFs. |
| Query understanding (07) | `z-ai/glm-5.3-flash` | `low` | Small parse on the user-facing latency path. |
| Result synthesis (08) | `z-ai/glm-5.3-flash` | `low` | Summarizes data already computed. |

Slugs and pricing verified against OpenRouter's models API at time of writing:

| Model | Input /1M | Output /1M | Context |
|---|---|---|---|
| `moonshotai/kimi-k3` | $3.00 | $15.00 | 1,048,576 |
| `deepseek/deepseek-v4-pro-0813` | $0.66 | $1.98 | 1,048,576 |
| `z-ai/glm-5.3` | $1.40 | $4.40 | 1,310,720 |
| `z-ai/glm-5.3-flash` | $0.075 | $0.25 | 1,310,720 |

> Re-verified against OpenRouter's models API during implementation. **Two slugs in the original table did not exist:** there is no bare `deepseek/deepseek-v4-pro` (only dated `-0813`), and `z-ai/glm-5.2` has been superseded by `z-ai/glm-5.3`. The two slugs this PR actually configures — `moonshotai/kimi-k3` and `z-ai/glm-5.3-flash` — both check out at the prices above.

> **Kimi K3 is the top open-weight model, not the cheap one.** At $3/$15 it is priced identically to Claude Sonnet 5 and only ~40% below Opus 4.8. DeepSeek V4-Pro turned out to be **7.6× cheaper on output** — materially better than the ~4.7× this doc originally assumed — and benchmarks close on the analytical-reasoning tasks nearest to adjudication. **Settling Kimi K3 vs DeepSeek V4-Pro on the golden set is the highest-value item in the bake-off (see `10`)**, and the corrected pricing makes it more valuable, not less.
>
> Note also that `:batch` variants exist on OpenRouter but are priced **higher**, not lower. There is no batch discount to plan around.

### Reasoning and structured outputs

OpenRouter's request surface differs from vendor SDKs in three ways that recur throughout these docs:

```ts
{
  reasoning: { effort: "high" },        // max | xhigh | high | medium | low | minimal | none
  response_format: {
    type: "json_schema",
    json_schema: { name: "claim_adjudication", strict: true, schema },
  },
  provider: OPENROUTER_PROVIDER_PREFERENCES,
}
```

Schemas need `strict: true` **and** `additionalProperties: false` to be enforced.

**Prompt caching is automatic** on Z.AI, Moonshot, and DeepSeek — no `cache_control` breakpoints, no minimum-prefix rule to reason about. Cache metrics move to `usage.prompt_tokens_details.cached_tokens`, with `cache_write_tokens` and a `cache_discount` field alongside. The stable-rubric-first prompt layout in PRs 04, 06, and 07 still matters; it just stops being something you configure.

### Structured completion wrapper

Open-weight schema adherence is good but not guaranteed, and enforcement varies by endpoint. Every structured call routes through one wrapper rather than calling the client directly:

```ts
// src/server/ai/structured-completion.ts
// Three layers of defense: require_parameters (routing), strict (provider), Zod (ours).
```

It takes a model, messages, and a Zod schema, then:

1. **Applies `OPENROUTER_PROVIDER_PREFERENCES`** — this is the only place the provider block is constructed, so no call site can omit the data-policy or quantization guarantees.
2. Derives `response_format.json_schema` from the Zod schema with `strict: true`.
3. Parses the response against the schema; on failure, retries a bounded number of times, feeding the validation error back so the model can correct itself.
4. On exhaustion, throws `StructuredCompletionError` so the calling Inngest step fails loudly rather than persisting malformed data.
5. Returns the parsed value **plus** the serving `model` and `provider`, so callers that need provenance (`06`) can record it. Quantization is *not* returned — OpenRouter does not report it on the completion response, only the model and provider, so promising it would be inventing a field that is always null. The quantization guarantee is enforced at request time by the provider block instead.

Two implementation notes that the rest of the pipeline inherits. Zod v4's built-in `z.toJSONSchema` derives the schema, so no `zod-to-json-schema` dependency is needed; and because it does not close object nodes on its own, the wrapper walks the generated schema and sets `additionalProperties: false` with a full `required` list on every object. Strict mode is silently unenforced without that.

Because the wrapper owns step 1, "every call site references the provider preferences" is enforced structurally rather than by convention — the verification for it is simply that no file outside `structured-completion.ts` constructs a `provider` block.

This wrapper is the reason the rest of the pipeline can treat structured output as reliable. Without it, a single provider that treats schemas as guidance corrupts claims or verdicts with no error and no obvious symptom.

---

## Fix pre-existing env drift

Two latent issues worth folding in here rather than leaving to rot, since this PR is already touching env plumbing:

**1. Nothing imports the typed `env`.** `src/env.ts` is imported only by `scripts/dev/run-next.ts` and `scripts/dev/run-server.ts` for boot-time validation. Every runtime consumer — `db/client.ts`, `redis.ts`, `storage.ts`, `auth-config.ts`, `server/index.ts` — reads raw `process.env` with `?? ""` fallbacks. That means a missing `SUPABASE_SERVICE_ROLE_KEY` produces a confusing auth error at first upload rather than a clear failure at boot.

Migrating every consumer is out of scope. But **new** code in this pipeline imports `env` from `src/env.ts`, and the `?? ""` pattern is not extended.

**2. `src/lib/auth-client.ts` fell back to a raw `process.env.NEXT_PUBLIC_APP_URL`.** The variable itself was declared in `src/env.ts` and `.env.example` by commit `aceeb25`, so what remained was the untyped read and its `?? "http://localhost:3000"` fallback. Now reads the typed `env`.

---

## Inngest setup

### Error reporting is deliberately unwired

**No Sentry, no Axiom.** `workers/workflows/inngest-client.ts` previously carried a JSDoc note asking for a Sentry middleware; that note now records the actual state instead. The serve handler swallows thrown errors for retry semantics, so a function that fails every retry is visible only in the Inngest dashboard.

This is an accepted gap at this stage, not an oversight. It should be revisited before real ingestion volume, since a GitHub ingestion failing on every retry is otherwise silent. `next.config.ts`'s `withSentryConfig` call and the unused `@sentry/*` dependencies are left alone — removing them is a separate change.

### Typed event schemas

Currently `new Inngest({ id: "recruit-me" })` with no schemas, so event payloads are untyped at both send and receive.

**`EventSchemas.fromZod` does not work here.** Inngest 3.x reads Zod v3 schema internals (`_def.typeName`), and this repo mandates `zod/v4`; passing v4 schemas is a type error. The client uses `fromRecord` with payload types derived from the schemas in `src/lib/schemas.ts` via `z.infer`. Send and receive are still fully typed and the schemas remain the single source of truth — what is lost is Inngest-layer runtime validation, so a handler that needs it parses with the schema directly.

### Event name constants

`src/lib/constants/inngest-events.ts` is a placeholder `export {}`. Format is `"<domain>/<subject>.<verb>"`, referenced by constant at every call site — never inlined:

```ts
/** Fired when a candidate connects GitHub or requests a resync. */
export const INNGEST_EVENT_GITHUB_ACCOUNT_INGEST = "github/account.ingest";

/** Fired when a resume finishes uploading to storage. */
export const INNGEST_EVENT_RESUME_PARSE = "resume/document.parse";

/** Fired when new claims or new GitHub data invalidate existing verdicts. */
export const INNGEST_EVENT_CLAIMS_VERIFY = "claims/profile.verify";

/** Fired when a source row changes and its chunks need re-embedding. */
export const INNGEST_EVENT_CHUNKS_EMBED = "chunks/profile.embed";
```

Create `workers/activities/` while here. `CLAUDE.md` documents it in the directory map but it does not exist.

---

## Key decisions

**pgvector enablement is a dashboard step, not a migration.** The alternative — a Drizzle `sql` escape hatch or a custom migration step — would either violate the no-hand-written-migrations rule or add a bespoke migration path that every future contributor has to learn. An extension is infrastructure, and treating it as such keeps the schema workflow uniform.

**Roles are deferred entirely.** No `user_role` enum, no `role` column, no `business_profile`. Every user is a candidate; the business/recruiter experience is intended but unbuilt, and specifying a role-selection step and an onboarding gate now would mean designing a product surface that does not exist. The reversal cost is what makes this safe: adding roles later is a nullable column with a `default 'candidate'` and no backfill. Nothing downstream is affected either — every table in PRs 02–08 keys off `candidateProfile.id`, and none of them referenced `role` or `business_profile`.

**`isSearchable` defaults to false, and is now the only gate.** Opt-in, not opt-out. This was previously a second gate sitting behind role separation; with roles gone it is the sole thing between a user and the recruiter search index. PR 07 pushes it into the retrieval query rather than a post-filter for exactly this reason.

**The profile is a separate table, not columns on `user`.** Better Auth owns `user`; domain columns there would have to be declared as `additionalFields`, which puts `headline`, `location`, and `isSearchable` into every session payload and couples our schema to library upgrades. Keeping it separate also left PRs 02–08 untouched.

**Every LLM call goes through OpenRouter; model IDs are constants.** The open-weight field is producing frontier-grade releases roughly monthly. Treating model choice as configuration rather than integration means keeping up is a constant change, not a migration — and it makes the bake-off in `10` cheap enough to actually run.

**Provider preferences are one shared constant, never inline.** Resumes are PII. A single call site that forgets `data_collection: "deny"` sends candidate personal data to an endpoint that may train on it. Centralizing makes the omission impossible rather than merely discouraged.

**All structured calls go through `structured-completion.ts`.** Open-weight schema adherence is strong but not guaranteed, and enforcement varies by endpoint. One wrapper with validate-and-retry lets every other doc treat structured output as reliable.

---

## Rejected alternatives

- **A `pgvector`-enabling custom migration.** Rejected: violates the repo's migration rule and creates a second migration mechanism.
- **Folding the profile columns onto Better Auth's `user` table.** Rejected: requires `additionalFields`, leaking profile data into every session payload, couples domain schema to Better Auth upgrades, and would rename `candidate_profile_id` → `user_id` across PRs 02–08.
- **Keeping roles anyway, defaulting everyone to `candidate`.** Rejected: an enum with one reachable value is not a decision, it is a placeholder that invites code to branch on a distinction the product has not made. Cheaper to add later than to carry unused.
- **Enforcing the profile invariant with a DB trigger or deferred constraint.** Rejected: both need hand-written migration SQL, which the repo forbids. Get-or-create at the point of use enforces it in application code instead.
- **Calling a vendor SDK directly (Anthropic, OpenAI).** Rejected: ties the pipeline's core loop to one vendor's pricing and release cadence. Open-weight models now sit within benchmark range of frontier models at a fraction of the cost, and the field moves monthly — model choice should be a constant, not an integration.
- **The Vercel AI SDK as the client.** Rejected: its provider adapters can lag OpenRouter-specific features, and this pipeline depends on provider pinning, quantization filtering, and data-policy flags being expressible.
- **A hand-rolled fetch wrapper.** Rejected under the repo's "prefer established packages" rule — it would mean reimplementing retries, timeouts, and error typing for no gain over an OpenAI-compatible SDK.
- **Per-call provider preferences.** Rejected: a single omission silently routes resumes to a training endpoint. One shared constant makes that structurally impossible.

---

## Verification

1. `select extname, extversion from pg_extension where extname = 'vector';` returns a row, version ≥ 0.8.
2. `bun run db:generate` produces a migration containing `candidate_profile` and **no** enum type; `bun run db:migrate` applies cleanly. *(User runs these.)*
3. `bun run check` passes.
4. Grep for `userRole`, `UserRole`, `business_profile`, `businessProfile` across `src/`, `server/`, and `workers/` — zero hits. (This doc mentions them by name to record their absence; that is the only place they should appear.)
5. **Signup, email/password:** create an account and confirm a `candidate_profile` row exists with `is_searchable = false`.
6. **Signup, GitHub OAuth:** same check. This goes through `createOAuthUser`, a different code path.
7. **Hook failure isolation — the important one.** Temporarily make the profile insert throw, then sign up with email/password. Confirm signup **succeeds**, the user can sign in afterwards, and the profile appears on the next `ensureCandidateProfile` call. If signup fails instead, the try/catch is wrong and the bug is a permanently unusable email address.
8. **Idempotency:** call `ensureCandidateProfile` twice concurrently for a user with no profile; confirm exactly one row and no unique-violation throw.
9. Boot with `OPENROUTER_API_KEY` unset and confirm `bun dev` fails at env validation with a clear message, rather than at first API call.
10. Send one structured completion per configured model and confirm the schema is enforced — then send one with `require_parameters` removed and confirm it routes somewhere that ignores the schema. If both behave identically, the provider block is not being applied.
11. Confirm every configured model has a `zdr: true` + `data_collection: "deny"` endpoint available. **If Kimi K3 has none, the heavy-stage default must change before PR 04 depends on it.**
12. Inspect `usage.prompt_tokens_details.cached_tokens` on a repeated call with an identical rubric prefix; confirm it is non-zero.
13. Send a no-op Inngest event and confirm it appears in the Inngest dev server with a typed payload.

---

## Open questions

- **Nothing reports errors.** Sentry and Axiom are both out for now. Inngest failures surface only in the Inngest dashboard; server action and Hono failures go to `console.error` and nowhere else. Acceptable at this stage, but a GitHub ingestion that fails every retry is silent — revisit before real ingestion volume.
- **Should searchers be excluded from their own results?** With one role, the people being searched are the people searching. Nothing in PR 07 excludes the requesting user today. See `09-search-ui.md`; it must be settled before PR 07's retrieval query is written.
- **When does the business side get built, and does it need a role then?** Deferring was cheap precisely because nothing depends on it. Revisit when there is an actual recruiter-facing requirement rather than a README sentence.
- **Does `zdr: true` + `data_collection: "deny"` leave a viable endpoint for every chosen model?** Must be answered before PR 04 and PR 06 build on Kimi K3. If not, either the model changes or the data policy relaxes — and relaxing it for resume data needs an explicit decision, not a default.
- **Is Kimi K3 worth the premium over DeepSeek V4-Pro for adjudication?** At $3/$15 vs $0.66/$1.98 this is the pipeline's largest cost decision, and the corrected pricing widens the gap to 7.6× on output. Nothing here answers it; `10`'s bake-off does.
- **Re-verify model slugs and pricing before each change.** Verified during this PR, but the list moves monthly — two of the original four slugs had already gone stale. A wrong slug is a 404 on the first call; wrong pricing silently blows the budget.
