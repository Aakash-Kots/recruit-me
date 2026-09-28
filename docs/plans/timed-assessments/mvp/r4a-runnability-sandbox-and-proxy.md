# R4a — Runnability sandbox, runner and model proxy

**PR:** `feat(evals): runnability sandbox, runner and model proxy`. Split: [07](../07-mvp-pr-split.md). Design: [06](../06-evals.md) §5.

> **Partly shipped by [agentic-code-review](../../agentic-code-review/README.md).** The model proxy, run tokens and the `cost_nano_usd` / `provider_sandbox_id` / `token_hash` columns shipped in C1, OpenAI-compatible. The `recruit-me-reviewer` template and `reviewer-runner/` shipped in C3. R4a now adds the Anthropic passthrough to that proxy and reuses the reviewer template and runner, with one VM per candidate because runnability executes code.

## Context

Runnability is the only eval that runs candidate code. It gives a Claude Agent SDK agent a Bash tool inside an E2B sandbox and asks it to install, build, test, start the project, and try the brief's core flow. This PR builds everything that job needs, but no eval yet:

- **a template and a runner.** A new `reviewer-runner/` package, and the `recruit-me-reviewer` E2B template that holds it;
- **a server-side sandbox module** that is separate from the workbench `SandboxProvider`;
- **a model proxy on Hono** that holds `ANTHROPIC_API_KEY`, authenticates a token scoped to one run, meters spend and enforces the per-run cap;
- **token mint and revoke** services, plus the per-run schema columns;
- **a dev script** that runs a canned job end to end, so the whole stack is proven before any Inngest code depends on it.

[R4b](r4b-runnability-eval.md) adds the Inngest function, the real prompt and citation resolution. Nothing here is reachable from the product. The only callers are the dev script and the proxy route, which rejects every request unless a `running` runnability run exists.

**The credential rule shapes every choice below:**
- The Anthropic key never enters the sandbox.
- The GitHub installation token enters for one clone command only, before any candidate code has run.
- No secret is returned from an Inngest step. R4b enforces this by doing all of it inside one step.
- **Candidate code can read the run token.** The Bash tool inherits the CLI's environment, which includes the token. The token is worth at most the rest of one run's cap. It only works while that run is `running`, only on two paths, and only for allowlisted models.

## Depends on

- **R1** ([r1-eval-pipeline-code-quality.md](r1-eval-pipeline-code-quality.md)):
  - `assessment_eval_run`, `AssessmentEvalRunStatus` and `AssessmentEval.Runnability`, which R1 declares up front with the other three;
  - `LlmCallStage.AssessmentEval`;
  - `src/lib/constants/assessment-evals.ts`, `src/lib/enums/assessment-evals.ts`, `src/lib/types/assessment-evals.ts` and `src/lib/errors/assessment-evals.ts`;
  - `evalLevelSchema` and the `buildEvalJudgeOutputSchema({ dimensionKey, citation })` factory in `src/lib/schemas.ts`;
  - `rerunEvalRun` in `src/server/services/assessment-evals/rerun-eval-run.ts`;
  - `ASSESSMENT_EVALS_AVAILABLE`, which leaves runnability out until R4b appends it.
- **Workbench 02 / 06b:**
  - the `sandbox-daemon/` package layout, and its `e2b/build-daemon.ts` + `e2b/build-template.ts` pair, both copied here;
  - the precedent of passing envs per command in `e2b-sandbox-provider.ts`;
  - the rule, recorded in the daemon's `build-template.ts`, that the SDK's os/cpu-gated native binary must be installed next to the bundle. Without it, `query()` prints "Native CLI binary for linux-x64 not found" to stderr and turns hang silently.
- **Observability:** `recordLlmUsage` and `LlmUsageRecord` (`src/server/observability/record-llm-usage.ts`, `src/lib/types/ai.ts`).
- **Dev stack:** the cloudflared tunnel that `scripts/dev/run-dev-stack.ts` starts when `WORKBENCH_API_PUBLIC_URL` is unset.

### Needs from R1

