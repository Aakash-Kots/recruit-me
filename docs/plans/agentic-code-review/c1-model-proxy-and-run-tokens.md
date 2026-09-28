# C1: Metered model proxy and run-scoped tokens

**PR:** `feat(evals): metered model proxy and run-scoped tokens`. Series: [README](README.md).

## Context

The reviewer agent runs inside an E2B VM beside candidate-authored files. It needs a model, but the OpenRouter key must never enter the VM. This PR adds:

- **three columns** on `assessment_eval_run`: a run-scoped token hash, a running spend and the batch VM id;
- **token services**: mint, revoke and authenticate;
- **an OpenAI-compatible proxy on Hono**. OpenCode's `@ai-sdk/openai-compatible` provider points its `baseURL` here. The proxy:
  - authenticates the run token;
  - forces the model and the ZDR provider block;
  - forwards to OpenRouter;
  - meters usage into `llm_usage` and the run's `cost_nano_usd`;
  - refuses once the run's cap is spent.

Nothing calls the proxy until C3. It rejects every request unless a `running` code-quality run holds the presented token, so shipping it alone is inert.

This is [r4a](../timed-assessments/mvp/r4a-runnability-sandbox-and-proxy.md)'s proxy, with three differences:
- it speaks the **OpenAI chat-completions** format instead of Anthropic `/v1/messages`;
- it prices from OpenRouter's reported `usage.cost`, so it needs no price table;
- it serves `code_quality` first.

r4a's Anthropic passthrough is added later, next to this one, for the Claude Agent SDK driver.

## Depends on

- `assessment_eval_run` and its lifecycle services (R1): `src/server/db/schema.ts:1988`, `src/server/services/assessment-evals/{claim,store,fail,settle,rerun}-eval-run.ts`.
- `toSha256Hex`: `src/lib/helpers/common/to-sha256-hex.ts`.
- `readOpenRouterUsage`: `src/lib/helpers/ai/read-openrouter-usage.ts`.
- `recordLlmUsage`: `src/server/observability/record-llm-usage.ts`.
- `LlmCallStage.AssessmentEval`: `src/lib/enums/ai.ts:72`.
- `OPENROUTER_PROVIDER_PREFERENCES`: `src/lib/constants/openrouter.ts:9`.
- `MODEL_ASSESSMENT_EVAL`: `src/lib/constants/models.ts:51`.
- Hono auth middleware pattern: `server/middleware/sandbox-auth.ts`.
- Route conventions (bodyLimit, `RateLimiterMemory`): `server/routes/workbench-daemon.ts`.

## 1. Schema (user runs `db:generate` + `db:migrate`)

Add to `assessmentEvalRun` in `src/server/db/schema.ts`. These are the same names r4a planned, so runnability reuses them.

```ts
/** sha256 hex of the run-scoped model-proxy token; set only while the run is running. */
tokenHash: text("token_hash"),
/** Model spend so far on this attempt, in nano-USD, written by the proxy. */
costNanoUsd: bigint("cost_nano_usd", { mode: "number" }).notNull().default(0),
/** The E2B sandbox this run's review is (or was) running in; shared across a batch. */
providerSandboxId: text("provider_sandbox_id"),
```

- Index: `uniqueIndex("assessment_eval_run_token_hash_uq").on(table.tokenHash)`. Postgres allows many NULLs under a unique index.
- **`rerunEvalRun`** (`rerun-eval-run.ts:62`) adds `tokenHash: null`, `costNanoUsd: 0`, `providerSandboxId: null` to its reset. A re-run is a deliberate human action, so it gets a fresh cap; `llm_usage` keeps the history.
- `storeEvalRunResult`, `settleEvalRun` and `failEvalRun` stay unchanged. A token only authenticates on a `running` row, so every exit from `running` already disables it. Revoke is tidy-up, not the guard.

## 2. Errors

In `src/lib/errors/assessment-evals.ts`, following the existing classes:

| Error | When |
|---|---|
| `EvalRunNotAuthenticatedError` | No token, an unknown hash, a run that isn't `running`, or an eval not allowed through the proxy. |
| `EvalRunBudgetExhaustedError` | `cost_nano_usd >= CODE_REVIEW_MAX_COST_NANO_USD`. |
| `EvalRunNotRunningError` | Mint found no `running` row for `(runId, attempt)`. |

## 3. Constants

**`src/lib/constants/code-review.ts`** (new; C2 and C3 add to it):
```ts
/** The most one agentic code review may spend on the model, in nano-USD ($1). */
export const CODE_REVIEW_MAX_COST_NANO_USD = 1_000_000_000;
/** The evals whose running runs may call the model proxy. */
export const EVAL_MODEL_PROXY_EVALS: readonly AssessmentEval[] = [AssessmentEval.CodeQuality];
/** The models the proxy forwards; anything else is config drift and refused. */
export const EVAL_MODEL_PROXY_MODELS: readonly string[] = [MODEL_ASSESSMENT_EVAL];
```

