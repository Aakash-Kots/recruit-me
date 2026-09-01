---
paths:
  - "workers/**/*.ts"
  - "src/lib/constants/inngest-events.ts"
  - "src/server/inngest.ts"
---

# Inngest Rules

Durable background work runs on Inngest, served by the standalone Hono server at `/api/inngest`. The client lives in `workers/workflows/inngest-client.ts` and is re-exported to app code via `src/server/inngest.ts`.

## Events

- **Event names are constants** in `src/lib/constants/inngest-events.ts`, each with a JSDoc line. Format: `"<domain>/<subject>.<verb>"` (e.g. `"github/account.ingest"`).
- **Never inline a string-literal event name** at a call site — always reference the constant.

## Functions

- **One function per file**, named `<camelCase>Function`, in `workers/workflows/<domain>/<verb>.ts`.
- **Function ids are kebab-case** `"<domain>-<verb>-<noun>"` (e.g. `"github-ingest-account"`).
- **Register every function** in the flat `functions` array in `workers/workflows/functions.ts` — one explicit import per function, no globbing.
- Set `retries` explicitly. Use `cancelOn: [{ event, match: "data.<field>" }]` for user-cancellable jobs, and throw `NonRetriableError` for permanent failures.
- **`createFunction` takes three arguments** — `(options, trigger, handler)`. The SDK is v3; the two-argument `triggers:` form in the current public docs is v4 and will not compile.
- **Deduplicate** re-triggered work with a stable `inngest.send({ id })`. That bounds how often work is *enqueued*; use `singleton: { key, mode: "skip" }` to bound how many runs are *in flight*. They are different problems.
- **A guarded `onFailure`** — it is a separate function with its own retries, so a late failure can otherwise overwrite state a completed run already wrote. Scope the write to the status it expects to find.
- **Step names are kebab-case** and describe the unit of work. Key a fan-out step id on the identity of the thing it processes, never a loop index — an index shifts when an item is dropped and desynchronises memoization on replay.

## Activities

- **Workflows orchestrate only.** All I/O (external API calls, DB writes) lives in `workers/activities/<domain>/<name>.ts`, exported as `execute<Name>Activity(...)`, and is called from inside `step.run(...)`.
- Keep activities pure of orchestration logic so they can be tested in isolation.
- **Business logic belongs in `src/server/services/`, not in the activity.** An activity resolves its inputs, calls the client and the service, and returns. Logic written inside an activity cannot be unit-tested.
- **Return only what the next step needs — counts and ids, never row collections.** Inngest caps the *sum* of every step output in a run at 4 MiB, so returning fetched entities is a hard failure at scale rather than merely wasteful.
- **Never return a secret from a step.** Step output is checkpointed into run state and readable from the dashboard; re-read tokens from the database in each activity instead.
- **Step outputs are JSON.** A `Date` returned from a step arrives back as a `string`, so any type crossing a step boundary must be JSON-safe.
- **Non-activity helpers under `workers/`** live beside the activities that use them, at `workers/activities/<domain>/<descriptive-name>.ts`, with a plain camelCase export. Error translation into `NonRetriableError` / `RetryAfterError` belongs here — those types must not leak into `src/lib/` or `src/server/services/`.
- **Rate limits use `RetryAfterError`, never `step.sleepUntil`.** Steps cannot nest, and exponential backoff cannot cover a reset that may be an hour away.