- **`rerunEvalRun` resets the new columns.** R1 resets a run in one update with an explicit list of nulled columns. R4a adds four entries to that list: `report = null`, `token_hash = null`, `provider_sandbox_id = null` and `cost_nano_usd = 0`. A re-run is a deliberate human action, so it gets a fresh cap, while `llm_usage` keeps the history. This is the only R1 lifecycle service the runnability track touches.
- **Store and fail stay untouched.** The proxy only authenticates a token on a `running` run, so every exit through `storeEvalRunResult`, `settleEvalRun` or `failEvalRun` disables the token in the same write. `revokeEvalRunToken` is tidy-up, not the guard.
- **R1's factory adds a `.superRefine`.** Zod 4 refuses `.extend()` on a refined object, so `runnabilityReportSchema` nests the judge output (`{ judgement, steps, tests, notAssessableReason }`) instead of extending it. R1 needs no change.
- **Runnability stays out of `ASSESSMENT_EVALS_AVAILABLE` until R4b.** No runnability row is ever created before a handler exists. The dev script writes its own row (below).

## Reconciliation with what shipped (read before coding)

06 and 07 were written against the codebase in general terms. Here is what the code actually says:

1. **There is no price table.** Every `costNanoUsd` in `llm_usage` today comes from OpenRouter's reported `usage.cost` (`read-openrouter-usage.ts`). The Anthropic API returns tokens, not cost. This PR adds the repo's first price table and a pure pricing helper. The per-run cap depends on both.
2. **`llm_usage` has no run or correlation column.** Rows land with `stage = assessment_eval`, but the only per-run spend is `assessment_eval_run.cost_nano_usd`. That is fine: the proxy is its only writer.
3. **Token hashing is solved already, and not only in workbench.** `hashDaemonToken` lives in the service-private `src/server/services/workbench/helpers.ts`. The shared `src/lib/helpers/common/to-sha256-hex.ts` computes the same lowercase SHA-256 hex. Use `toSha256Hex` and leave workbench untouched.
4. **The daemon uses no SDK hooks.** `claude-code-agent-provider.ts` maps streamed messages. The runner is the repo's first `hooks` user, so check the hook shapes against the pinned `sdk.d.ts` (0.3.269):
   - `BashOutput` has **no exit code**: it carries `stdout`, `stderr`, `interrupted`, `timedOutAfterMs?` and `backgroundTaskId?`.
   - A nonzero exit arrives as `PostToolUseFailure`, with `error: string`.
5. **Committed hooks would capture the reviewer.** 08a commits `.claude/settings.json`, whose hooks report to `/api/harness`, into every assessment repository. The daemon passes `settingSources: ["project"]`. The runner must pass `settingSources: []`, or the reviewer's own session would be ingested as candidate telemetry. The same setting keeps out a candidate-authored `CLAUDE.md`.
6. **The workbench template installs claude twice, and the reviewer template uses only the SDK copy.** `curl claude.ai/install.sh` in `sandbox-daemon/e2b/build-template.ts` exists for the candidate's terminal. The reviewer template installs only `@anthropic-ai/claude-agent-sdk-linux-x64@<pinned>` beside the bundle.
7. **There are no root workspaces.** Sub-packages are wired in by hand:
   - `daemon:check` in `package.json` and `scripts/check.sh`;
   - `exclude` in the root `tsconfig.json`;
   - `globalIgnores` in `eslint.config.mjs`.

   `reviewer-runner/` needs all three.
8. **The E2B command timeout defaults to 60 s.** `commands.run` throws `CommandExitError` on a nonzero exit, and its timeout is 60 s unless `timeoutMs` is passed. The runner command always passes an explicit timeout.

## Runner package

`reviewer-runner/` is modelled on `sandbox-daemon/`: it is a Bun bundle, it has its own `package.json`, it resolves `@/*` to `../src/*`, and it runs `bun test`.

- `package.json`:
  - the name is `recruit-me-reviewer-runner`;
  - `@anthropic-ai/claude-agent-sdk` is pinned to **`0.3.269`**, the daemon's exact pin;
  - devDeps are `@types/bun` and `e2b`;
  - the scripts are `build` (`bun run e2b/build-runner.ts`), `build:template` (`bun --env-file=../.env run e2b/build-template.ts`), `test` and `typecheck`.