**`server/lib/constants/eval-model-proxy.ts`** (new):
- `EVAL_MODEL_PROXY_BODY_LIMIT_BYTES`: 8 MiB. Agent turns resend the transcript, so the limit is generous.
- `EVAL_MODEL_PROXY_RATE_LIMIT` / `_WINDOW_SECONDS`: per run, e.g. 120 requests per 60s.
- `EVAL_MODEL_PROXY_UPSTREAM_TIMEOUT_MS`: 180_000.

**`src/lib/constants/openrouter.ts`:** add `OPENROUTER_API_BASE_URL = "https://openrouter.ai/api/v1"`, and use it in `src/server/ai/openrouter.ts:19` in place of the literal. That's a one-line related change, so the proxy and the SDK client can't drift.

## 4. Token services

All in `src/server/services/assessment-evals/`. They're framework-agnostic, throw typed errors, and have no `server-only`.

**`mint-eval-run-token.ts`**, `mintEvalRunToken({ runId, attempt, database? }): Promise<string>`:
- Generates `randomBytes(32).toString("hex")` and hashes it with `toSha256Hex`.
- Runs `update … set token_hash where id = runId and attempt = attempt and status = running`.
- Throws `EvalRunNotRunningError` if no row matched. Returns the plaintext.
- The caller passes the plaintext only as a sandbox command env (C3). It is never returned from an Inngest step.

**`revoke-eval-run-token.ts`**, `revokeEvalRunToken({ runId, database? })`: nulls `token_hash`. It's idempotent.

**`authenticate-eval-run-token.ts`**, `authenticateEvalRunToken({ token, database? }): Promise<AuthenticatedEvalRun>`:
- Hashes the token and selects `id, attempt, eval, cost_nano_usd` where `token_hash = ? and status = running`.
- Throws `EvalRunNotAuthenticatedError` unless the eval is in `EVAL_MODEL_PROXY_EVALS`.
- Logs only `hash.slice(0, 12)`, as `authenticate-sandbox.ts` does.
- New type in `src/lib/types/assessment-evals.ts`: `AuthenticatedEvalRun = { runId; attempt; eval: AssessmentEval; costNanoUsd: number }`.

**`record-eval-run-model-usage.ts`**, `recordEvalRunModelUsage({ runId, attempt, modelId, providerSlug, usage, database? })`:
1. Calls `recordLlmUsage({ stage: LlmCallStage.AssessmentEval, modelId, providerSlug, ...usage })`.
2. Runs one guarded update:
   ```sql
   cost_nano_usd = cost_nano_usd + ${usage.costNanoUsd ?? 0},
   model_id = ${modelId}, provider_slug = ${providerSlug}
   where id = runId and attempt = attempt and status = running
   ```
   The running total follows `record-agent-transcript.ts:238`.

Stamping `model_id` / `provider_slug` here matters for provenance. `llm_usage` has no run column, so the run row is the only place C4 can read "which model and provider actually served this review". `storeEvalRunResult` later writes the same pair from the judgement, which C4 reads from these columns.

## 5. Stream usage reader (pure)

