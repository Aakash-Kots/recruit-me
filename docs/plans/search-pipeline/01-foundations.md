# 01 — Foundations

## Goal

Put in place everything the rest of the pipeline assumes exists: the pgvector extension, user roles and profile tables, the OpenRouter and Voyage clients, and a typed, observable Inngest setup.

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

### Enums

Per `.claude/rules/database.md`, each of these is declared twice with identical string values.

`src/server/db/schema.ts`:

```ts
export const userRoleEnum = pgEnum("user_role", ["candidate", "business"]);
```

`src/lib/enums/user.ts`:

```ts
/** Which side of the marketplace a user is on. */
export enum UserRole {
  Candidate = "candidate",
  Business = "business",
}
```

### Tables

The `user` table gains a role. The README describes a UI that is "role-aware end to end — routing, navigation, and permissions all branch on which role the signed-in user holds," but no role column exists today. This is where it lands.

```ts
// Added to the existing Better Auth user table.
role: userRoleEnum("role").notNull().default("candidate"),
```

Then two profile tables, each keyed 1:1 to a user:

```ts
export const candidateProfile = pgTable("candidate_profile", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  headline: text("headline"),
  location: text("location"),
  yearsExperience: integer("years_experience"),
  isSearchable: boolean("is_searchable").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const businessProfile = pgTable("business_profile", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  companyName: text("company_name").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
```

`isSearchable` is deliberately **default `false`**. A candidate appears in recruiter search only after explicitly opting in. Defaulting to `true` would mean the first GitHub connection silently publishes someone into a hiring marketplace.

Row types go in `src/server/db/types.ts` alongside the existing `User`:

```ts
export type CandidateProfile = InferSelectModel<typeof candidateProfile>;
export type BusinessProfile = InferSelectModel<typeof businessProfile>;
```

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`. Never run these autonomously.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `userRoleEnum`, `role` column, `candidate_profile`, `business_profile` |
| `src/lib/enums/user.ts` | **new** — `UserRole` |
| `src/server/db/types.ts` | `CandidateProfile`, `BusinessProfile` row types |
| `src/server/ai/openrouter.ts` | **new** — OpenRouter client singleton |
| `src/server/ai/structured-completion.ts` | **new** — schema-validated call wrapper |
| `src/server/ai/voyage.ts` | **new** — Voyage client |
| `src/lib/constants/models.ts` | **new** — per-stage model IDs |
| `src/lib/constants/openrouter.ts` | **new** — shared provider preferences |
| `src/env.ts` | `OPENROUTER_API_KEY`, `VOYAGE_API_KEY` |
| `.env.example` | same two, documented |
| `src/lib/constants/inngest-events.ts` | first real event-name constants |
| `src/lib/schemas.ts` | first real Zod schemas (Inngest event payloads) |
| `workers/workflows/inngest-client.ts` | typed event schemas + Sentry middleware |
| `src/lib/auth-client.ts` | fix undeclared env var (see below) |

Add dependencies: `openai`. Voyage has no official TypeScript SDK — call its REST API with `fetch` from `src/server/ai/voyage.ts`.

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
| `deepseek/deepseek-v4-pro` | $1.60 | $3.20 | 1,048,576 |
| `z-ai/glm-5.2` | $1.19 | $3.74 | 1,048,576 |
| `z-ai/glm-5.3-flash` | $0.075 | $0.25 | 1,310,720 |

> **Kimi K3 is the top open-weight model, not the cheap one.** At $3/$15 it is priced identically to Claude Sonnet 5 and only ~40% below Opus 4.8. `deepseek/deepseek-v4-pro` is roughly **4.7× cheaper on output** and benchmarks close on the analytical-reasoning tasks nearest to adjudication. **Settling Kimi K3 vs DeepSeek V4-Pro on the golden set is the highest-value item in the bake-off (see `10`)** — a wrong default here costs ~3× on the pipeline's single largest line item.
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
4. On exhaustion, throws a typed error so the calling Inngest step fails loudly rather than persisting malformed data.
5. Returns the parsed value **plus** the serving `model`, `provider`, and quantization, so callers that need provenance (`06`) can record it.

Because the wrapper owns step 1, "every call site references the provider preferences" is enforced structurally rather than by convention — the verification for it is simply that no file outside `structured-completion.ts` constructs a `provider` block.

This wrapper is the reason the rest of the pipeline can treat structured output as reliable. Without it, a single provider that treats schemas as guidance corrupts claims or verdicts with no error and no obvious symptom.

---

## Fix pre-existing env drift

Two latent issues worth folding in here rather than leaving to rot, since this PR is already touching env plumbing:

**1. Nothing imports the typed `env`.** `src/env.ts` is imported only by `scripts/dev/run-next.ts` and `scripts/dev/run-server.ts` for boot-time validation. Every runtime consumer — `db/client.ts`, `redis.ts`, `storage.ts`, `auth-config.ts`, `server/index.ts` — reads raw `process.env` with `?? ""` fallbacks. That means a missing `SUPABASE_SERVICE_ROLE_KEY` produces a confusing auth error at first upload rather than a clear failure at boot.

Migrating every consumer is out of scope. But **new** code in this pipeline imports `env` from `src/env.ts`, and the `?? ""` pattern is not extended.

**2. `src/lib/auth-client.ts:9` reads `NEXT_PUBLIC_APP_URL`, which is declared nowhere** — not in `src/env.ts`, not in `.env.example`. It silently falls back to `http://localhost:3000`, which is a production bug waiting to happen. Either declare it in the `client` block of `src/env.ts` or switch to the already-declared `NEXT_PUBLIC_API_URL`. Decide and fix.

