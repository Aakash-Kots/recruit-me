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
- **Deduplicate** re-triggered work with a stable `inngest.send({ id })`.
- **Step names are kebab-case** and describe the unit of work.

## Activities

- **Workflows orchestrate only.** All I/O (external API calls, DB writes) lives in `workers/activities/<domain>/<name>.ts`, exported as `execute<Name>Activity(...)`, and is called from inside `step.run(...)`.
- Keep activities pure of orchestration logic so they can be tested in isolation.