**`src/lib/helpers/ai/read-openrouter-stream-usage.ts`**, `readOpenRouterStreamUsage(events: readonly string[]): OpenRouterStreamUsage`:
- `events` are SSE `data:` payloads. It skips `[DONE]` and unparsable lines.
- It returns the last non-empty `model`, the last `provider` string (OpenRouter's upstream provider name), and `readOpenRouterUsage` of the last chunk that carried a `usage` block.
- If no usage arrived (a client abort mid-stream), usage is zeros with `costNanoUsd: null`. The row is still recorded so the attempt shows up.
- Type in `src/lib/types/ai.ts`: `OpenRouterStreamUsage = { modelId: string | null; providerSlug: string | null; usage: OpenRouterUsage }`.

## 6. Proxy route

**Schema**, in `src/lib/schemas.ts`. It's loose on purpose: the body is forwarded, not modelled.
```ts
/** The fields the eval model proxy reads off an OpenAI chat-completions body; the rest passes through. */
export const evalModelProxyRequestSchema = z.looseObject({
  model: z.string().min(1),
  stream: z.boolean().optional(),
});
```

**`server/middleware/eval-run-auth.ts`** copies `sandbox-auth.ts`:
- `EvalRunAuthEnv = { Variables: { evalRun: AuthenticatedEvalRun } }`.
- Reads `Authorization: Bearer`; the OpenCode provider sends `apiKey` there.
- Missing token or `EvalRunNotAuthenticatedError`: 401.
- `costNanoUsd >= CODE_REVIEW_MAX_COST_NANO_USD`: 402 with `EvalRunBudgetExhaustedError`. The cap is checked before forwarding, so in-flight requests can overshoot by one call.
- **Error body is OpenAI-shaped**, `{ error: { message, type, code } }`, so OpenCode surfaces it as a provider error instead of choking on our `{ error: { code, message } }`.

**`server/routes/eval-model-proxy.ts`**: `new Hono<EvalRunAuthEnv>().use("*", evalRunAuthMiddleware)`.

`POST /openrouter/v1/chat/completions`:
1. `bodyLimit(EVAL_MODEL_PROXY_BODY_LIMIT_BYTES)`, then a per-run `RateLimiterMemory` keyed on `runId` (429 + `Retry-After`).
2. `safeParse` with `evalModelProxyRequestSchema`. If the model isn't in `EVAL_MODEL_PROXY_MODELS`, return 400. OpenCode's `small_model` is configured to the same id in C3, so title and summary calls pass.
3. Build the upstream body as `{ ...parsed, provider: OPENROUTER_PROVIDER_PREFERENCES, usage: { include: true }, ...(stream ? { stream_options: { include_usage: true } } : {}) }`. **Our provider block replaces any the client sent.** That is the ZDR guarantee.
4. `fetch(`${OPENROUTER_API_BASE_URL}/chat/completions`)` with:
   - `Authorization: Bearer ${env.OPENROUTER_API_KEY}` and `content-type`;
   - `signal: AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(EVAL_MODEL_PROXY_UPSTREAM_TIMEOUT_MS)])`.

   No other client headers are forwarded (no cookie, no auth).
5. **Upstream non-2xx:** pass the status and body through, unbilled.
6. **Non-streamed 2xx:** read JSON, then `recordEvalRunModelUsage` with `readOpenRouterUsage(json.usage)`, `json.model` and `json.provider`, then return JSON.
7. **Streamed 2xx:**
   - `const [toClient, toMeter] = upstream.body.tee()`.
   - The meter branch pipes through `TextDecoderStream` and `EventSourceParserStream` (add dependency `eventsource-parser`) and collects `data` strings. In `finally`, which covers completion and client abort alike, it calls `recordEvalRunModelUsage(readOpenRouterStreamUsage(events))`.
   - Return `new Response(toClient, { status, headers: { content-type: text/event-stream, cache-control: no-cache } })`.
   - The meter promise is not awaited by the response. It is caught and logged (`[eval-model-proxy] meter failed`).

Everything else returns 404, logged as `[eval-model-proxy] unproxied <method> <path>`.

**Mount** in `server/index.ts` after the harness routes: `app.route("/api/evals/model", evalModelProxyRoutes)`. CORS only covers the frontend origin, which is fine, because the sandbox isn't a browser.

**The public URL** the sandbox uses is `${WORKBENCH_API_PUBLIC_URL}/api/evals/model/openrouter/v1`. In dev that is cloudflared, which the dev launcher already starts. C3 reads it and throws `ReviewSandboxConfigurationError` when unset.

## 7. Tests (`tests/unit/assessment-evals/`)

- **`read-openrouter-stream-usage.test.ts`:**
  - the usage chunk comes last;
  - `[DONE]` and garbage lines are skipped;
  - no usage gives zeros and null cost;
  - model and provider are picked from chunks.
- **`eval-model-proxy-route.test.ts`.** Uses `routes.request(...)`, with `vi.mock` of `@/env`, the auth service, the usage service and global `fetch`, following `tests/unit/workbench/workbench-daemon-telemetry-route.test.ts`. Cases:
  - missing bearer → 401 in the OpenAI error shape;
  - unauthenticated → 401;
  - over cap → 402;
  - wrong model → 400;
  - the forwarded body carries `OPENROUTER_PROVIDER_PREFERENCES` even when the client sent its own `provider`;
  - `usage.include` is set, and `stream_options` is set on streams;
  - non-streamed usage is recorded once;
  - streamed usage is recorded once, after the body is drained;
  - upstream 500 passes through with no usage recorded;
  - unknown path → 404.
- **`authenticate-eval-run-token.test.ts`.** Uses a mocked `database`:
  - an eval not in the allowlist is rejected;
  - the hash, not the plaintext, is queried.
- Extend **`rerun-eval-run`** tests, if present, for the three reset columns.

## 8. Out of scope

- Anthropic `/v1/messages` passthrough and price table (Claude Agent SDK driver, later).
- Any caller. C3's smoke script is the first.

## Verification

- `bun run check`.
- User: `bun run db:generate` + `bun run db:migrate`. Confirm the three columns and the unique index.
- A manual curl is deferred to C3's smoke run, which mints a real token against a `running` run.