- `index.ts` is the entry point. It runs once and exits:
  1. Parse `REVIEW_SANDBOX_JOB_PATH` with `reviewJobSchema`.
  2. Call `query()` with these options:
     - `prompt: job.prompt`, `cwd: REVIEW_SANDBOX_REPO_PATH`, `model: job.model`;
     - `tools: job.tools`: an explicit list (`Bash`, `Read`, `Glob`, `Grep`, `TodoWrite`). There is no `Edit` or `Write`, so the reviewer judges the code as submitted. Bash can still write files, and R4b detects that with `git status`. There is no `WebFetch`, `WebSearch` or `Task`: web tools cost unpriced server-side spend, and subagents break the one-log model;
     - `permissionMode: "bypassPermissions"` and `allowDangerouslySkipPermissions: true`;
     - `settingSources: []`, `persistSession: false`;
     - `systemPrompt: { type: "preset", preset: "claude_code", append: job.systemPromptAppend }`;
     - `maxTurns: job.maxTurns`, `maxBudgetUsd: job.maxBudgetUsd`. The latter is a second guard: the SDK prices from its own table, and the proxy is the authority;
     - `outputFormat: { type: "json_schema", schema: job.reportJsonSchema }`;
     - `hooks` from `buildCommandLogHooks`;
     - `stderr` wired to the runner's own stderr, because the native-binary failure is only ever printed there;
     - `env: process.env`. The sandbox holds no secret except the run token, which the CLI needs.
  3. On the `result` message, write `REVIEW_SANDBOX_OUTCOME_PATH` (`reviewRunnerOutcomeSchema`: outcome, `numTurns`, the SDK's `total_cost_usd`, error text). Write `REVIEW_SANDBOX_REPORT_PATH` only when `structured_output` is present. The result subtype maps to `ReviewRunnerOutcome` as follows:
     - `success` with `structured_output` → `completed`, and without it → `no_report`;
     - `error_max_turns` → `max_turns`;
     - `error_max_budget_usd` → `budget_exhausted`;
     - anything else → `execution_error`.

     A proxy 402 arrives as an execution error. R4b relabels it by reading `cost_nano_usd`.
- `command-log.ts` builds `buildCommandLogHooks({ logPath, outputTailBytes })`:
  - `PreToolUse` (matcher `Bash`) records `startedAt` against `tool_use_id`.
  - `PostToolUse` appends one line per command. The outcome is `interrupted` if `interrupted`, `timed_out` if `timedOutAfterMs` is set, and `succeeded` otherwise, with `exitCode: 0`.
  - `PostToolUseFailure` appends with `failed`. The exit code is parsed from `error` (`/exit code (\d+)/i`) or is `null`.
  - The log ref is `L:<n>`, counted from 1 in append order.
  - `stdoutTail` and `stderrTail` keep the last `outputTailBytes` bytes on a UTF-8 boundary, and set `truncated`.
  - `background: true` and no `durationMs` for `run_in_background`, which is how a started server shows up.
  - Hooks only append and always return `{}`. They never block or rewrite a tool.
- `e2b/build-runner.ts` copies `build-daemon.ts`. It writes `dist/runner.js` with target `bun` and defines `RUNNER_VERSION`.
- `__tests__/command-log.test.ts` covers the hooks in isolation with synthetic hook inputs.

**Confirm the endpoint list while building.** 06 requires it. Run the dev script with the proxy's not-found logging on and record every path the pinned CLI requests with `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`. The expected list is `/v1/messages`, plus `?beta=true` and possibly `/v1/messages/count_tokens`. Record the result in the PR description. If a path other than those two is required, the PR adds it explicitly. It never adds a wildcard.

## Template

`reviewer-runner/e2b/build-template.ts` follows `sandbox-daemon/e2b/build-template.ts` step for step, with these differences:

- The name comes from `E2B_REVIEWER_TEMPLATE_ID` (`recruit-me-reviewer`). The script throws if it is unset or if `dist/runner.js` is missing.
- apt installs `git curl xz-utils python3 python3-pip python3-venv build-essential`.
- Node `22.20.0` comes from the same tarball, plus `corepack enable` so pnpm and yarn projects install.
- Go comes from a pinned official tarball (`REVIEWER_TEMPLATE_GO_VERSION`, a file-local constant), because Debian's `golang-go` lags.
- bun's version comes from the repo-root `.bun-version`.
- `setEnvs({ GIT_TERMINAL_PROMPT: "0", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" })`.
- As root, `mkdir -p /review/out`, then `chown -R user /review`.
- In `/home/user/runner`, run `bun add --exact @anthropic-ai/claude-agent-sdk-linux-x64@${sdkVersion}`. The version is read from the runner's own `package.json` so it cannot drift. Then copy `dist/runner.js`.
- The template has no daemon, no credential helper and no curl-installed `claude`.
- Build it with `cpuCount: 2` and `memoryMB: 4096`, because builds of real projects need more than the workbench's 2048.

`.env.example` documents the build as a manual step: `cd reviewer-runner && bun install && bun run build && bun run build:template`.

## Server-side sandbox module

`src/server/sandbox/e2b-review-sandbox.ts` is separate from the workbench `SandboxProvider`, which assumes one live workbench per assessment and a daemon. Following `e2b-sandbox-provider.ts`, it reads `env` inside its calls and never at module scope.

| Export | Behaviour |
|---|---|
| `createReviewSandbox({ runId, timeoutMs })` → `ReviewSandbox` | `Sandbox.create(E2B_REVIEWER_TEMPLATE_ID, { metadata: { runId, purpose: "review" }, timeoutMs, lifecycle: { onTimeout: "kill" } })` |
| `ReviewSandbox.run({ command, cwd?, envs?, timeoutMs })` → `ReviewCommandResult` | `commands.run` with per-command `envs`. It catches `CommandExitError` and returns `{ exitCode, stdout, stderr }`, and only throws for a sandbox that is gone or misconfigured |
| `ReviewSandbox.writeFile` / `readFile` | `files.write` / `files.read`. `readFile` returns `null` for a missing file |
| `ReviewSandbox.kill()` and `killReviewSandbox({ providerSandboxId })` | These are idempotent: `SandboxNotFoundError` is swallowed. The standalone form lets R4b clean up after a retry |

- Errors are `ReviewSandboxConfigurationError` (template id, API key, public URL or Anthropic key missing) and `ReviewSandboxProvisionError`. Both are in `src/lib/errors/assessment-evals.ts`.
- `src/lib/helpers/assessment-evals/build-review-runner-envs.ts` is a pure helper. It builds exactly the per-command envs for the runner command:
  - `ANTHROPIC_BASE_URL = ${publicUrl}/api/evals/model`;
  - `ANTHROPIC_AUTH_TOKEN = <run token>`;
  - `ANTHROPIC_MODEL` and `ANTHROPIC_DEFAULT_HAIKU_MODEL`, both pinned so the CLI's background small-model calls stay on a priced model;
  - `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`.

  It never takes `ANTHROPIC_API_KEY` as input, so the key cannot reach the sandbox through this helper.

## Model proxy

`server/routes/eval-model-proxy.ts` is registered in `server/index.ts` as `app.route("/api/evals/model", evalModelProxyRoutes)`. It never imports a vendor SDK: it forwards HTTP.

**Auth.** `server/middleware/eval-run-auth.ts` (`evalRunAuthMiddleware`, `EvalRunAuthEnv`) copies `sandbox-auth.ts`:
- It reads `Authorization: Bearer`, falling back to `x-api-key`.
- It calls `authenticateEvalRunToken({ token })` in `src/server/services/assessment-evals/authenticate-eval-run-token.ts`. That service:
  - hashes the token with `toSha256Hex`;
  - selects the run `where token_hash = ? and status = running and eval = runnability`;
  - throws `EvalRunNotAuthenticatedError`, which becomes a 401;
  - throws `EvalRunBudgetExhaustedError` once `cost_nano_usd >= ASSESSMENT_EVAL_RUNNABILITY_MAX_COST_NANO_USD`, which becomes a 402.
- Only a 12-character hash prefix is logged.

**Routes.**

| Path | Behaviour |
|---|---|
| `POST /v1/messages` | Forwarded and metered |
| `POST /v1/messages/count_tokens` | Forwarded and not metered, because it is free |
| anything else | 404, with the method and path logged as `[eval-model-proxy] unproxied` |

**Forwarding.**
- The request passes `bodyLimit(EVAL_MODEL_PROXY_BODY_LIMIT_BYTES)` and a `RateLimiterMemory` keyed by run (429s are retried by the CLI).
- `model` is parsed from the body with `evalModelRequestSchema`, which is loose and reads only `model` and `stream`. A model missing from `ANTHROPIC_MODEL_PRICES` gets a 400, with a log line.
- The request is forwarded to `ANTHROPIC_API_ORIGIN + path + query`. The query string is preserved, because the CLI appends `?beta=true`. The raw body is passed through untouched.
- Headers:
  - `anthropic-version`, `anthropic-beta` and `content-type` are passed through;
  - `authorization`, `x-api-key`, `cookie` and `host` are dropped;
  - `x-api-key: env.ANTHROPIC_API_KEY` is added.
- Upstream non-2xx responses pass through as-is and are not billed. The proxy's own errors use Anthropic's error shape (`{ type: "error", error: { type, message } }`), not the repo's `{ error: { code, message } }`, so the CLI surfaces a readable reason. This deviation is deliberate and is noted in the route file.

**Metering.**
- A streaming response is piped through `EventSourceParserStream` (new dependency `eventsource-parser`) into `accumulateAnthropicStreamUsage`. That is a pure reducer: it reads `message_start.message.usage` and the cumulative `message_delta.usage.output_tokens`.
- The client-facing body is the untouched upstream bytes, split with `tee()`.
- A non-streaming response reads `usage` from the JSON.
- When the stream ends, including when the client aborts, `recordEvalRunModelUsage({ runId, modelId, usage })` runs. It:
  1. prices the usage with `priceAnthropicUsage` (in `src/lib/helpers/ai/`, integer nano-USD, cache writes split by `ephemeral_5m` / `ephemeral_1h` when present, otherwise treated as 5m);
  2. calls `recordLlmUsage` with stage `AssessmentEval` and provider slug `anthropic`. `promptTokens` is set to input + cache read + cache write, to match OpenRouter's inclusive `prompt_tokens`;
  3. updates the run with `cost_nano_usd = cost_nano_usd + n`, following `accept-join-link.ts`.
- **Overshoot is bounded, not zero.** The cap is checked before forwarding, so a run can exceed it by the cost of the requests already in flight. The SDK's `maxBudgetUsd` adds a second, client-side stop.

**Price table.** `ANTHROPIC_MODEL_PRICES` in `src/lib/constants/anthropic.ts` is keyed by model id. It stores integer nano-USD per token for input, output, cache read, 5m cache write and 1h cache write. Seed values, from Anthropic's price list:

| Model | Input | Output | Cache read | 5m write | 1h write |
|---|---|---|---|---|---|
| `claude-sonnet-5` | 2000 | 10000 | 200 | 2500 | 4000 |
| `claude-haiku-4-5` | 1000 | 5000 | 100 | 1250 | 2000 |

## Tokens

- `mint-eval-run-token.ts`: `mintEvalRunToken({ runId, attempt, database? })` generates `randomBytes(32)` as hex and sets `token_hash` on the run `where id = ? and attempt = ? and status = running`, matching R1's attempt guards. It throws `EvalRunNotRunningError` if no row matched, and returns the plaintext. The plaintext is never stored or logged.
- `revoke-eval-run-token.ts`: `revokeEvalRunToken({ runId, database? })` nulls `token_hash`. It is idempotent.
- The auth query also requires `status = running`. So a run that R1's `storeEvalRunResult`, `settleEvalRun` or `failEvalRun` moves to any other status stops authenticating immediately, even before revoke runs.

## Constants and env

- `src/lib/constants/review-sandbox.ts` holds `REVIEW_SANDBOX_JOB_PATH`, `REVIEW_SANDBOX_REPO_PATH`, `REVIEW_SANDBOX_OUT_DIR`, `REVIEW_SANDBOX_COMMAND_LOG_PATH`, `REVIEW_SANDBOX_REPORT_PATH`, `REVIEW_SANDBOX_OUTCOME_PATH`, `REVIEW_SANDBOX_RUNNER_PATH` and `REVIEW_COMMAND_LOG_REF_PREFIX`. The runner imports them through `@/`, as the daemon imports `@/lib/constants/workbench`.
- `src/lib/constants/assessment-evals.ts` (R1's file) gains:
  - `ASSESSMENT_EVAL_RUNNABILITY_MAX_COST_NANO_USD`, starting at $2;
  - `ASSESSMENT_EVAL_RUNNABILITY_TIMEOUT_MS`, starting at 20 min;
  - `ASSESSMENT_EVAL_RUNNABILITY_MODEL` (`claude-sonnet-5`) and `ASSESSMENT_EVAL_RUNNABILITY_SMALL_MODEL` (`claude-haiku-4-5`);
  - `ASSESSMENT_EVAL_RUNNABILITY_MAX_TURNS`;
  - `ASSESSMENT_EVAL_RUNNABILITY_TOOLS`;
  - `REVIEW_COMMAND_OUTPUT_TAIL_BYTES` (8 KiB).
- `server/lib/constants/eval-model-proxy.ts` holds `ANTHROPIC_API_ORIGIN`, `EVAL_MODEL_PROXY_BODY_LIMIT_BYTES` (32 MiB), `EVAL_MODEL_PROXY_RATE_LIMIT` and `EVAL_MODEL_PROXY_RATE_LIMIT_WINDOW_SECONDS`.
- `src/env.ts` gains two **optional** server vars:
  - `ANTHROPIC_API_KEY` (JSDoc: "Held by the eval model proxy only; never enters a sandbox.");
  - `E2B_REVIEWER_TEMPLATE_ID`.

  Both are optional so a stack without runnability still boots. Using runnability without them fails loudly with `ReviewSandboxConfigurationError`, or a 503 from the proxy, as `WORKBENCH_API_PUBLIC_URL` does. `.env.example` gains a `# --- Evals (runnability sandbox) ---` section.
- The proxy's public origin reuses `WORKBENCH_API_PUBLIC_URL`, so in dev it depends on cloudflared.

## Dev script

`scripts/dev/run-runnability-job.ts --assessment <id>` follows the style of the `debug-workbench-*.ts` scripts:

1. It resolves the repository, installation and `submissionHeadSha` through `findAssessmentGithubContext`. It then upserts the `(assessmentId, runnability, headSha)` row as `running` with a bumped `attempt`, writing through drizzle directly. Before R4b, `createEvalRuns` never creates runnability rows, so this script is their only writer. After R4b, it refuses to run while the Inngest function holds the row.
2. It mints a token and creates a sandbox.
3. It clones at the SHA with a one-shot installation token, using `build-review-clone-commands.ts` (below). R4b's activity uses the same helper.
4. It writes a canned job: a short "install, build, test, report" prompt that is file-local to the script, and the real `runnabilityReportSchema` as JSON Schema.
5. It runs the runner under `ASSESSMENT_EVAL_RUNNABILITY_TIMEOUT_MS`.
6. It prints the outcome, the report and the log, then kills the sandbox and revokes the token in `finally`.
7. With `--print-env`, it also runs `env` in the sandbox and prints the variable **names**, so you can check by hand that `ANTHROPIC_API_KEY` is absent.

**Clone recipe.** `src/lib/helpers/assessment-evals/build-review-clone-commands.ts` is pure: given `{ repositoryFullName, headSha, installationToken }`, it returns `ReviewCommandSpec[]`:
1. `git init`, then `git remote add origin https://github.com/<owner>/<name>.git`. The remote is tokenless by construction.
2. `git fetch --depth 1 origin <headSha>`. The token travels as `GIT_CONFIG_COUNT=1`, `GIT_CONFIG_KEY_0=http.https://github.com/.extraheader` and `GIT_CONFIG_VALUE_0=AUTHORIZATION: basic <base64(x-access-token:token)>` in **that command's envs only**. It is never in argv (visible in `/proc`), in `.git/config`, or in the sandbox environment.
3. `git checkout --detach FETCH_HEAD`.

The clone runs before any candidate code exists in the sandbox. Callers mint the token themselves with `createInstallationToken({ installationId, repositoryNames: [name] })`.

`runnabilityReportSchema` lands **here, not in R4b** (07 now says the same). The runner contract and the dev script both need it, and a canned schema would be dead code. It has the shape `{ judgement: buildEvalJudgeOutputSchema({ dimensionKey: z.enum(RunnabilityDimension), citation: logCitationSchema }), steps, tests, notAssessableReason }`, where `logCitationSchema` is `{ logRef }`. [R4b "Report"](r4b-runnability-eval.md#report) gives the field rules. `RunnabilityDimension` (`installs`, `builds`, `tests_pass`, `core_flow_works`) is TS-only, like `CodeQualityDimension`. Its level descriptors are prompt content, so they land in R4b.

## Schema changes

`assessment_eval_run` gains:

| Column | Type | Notes |
|---|---|---|
| `report` | `jsonb`, nullable | Steps and tests (R4b writes it) |
| `token_hash` | `text`, nullable | Unique index. Null outside `running` |
| `cost_nano_usd` | `bigint` (mode number), not null, default 0 | Only the proxy writes it |
| `provider_sandbox_id` | `text`, nullable | Lets a retried `run-agent` kill a sandbox an earlier attempt left behind (R4b) |

There are no enum changes. The user runs `bun run db:generate` and `bun run db:migrate`, rebased on `main` and never at the same time as another branch (07 working rules).

## Files added / changed

| Path | Change |
|---|---|
| `reviewer-runner/{package.json,tsconfig.json,index.ts,command-log.ts}` | New runner package |
| `reviewer-runner/e2b/{build-runner.ts,build-template.ts}` | Bundle and template build |
| `reviewer-runner/__tests__/command-log.test.ts` | Hook-to-log mapping |
| `package.json` | `reviewer:check` script; `eventsource-parser` dependency |
| `scripts/check.sh` | `reviewer` added to the phase-1 checks and the summary |
| `tsconfig.json`, `eslint.config.mjs` | Exclude / ignore `reviewer-runner` |
| `src/server/db/schema.ts` | Four `assessment_eval_run` columns |
| `src/env.ts`, `.env.example` | `ANTHROPIC_API_KEY`, `E2B_REVIEWER_TEMPLATE_ID` |
| `src/lib/constants/{review-sandbox,anthropic}.ts` | New |
| `src/lib/constants/assessment-evals.ts` | Runnability budget, timeout, model, tools, tail size |
| `src/lib/enums/assessment-evals.ts` | `RunnabilityDimension`; `ReviewCommandOutcome` (`succeeded`, `failed`, `interrupted`, `timed_out`); `ReviewRunnerOutcome` (`completed`, `no_report`, `max_turns`, `budget_exhausted`, `execution_error`, `timed_out`); `RunnabilityStepKind` (`install`, `build`, `test`, `start`, `brief_flow`); `RunnabilityStepOutcome` (`passed`, `failed`, `not_found`, `timed_out`) |
| `src/lib/types/{ai,assessment-evals}.ts` | `AnthropicModelPrice`, `AnthropicUsage`; `ReviewSandbox`, `ReviewCommandResult`, `ReviewCommandSpec`, `AuthenticatedEvalRun` |
| `src/lib/errors/assessment-evals.ts` | `EvalRunNotAuthenticatedError`, `EvalRunBudgetExhaustedError`, `EvalRunNotRunningError`, `ReviewSandboxConfigurationError`, `ReviewSandboxProvisionError` |
| `src/lib/schemas.ts` | `reviewJobSchema`, `reviewCommandLogEntrySchema`, `reviewRunnerOutcomeSchema`, `evalModelRequestSchema`, `logCitationSchema`, `runnabilityReportSchema` |
| `src/lib/helpers/ai/{price-anthropic-usage,accumulate-anthropic-stream-usage}.ts` | Pure, tested |
| `src/lib/helpers/assessment-evals/{build-review-runner-envs,build-review-clone-commands}.ts` | Pure, tested |
| `src/server/sandbox/e2b-review-sandbox.ts` | New |
| `src/server/services/assessment-evals/{authenticate-eval-run-token,mint-eval-run-token,revoke-eval-run-token,record-eval-run-model-usage}.ts` | New |
| `src/server/services/assessment-evals/rerun-eval-run.ts` (R1) | Also reset `report`, `token_hash`, `provider_sandbox_id` and `cost_nano_usd` |
| `server/middleware/eval-run-auth.ts`, `server/routes/eval-model-proxy.ts`, `server/lib/constants/eval-model-proxy.ts` | Proxy |
| `server/index.ts` | Mount `/api/evals/model` |
| `scripts/dev/run-runnability-job.ts` | Dev script |

## Verification

**Unit (`tests/unit/assessment-evals/`, `tests/unit/ai/`):**
- `price-anthropic-usage.test.ts`:
  - Sonnet 5 and Haiku 4.5 rows;
  - cache read and 5m/1h writes;
  - integer rounding;
  - an unknown model throws.
- `accumulate-anthropic-stream-usage.test.ts`:
  - replays a recorded SSE fixture (`tests/unit/fixtures/anthropic-stream.sse`);
  - `message_delta` is cumulative, not additive;
  - a stream cut after `message_start` still yields input tokens;
  - `ping` and `error` events are ignored.
- `authenticate-eval-run-token.test.ts`, with a mocked db as in `tests/unit/workbench/`:
  - hash lookup;
  - a non-running run → not authenticated;
  - cost at the cap → budget exhausted;
  - cost just under the cap → allowed.
- `record-eval-run-model-usage.test.ts`: the `recordLlmUsage` payload (stage, provider slug, inclusive `promptTokens`) and the increment.
- `build-review-runner-envs.test.ts`: the exact key set, and that no `ANTHROPIC_API_KEY` is present.
- `rerun-eval-run.test.ts` (R1's file, extended): a re-run nulls `report`, `token_hash` and `provider_sandbox_id`, and zeroes `cost_nano_usd`.
- `runnability-report-schema.test.ts`: the nested judgement goes through R1's refinements (a duplicate dimension fails), and `logRef` must match `L:<n>`.
- `build-review-clone-commands.test.ts`: the token appears only in the clone command's envs, never in argv or the remote URL.
- `eval-model-proxy.test.ts`, which drives the Hono app with `app.request` and a stubbed `fetch`:
  - 401 without a token;
  - 402 at the cap;
  - 404 plus a log line for `/v1/models`;
  - 400 for an unpriced model;
  - forwarded headers include `x-api-key` and exclude the client's `authorization`;
  - `?beta=true` is preserved.
- `reviewer-runner/__tests__/command-log.test.ts` (`bun test`, run by `reviewer:check`):
  - success, failure with an exit code, failure without one, interrupted, timed out and background;
  - tail truncation on a multibyte boundary;
  - sequential `L:<n>` refs.

**`bun run check`** passes, including the new `reviewer` phase-1 check.

**By hand (the user runs these; they need the live stack and E2B):**
1. `cd reviewer-runner && bun install && bun run build && bun run build:template`, with `E2B_REVIEWER_TEMPLATE_ID=recruit-me-reviewer` set.
2. Set `ANTHROPIC_API_KEY`. Start the stack, so cloudflared sets `WORKBENCH_API_PUBLIC_URL`. Run `bun run db:generate` and `bun run db:migrate`.
3. Pick a small submitted assessment in the org whose repository installs and builds.
4. `bun scripts/dev/run-runnability-job.ts --assessment <id> --print-env`. Then check:
   - the variable names printed contain no `ANTHROPIC_API_KEY`;
   - the report parses and the log has `L:` refs;
   - the Hono log shows every proxied path and no `unproxied` lines other than those you expect. Paste the list into the PR.
5. `select stage, model_id, prompt_tokens, completion_tokens, cost_nano_usd from llm_usage where stage = 'assessment_eval' order by created_at desc`: the rows landed. `assessment_eval_run.cost_nano_usd` equals their sum, and `token_hash` is null after the script exits.
6. Set the cap to one cent locally and re-run. The proxy returns 402, the runner writes an outcome with no report, and spend stops within one request.

## Open questions

- **Model choice.** The seed is `claude-sonnet-5` for cost. `claude-opus-5` is the stronger agent at 2.5× the price. The user picks, and the price table must hold whatever is chosen.
- **E2B plan limits.** A 20-minute run fits Hobby's 1-hour sandbox cap. Check memory limits against `memoryMB: 4096` on the current plan.
- **Egress.** It stays open so registries work, and the key is not in the sandbox anyway. E2B's egress rules could narrow it to registries plus the tunnel later. Credential injection at egress was considered and rejected, because it has no spend cap.
- **Production origin.** `WORKBENCH_API_PUBLIC_URL` is a quick tunnel in dev. A deployed Hono origin is needed before runnability runs anywhere else.