---

## Inngest hardening

Three gaps in the current setup, all of which will hurt during ingestion.

### Sentry middleware

`workers/workflows/inngest-client.ts` carries its own warning in JSDoc: *"the serve handler swallows thrown errors for retry semantics, so a Sentry middleware is required for function failures to be reported at all."*

`@inngest/middleware-sentry` is already a dependency and is not wired. Without it, a GitHub ingestion that fails on every retry is completely invisible. Wire it before any workflow ships.

Note also that Sentry itself is declared but never initialized — `next.config.ts` calls `withSentryConfig`, but there are no `sentry.*.config.ts` files and no `instrumentation.ts`. The middleware is useless until that is fixed too.

### Typed event schemas

Currently `new Inngest({ id: "recruit-me" })` with no schemas, so event payloads are untyped at both send and receive. Wire `EventSchemas` using Zod schemas from `src/lib/schemas.ts` (per the repo rule that all schemas live there).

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

**`isSearchable` defaults to false.** Opt-in, not opt-out. See above.

**Role lives on `user`, not on a separate table.** It is a single low-cardinality value read on essentially every request for routing and permissions. A join for that would be pure overhead.

**Every LLM call goes through OpenRouter; model IDs are constants.** The open-weight field is producing frontier-grade releases roughly monthly. Treating model choice as configuration rather than integration means keeping up is a constant change, not a migration — and it makes the bake-off in `10` cheap enough to actually run.

**Provider preferences are one shared constant, never inline.** Resumes are PII. A single call site that forgets `data_collection: "deny"` sends candidate personal data to an endpoint that may train on it. Centralizing makes the omission impossible rather than merely discouraged.

**All structured calls go through `structured-completion.ts`.** Open-weight schema adherence is strong but not guaranteed, and enforcement varies by endpoint. One wrapper with validate-and-retry lets every other doc treat structured output as reliable.

---

## Rejected alternatives

- **A `pgvector`-enabling custom migration.** Rejected: violates the repo's migration rule and creates a second migration mechanism.
- **One `profile` table with a discriminator instead of `candidate_profile` / `business_profile`.** Rejected: the two have nearly disjoint columns and will diverge further. A discriminated single table would be mostly nullable columns and no integrity guarantees.
- **Calling a vendor SDK directly (Anthropic, OpenAI).** Rejected: ties the pipeline's core loop to one vendor's pricing and release cadence. Open-weight models now sit within benchmark range of frontier models at a fraction of the cost, and the field moves monthly — model choice should be a constant, not an integration.
- **The Vercel AI SDK as the client.** Rejected: its provider adapters can lag OpenRouter-specific features, and this pipeline depends on provider pinning, quantization filtering, and data-policy flags being expressible.
- **A hand-rolled fetch wrapper.** Rejected under the repo's "prefer established packages" rule — it would mean reimplementing retries, timeouts, and error typing for no gain over an OpenAI-compatible SDK.
- **Per-call provider preferences.** Rejected: a single omission silently routes resumes to a training endpoint. One shared constant makes that structurally impossible.

---

## Verification

1. `select extname, extversion from pg_extension where extname = 'vector';` returns a row, version ≥ 0.8.
2. `bun run db:generate` produces a migration containing the role enum and both profile tables; `bun run db:migrate` applies cleanly. *(User runs these.)*
3. `bun run check` passes.
4. Boot with `OPENROUTER_API_KEY` unset and confirm `bun dev` fails at env validation with a clear message, rather than at first API call.
5. Send one structured completion per configured model and confirm the schema is enforced — then send one with `require_parameters` removed and confirm it routes somewhere that ignores the schema. If both behave identically, the provider block is not being applied.
6. Confirm every configured model has a `zdr: true` + `data_collection: "deny"` endpoint available. **If Kimi K3 has none, the heavy-stage default must change before PR 04 depends on it.**
7. Inspect `usage.prompt_tokens_details.cached_tokens` on a repeated call with an identical rubric prefix; confirm it is non-zero.
8. Send a no-op Inngest event and confirm it appears in the Inngest dev server with a typed payload.
9. Throw deliberately inside a test Inngest function and confirm it reaches Sentry.

---

## Open questions

- **Can a user hold both roles?** A founder browsing candidates who is also job-hunting is not far-fetched. A single `role` column says no. If yes, this becomes a join table and should change now, before anything depends on it.
- **Should `role` be nullable until onboarding completes?** Defaulting to `candidate` means every OAuth signup is a candidate until told otherwise, which may mislabel recruiters who sign up via GitHub. A nullable role with a forced role-selection step is more honest but adds an onboarding gate.
- **Re-verify model slugs and pricing before implementing.** Confirmed against OpenRouter's models API at time of writing, but this list changes monthly. A wrong slug is a 404 on the first call; wrong pricing silently blows the budget.
- **Does `zdr: true` + `data_collection: "deny"` leave a viable endpoint for every chosen model?** Must be answered before PR 04 and PR 06 build on Kimi K3. If not, either the model changes or the data policy relaxes — and relaxing it for resume data needs an explicit decision, not a default.
- **Is Kimi K3 worth 3× DeepSeek V4-Pro for adjudication?** At $3/$15 vs $1.60/$3.20 this is the pipeline's largest cost decision. Nothing here answers it; `10`'s bake-off does.
