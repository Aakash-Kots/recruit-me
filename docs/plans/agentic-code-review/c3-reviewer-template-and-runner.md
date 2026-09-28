# C3: Reviewer template, OpenCode runner and review sandbox

**PR:** `feat(evals): reviewer template, OpenCode runner and review sandbox`. Series: [README](README.md).

## Context

This PR builds everything that runs **one review slot**. It does not build the batch workflow (C4). It adds:

- a new `reviewer-runner/` package: a small Bun program that drives one `opencode serve` process through `@opencode-ai/sdk` for one candidate's repo and writes its answer to disk;
- an E2B template, `recruit-me-reviewer`, holding the runner, a pinned OpenCode, git and `clone.sh`;
- `src/server/sandbox/e2b-review-sandbox.ts`, a thin E2B wrapper for review VMs (create, connect, run, read, write, kill);
- slot services: start one slot in a given VM, read one slot's result, and turn it into an `EvalJudgement` or a settle/fail;
- `scripts/dev/smoke-code-review.ts`, which reviews one real submission end to end, outside Inngest.

**This PR is the spike gate.** §0 lists what must be proven against the pinned OpenCode before C4 builds on it. Record each answer in this doc, under §0, in the PR. If structured output or headless permissions don't behave, the fallbacks below keep the design intact.

## Depends on

- **C1:** proxy route, `mintEvalRunToken` / `revokeEvalRunToken`, `recordEvalRunModelUsage`, `provider_sandbox_id` and `cost_nano_usd`.
- **C2:**
  - `codeQualityAgentOutputSchema`;
  - `verifyCodeLineCitations`;
  - `parseChangedLineRanges`;
  - `buildCodeReviewAgentPrompt` / `buildCodeReviewRetryPrompt`;
  - `CODE_QUALITY_AGENT_PROMPT_VERSION`.
- **Patterns:**
  - `sandbox-daemon/` (package layout, `tsconfig` `@/*` path, `e2b/build-daemon.ts`, `e2b/build-template.ts`);
  - `src/server/sandbox/e2b-sandbox-provider.ts` (E2B SDK usage);
  - `createInstallationToken` (`src/server/github/app-auth.ts:86`);
  - `findAssessmentGithubContext` (`src/server/services/assessments/helpers.ts:220`);
  - `isIgnoredDiffPath`.

## 0. Spike checklist (answer before merging)

Run each against the pinned `opencode-ai` version inside a built template, using the smoke script or `scripts/dev/inspect-workbench-sandbox.ts`-style poking.

| # | Question | If it fails |
|---|---|---|
| S1 | Does `session.prompt` with `format: { type: "json_schema", schema }` return the structured object with deepseek over `@ai-sdk/openai-compatible`? What is the response field name? | Drop `format`. The prompt ends with "Answer with one fenced ```json block matching this schema", and the runner parses the last text part. Zod + the verifier are the real gate either way. |
| S2 | Does the agent-level `steps` (or `maxSteps`) cap stop the loop and still force a final answer? | Enforce it in the runner: count tool parts via events, and `session.abort` at the cap, then send one "answer now" prompt. |
| S3 | Do `deny` permissions return an error to the model instead of prompting, so the session never hangs headless? | This is a blocker. Find the right key before C4. |
| S4 | Does `external_directory: "deny"` stop `read /review/<other>/…`, `read /etc/passwd` and `grep` outside the repo? | Per-slot unix users (§3) still hold. Treat it as defense in depth. |
| S5 | Bash matching: are `git diff HEAD; curl x`, `git diff $(id)`, `git diff --output=/tmp/x` and `git -c core.pager=sh log` all denied under the rules in §4? | Tighten the patterns, or drop bash entirely and give the agent the diff in the first prompt. Removing bash is acceptable. |
| S6 | Does `OPENCODE_CONFIG_CONTENT` override any project config, and which files does OpenCode auto-load from the repo (`AGENTS.md`, `CLAUDE.md`, `.opencode/`, `opencode.json(c)`, `.claude/`)? | This decides the quarantine list in §4. |
| S7 | With the network open, does OpenCode call anything besides the proxy (models.dev, LSP or formatter downloads, autoupdate, share, telemetry)? Use `ss -tnp`, or a `HTTPS_PROXY` logging shim. | Set the matching `OPENCODE_DISABLE_*` env or config key. List them in §4. |
| S8 | What line-number prefix does the read tool put on output? | Tighten C2's quote-prefix regex to it. |
| S9 | Memory and CPU with 8 slots running at once on 2 vCPU / 4 GiB. | Lower `CODE_REVIEW_BATCH_MAX_SIZE`, or raise the template's memory. |
| S10 | Does the proxy see `small_model` title/summary calls, and are they metered? | Set `small_model` equal to `model` (planned), or disable titles. |

## 1. Enums, types, schemas, constants, env

**`src/lib/enums/code-review.ts`** (new, TS-only):
```ts
/** How one review slot ended, as the runner writes it to outcome.json. */
export enum CodeReviewSlotOutcome {
  Completed = "completed",           // report.json holds a parsed answer (citations may still fail)
  NotReviewable = "not_reviewable",  // no reviewable changed file
  TimedOut = "timed_out",
  BudgetExhausted = "budget_exhausted", // the proxy answered 402
  AgentFailed = "agent_failed",
}
```

**Schemas** in `src/lib/schemas.ts`. These are the files the runner and server exchange, so both sides parse them:
- `codeReviewJobSchema`: `{ runId, attempt, baselineSha, headSha, systemPrompt, userPrompt, outputJsonSchema: z.record(z.string(), z.unknown()), maxSteps, deadlineAt: z.iso.datetime() }`.
- `codeReviewSlotReportSchema`:
  - `{ output: z.unknown(), attempts: int, steps: int, wasCapped: boolean, openedPaths: string[], scopePaths: string[], mergeBaseSha: string }`;
  - `output` stays `unknown` here and is parsed server-side with `codeQualityAgentOutputSchema`.
- `codeReviewCitedFilesSchema`: `z.record(z.string(), z.object({ content: z.string(), changedRanges: z.array(z.object({ start, end })) }))`.
- `codeReviewSlotOutcomeFileSchema`: `{ outcome: z.enum(CodeReviewSlotOutcome), error: z.string().max(2000).nullable(), finishedAt }`.

**Types** in `src/lib/types/code-review.ts` (new): `CodeReviewJob`, `CodeReviewSlotReport` and the others, via `z.infer`, plus:
- `ReviewSandbox`: the wrapper's method surface (§5).
- `ReviewSandboxCommand = { command; cwd?; envs?; timeoutMs; user? }`.
- `StartCodeReviewSlotInput`, `StartedCodeReviewSlot = { runId; attempt; slotIndex }`.
- `CodeReviewSlotResult`, a discriminated union on `outcome`:
  - `Completed` with `report` + `citedFiles`;
  - the other outcomes with `error`.
- `CodeReviewSlotVerdict`, a union of:
  - `{ kind: Judged; judgement: EvalJudgement; scope: CodeReviewScope }`;
  - `{ kind: Settled; settle: SettledEvalEligibility }`;
  - `{ kind: Failed; error: string }`.

  Add the TS-only `CodeReviewSlotVerdictKind` enum to `enums/code-review.ts`.
- `CodeReviewScope = { baseSha; wasTruncated; unreviewedPaths }`.

**Constants** added to `src/lib/constants/code-review.ts`. They're bundle-safe, and the runner imports them.
- `CODE_REVIEW_ROOT = "/review"`.
- `CODE_REVIEW_SLOT_USERS = ["reviewer0", …, "reviewer7"]`. Its length is the hard max batch size.
- Path builders:
  - `buildCodeReviewSlotPaths(slotIndex): CodeReviewSlotPaths`, returning `{ root, repo, out, xdg, quarantine, jobFile, systemFile, reportFile, citedFilesFile, outcomeFile }`.
  - Directories are keyed on **slot index**, not run id, so the per-slot unix user owns a stable path.
  - The pure path builder is a real helper, `src/lib/helpers/code-review/build-code-review-slot-paths.ts`, not a constant.
- `CODE_REVIEW_AGENT_MAX_STEPS = 60`.
- `CODE_REVIEW_SLOT_TIMEOUT_MS = 15 * 60_000`.
- `CODE_REVIEW_SANDBOX_TIMEOUT_MS = 25 * 60_000`.
- `CODE_REVIEW_CLONE_TIMEOUT_MS = 2 * 60_000`.
- `CODE_REVIEW_SLOT_BASE_PORT = 4100`. Slot n listens on `4100 + n`, on 127.0.0.1 only.
- `CODE_REVIEW_QUARANTINED_PATHS`: the list from S6, starting as `[".opencode", "opencode.json", "opencode.jsonc", "AGENTS.md", "CLAUDE.md", ".claude"]`.
- `CODE_REVIEW_AGENT_TEMPERATURE = 0.1`.
- `CODE_REVIEW_ERROR_TAIL_CHARS = 2000`.

**Env** (`src/env.ts` server section + `.env.example`):
- `E2B_REVIEWER_TEMPLATE_ID: z.string().min(1).optional()`. It's optional so a checkout without the reviewer still boots. The sandbox module throws `ReviewSandboxConfigurationError` when it's unset.
- The proxy base is derived from `WORKBENCH_API_PUBLIC_URL` (already optional), so no new variable is needed.

**Errors** in `src/lib/errors/code-review.ts` (new):
- `ReviewSandboxConfigurationError`: template or public URL missing. Non-retriable.
- `ReviewSandboxError`: E2B create, connect or command failed. Retriable.
- `CodeReviewCloneUnavailableError`: the fetch of head or baseline failed with "not our ref" or "repository not found". This settles `CompareUnavailable`.
- `CodeReviewBaselineMissingError`: the assessment has no `baselineSha`. This settles `NoBaseline`.

## 2. `reviewer-runner/` package

```text
reviewer-runner/
  package.json            name recruit-me-reviewer-runner; deps: @opencode-ai/sdk (exact pin), opencode-ai (exact pin, for the template)
                           devDeps: @types/bun, e2b; scripts: typecheck, test, build, build:template
  tsconfig.json           copy of sandbox-daemon/tsconfig.json (paths @/* → ../src/*)
  index.ts                entry: parse argv --slot <n>, run, always write outcome.json
  scope/list-review-scope.ts        git diff --name-status / -U0 → scope paths, ignored paths, changed ranges
  scope/quarantine-agent-config.ts  move CODE_REVIEW_QUARANTINED_PATHS out of the working tree
  opencode/build-slot-config.ts     the OpenCode config object for one slot (§4)
  opencode/run-review-session.ts    start server, prompt, verify, one retry, collect stats
  opencode/read-session-stats.ts    opened paths, step count, capped flag from session.messages
  output/write-slot-files.ts        report.json, cited-files.json, then outcome.json last
  e2b/build-review-runner.ts        Bun.build → dist/runner.js (mirror build-daemon.ts)
  e2b/build-template.ts             (§3)
  e2b/clone.sh                      (§3)
  tests/*.test.ts                   bun test: scope parsing on fixture repos, config shape, outcome ordering
```

Add a root script, `"reviewer:check": "cd reviewer-runner && bun install --frozen-lockfile && bunx tsc --noEmit && bun test && bun run e2b/build-review-runner.ts"`.

Then wire it into `scripts/check.sh`: add `reviewer` to `PHASE1_CHECKS` and to the final `CHECKS` list, and add `"bun run reviewer:check"` to `PHASE1_COMMANDS`. Add `reviewer-runner` to the root `tsconfig.json` `exclude`.

**Runner flow** (`index.ts` → `runReviewSession`). The process runs as the slot user with cwd `paths.repo`. Its env comes from the launch command:
- `REVIEW_RUN_TOKEN`;
- `REVIEW_PROXY_URL`;
- `XDG_CONFIG_HOME` / `XDG_DATA_HOME` / `XDG_CACHE_HOME` / `XDG_STATE_HOME` under `paths.xdg`;
- `HOME=paths.xdg`;
- `GIT_PAGER=cat`;
- `GIT_CONFIG_NOSYSTEM=1`;
- the `OPENCODE_*` flags from S7.

The flow:
1. Parse `paths.jobFile` with `codeReviewJobSchema`. Set a timer for `deadlineAt`.
2. **Scope.**
   - Run `git diff --name-status -M --no-color <baseline> HEAD` and drop deletions and `isIgnoredDiffPath` matches, which gives `scopePaths` and `ignoredPaths`.
   - Run `git diff -U0 -M --no-color <baseline> HEAD`, then `parseChangedLineRanges`.
   - `scopePaths` empty → outcome `NotReviewable`, exit 0.
3. **Quarantine.** Move each `CODE_REVIEW_QUARANTINED_PATHS` entry present at the repo root to `paths.quarantine`. The agent can still review them with `git show HEAD:<path>`; the user prompt says so. Verification reads content via `git show HEAD:<path>` (step 7), never the working tree, so the move can't break a citation.
4. **Start OpenCode.** `createOpencode({ hostname: "127.0.0.1", port: CODE_REVIEW_SLOT_BASE_PORT + slot, config: buildSlotConfig(job, paths) })`, then `session.create`.
5. **Prompt.** `session.prompt({ agent: "reviewer", parts: [{ type: "text", text: job.userPrompt + renderCodeReviewScope({ scopePaths, ignoredPaths, quarantinedPaths }) }], format: { type: "json_schema", schema: job.outputJsonSchema } })`. Use the S1 fallback if needed. The system prompt is the agent's `prompt`, read from `paths.systemFile`.
6. **Verify locally.**
   - Run `codeQualityAgentOutputSchema.safeParse`.
   - Load the cited paths' content with `git show HEAD:<path>` (null if absent), then run `verifyCodeLineCitations`.
   - If the parse failed or any dimension is uncited, and `attempts < ASSESSMENT_EVAL_CITATION_ATTEMPTS`, send `buildCodeReviewRetryPrompt(feedback)` in the **same session**, with the same format, and repeat.
   - The runner's verify only drives the retry. **The server re-verifies in collect and its answer is final.**
7. **Collect stats** from `session.messages`:
   - `openedPaths` are the repo-relative paths of read-tool calls;
   - `steps` is the count of tool calls;
   - `wasCapped` is S2's cap signal.
8. **Write** `report.json` (the last answer, parsed or raw, plus stats and `scopePaths` + `mergeBaseSha` from `git merge-base`) and `cited-files.json` (only cited paths from the final answer: content + changed ranges). Then write `outcome.json` = `Completed`, **last**, atomically: write to `.tmp`, then `rename`.
9. **Failure paths** all end in `outcome.json`:
   - The deadline timer runs `session.abort`, then `TimedOut`.
   - Any error whose cause is an HTTP 402 from the provider gives `BudgetExhausted`. How it surfaces from the SDK's session error event is checked in the spike.
   - Anything else gives `AgentFailed` with the error tail, capped at `CODE_REVIEW_ERROR_TAIL_CHARS`.
   - `finally` closes the OpenCode server.

The runner imports only from `src/lib/` (schemas, verifier, parser, constants). `reviewer:check`'s bundle step fails if a server-only import sneaks in, the same guard `daemon:check` gives the daemon.

## 3. Template and clone

**`reviewer-runner/e2b/build-template.ts`** mirrors `sandbox-daemon/e2b/build-template.ts`:
- `TEMPLATE_NAME = process.env.E2B_REVIEWER_TEMPLATE_ID`, and it throws if unset. `build:template` uses `bun --env-file=../.env`.
- It requires `dist/runner.js`, reads `.bun-version`, and reads the `opencode-ai` pin from `reviewer-runner/package.json`.
- Image steps:
  - `fromBaseImage()`, then `aptInstall(["git", "curl", "xz-utils", "sudo"])`;
  - Node `22.20.0` into `/usr/local` (the same line as the daemon);
  - `setEnvs({ GIT_TERMINAL_PROMPT: "0" })`;
  - **slot users**: `for n in 0..7: useradd -m -s /bin/bash reviewer$n`, as root;
  - `mkdir -p /review /opt/reviewer` as root;
  - bun at the pinned version, installed as root into `/opt/reviewer/bun`;
  - `cd /opt/reviewer && printf '{"type":"module"}' > package.json && bun add --exact opencode-ai@<pin>`, so the os/cpu-gated linux binary is fetched **in the image**, the lesson from the Claude SDK native binary; also put `opencode` on PATH (`ln -s`);
  - copy `dist/runner.js` and `e2b/clone.sh` (0755) into `/opt/reviewer/`.
- `Template.build(template, TEMPLATE_NAME, { cpuCount: 2, memoryMB: 4096 })`.
- There is no start command. The server launches each slot.

**`reviewer-runner/e2b/clone.sh <fullName> <baselineSha> <headSha> <repoDir>`** (`set -euo pipefail`):
```sh
git init -q "$4" && cd "$4"
git config core.symlinks false        # symlinks land as plain files: nothing points into another slot
git config core.hooksPath /dev/null
git remote add origin "https://github.com/$1.git"
git fetch -q --no-tags --filter=blob:none origin "$3" "$2"   # full history, blobs on demand; never shallow
git checkout -q --detach "$3"
git diff --stat "$2" "$3" > /dev/null # lazily fetches every changed blob on both sides while auth is present
git merge-base "$2" "$3"
```
- **Auth never touches disk.** The server passes the token only in this command's env:
  - `GIT_CONFIG_COUNT=1`
  - `GIT_CONFIG_KEY_0=http.https://github.com/.extraheader`
  - `GIT_CONFIG_VALUE_0=AUTHORIZATION: basic <base64("x-access-token:" + token)>`
- **After exit.** No credential is left anywhere. A later lazy fetch (e.g. the agent runs `git show` on an unchanged file's old blob) fails fast because `GIT_TERMINAL_PROMPT=0`. The agent sees an error, and every file at head is already checked out.
- **The history the agent's `git log` sees** is what a partial clone gives: every commit and tree, with blobs on demand. Don't make it shallow: `merge-base` and `git log <baseline>..HEAD` need the history.
- **Classifying failures.** Exit code and stderr mapped to typed errors in the slot service:
  - "not our ref" / "Repository not found" → `CodeReviewCloneUnavailableError`;
  - anything else → `ReviewSandboxError`.

**Per-slot unix users.** Each slot's directory tree (`/review/<n>/`) is `chown reviewer<n>` and `chmod 700`, and the runner runs as `reviewer<n>`. A bash escape or a missed permission therefore still can't read another candidate's repo. That backs up S4/S5 at the OS level. The launch is:
```sh
sudo -u reviewer<n> --preserve-env=REVIEW_RUN_TOKEN,REVIEW_PROXY_URL,HOME,XDG_CONFIG_HOME,XDG_DATA_HOME,XDG_CACHE_HOME,XDG_STATE_HOME,GIT_PAGER,GIT_CONFIG_NOSYSTEM,<OPENCODE_*> \
  /opt/reviewer/bun/bin/bun /opt/reviewer/runner.js --slot <n>
```
`--preserve-env` keeps the token out of argv, and so out of `ps` for other users.

## 4. OpenCode slot config (`build-slot-config.ts`)

Passed to `createOpencode({ config })`. It's also serialised into `OPENCODE_CONFIG_CONTENT` if S6 shows that's needed for precedence. Key names are for the pinned version, and the spike confirms each one.

```ts
{
  $schema: "https://opencode.ai/config.json",
  model: `recruitme/${MODEL_ASSESSMENT_EVAL}`,
  small_model: `recruitme/${MODEL_ASSESSMENT_EVAL}`,   // S10: titles/summaries go through the allowlisted model too
  provider: {
    recruitme: {
      npm: "@ai-sdk/openai-compatible",
      name: "recruit-me proxy",
      options: { baseURL: "{env:REVIEW_PROXY_URL}", apiKey: "{env:REVIEW_RUN_TOKEN}" },
      models: { [MODEL_ASSESSMENT_EVAL]: { name: MODEL_ASSESSMENT_EVAL, limit: { context: 128_000, output: 16_000 } } },
    },
  },
  enabled_providers: ["recruitme"],
  agent: {
    reviewer: {
      mode: "primary",
      prompt: `{file:${paths.systemFile}}`,
      steps: CODE_REVIEW_AGENT_MAX_STEPS,
      temperature: CODE_REVIEW_AGENT_TEMPERATURE,
      tools: { write: false, edit: false, patch: false, webfetch: false, websearch: false, task: false, todowrite: false, todoread: false },
    },
    build: { disable: true },
    plan: { disable: true },
    general: { disable: true },
  },
  permission: {
    read: "allow", grep: "allow", glob: "allow", list: "allow",
    edit: "deny", webfetch: "deny", websearch: "deny", task: "deny", skill: "deny", question: "deny",
    external_directory: "deny",
    doom_loop: "deny",
    bash: {
      "*": "deny",
      "git diff *": "allow", "git log *": "allow", "git show *": "allow",
      "* --output*": "deny", "*-c *": "deny", "*--ext-diff*": "deny", "*--textconv*": "deny",
    },
  },
  share: "disabled",
  autoupdate: false,
  lsp: false,
  formatter: false,
  mcp: {},
  instructions: [],
}
```

- **Nothing is `ask`.** In headless mode `ask` would wait forever (S3).
- The bash deny patterns come after the allows. S5 confirms the rule order (last match wins or most specific wins) and rewrites them if needed.
- `REVIEW_PROXY_URL` is `${WORKBENCH_API_PUBLIC_URL}/api/evals/model/openrouter/v1`, built server-side.

## 5. Review sandbox module (`src/server/sandbox/e2b-review-sandbox.ts`)

This is separate from the workbench `SandboxProvider`, which carries daemon, pause/resume and worktree semantics review boxes don't have. It reads `env` inside calls.

- `createReviewSandbox({ timeoutMs }): Promise<ReviewSandbox>`:
  - `Sandbox.create(env.E2B_REVIEWER_TEMPLATE_ID, { timeoutMs, lifecycle: { onTimeout: "kill" }, metadata: { purpose: "code_review" } })`;
  - the timeout option spelling is checked against the installed `e2b` version; the workbench provider shows the pattern.
  - It throws `ReviewSandboxConfigurationError` when the template id or `WORKBENCH_API_PUBLIC_URL` is unset.
- `connectReviewSandbox({ providerSandboxId }): Promise<ReviewSandbox>`.
- `killReviewSandbox({ providerSandboxId })`: idempotent, and swallows not-found.
- `ReviewSandbox` methods:
  - `providerSandboxId`;
  - `run(command: ReviewSandboxCommand): Promise<ReviewSandboxCommandResult>`: foreground, and throws `ReviewSandboxError` on a non-zero exit with the stderr tail;
  - `launch(command)`: `background: true`, returns immediately;
  - `writeFile({ path, content })`;
  - `readFile({ path }): Promise<string | null>`: null when missing;
  - `kill()`.
- E2B errors are wrapped in `ReviewSandboxError` with a `cause`. Any command whose envs carry a secret passes `envs`, **never** interpolated into the command string.

## 6. Slot services (`src/server/services/code-review/`)

These are framework-agnostic, throw typed errors, and have no `server-only`, because C4's activities call them from Hono.

**`start-code-review-slot.ts`**, `startCodeReviewSlot({ sandbox, run: ClaimedEvalRun, slotIndex, database? }): Promise<StartedCodeReviewSlot>`:
1. `findAssessmentGithubContext` and the brief (the same join as `judgeCodeQuality`). A missing baseline throws `CodeReviewBaselineMissingError`.
2. As root: `mkdir -p` the slot paths, then `chown -R reviewer<n>`, `chmod 700`.
3. `createInstallationToken({ installationId, repositoryNames: [repoName], permissions: { contents: "read" } })`, then `sandbox.run({ command: "/opt/reviewer/clone.sh …", envs: GIT_CONFIG_*, user: reviewer via sudo, timeoutMs: CODE_REVIEW_CLONE_TIMEOUT_MS })`.
   - The token lives only in this function's scope and that command's env.
   - Failures are classified as in §3.
4. `buildCodeReviewAgentPrompt({ briefTitle, briefBody, baselineSha, headSha })`. The runner appends C2's `renderCodeReviewScope(...)` to the user prompt after its scope and quarantine steps.
5. Write `system.md` and `job.json`. `outputJsonSchema` is `z.toJSONSchema(codeQualityAgentOutputSchema)` and `deadlineAt` is now + `CODE_REVIEW_SLOT_TIMEOUT_MS`.
6. `mintEvalRunToken({ runId, attempt })`, then `sandbox.launch(...)` with the sudo line from §3. Set `provider_sandbox_id` on the run: a small guarded update, `where running and attempt`.

**`read-code-review-slot.ts`**, `readCodeReviewSlot({ sandbox, slotIndex }): Promise<CodeReviewSlotResult | null>`:
- Missing `outcome.json` → null, meaning still running. An unparsable one → `AgentFailed`.
- For `Completed`: parse `report.json` and `cited-files.json`. A missing or unparsable file → `AgentFailed("report unreadable")`.

**`src/lib/helpers/code-review/to-code-review-verdict.ts`** (pure), `toCodeReviewVerdict({ result, modelId, providerSlug }): CodeReviewSlotVerdict`:
- **`NotReviewable`** → `Settled { NotAssessable, NoReviewableFiles }`.
- **`TimedOut` / `BudgetExhausted` / `AgentFailed`** → `Failed` with a fixed sentence per outcome plus the error tail.
- **`Completed`:**
  1. Run `codeQualityAgentOutputSchema.safeParse(report.output)`. A failure → `Judged(CitationFailed, "The reviewer's answer did not match the contract: …")`.
  2. Run `verifyCodeLineCitations` over `citedFiles` + `report.scopePaths`. Any dimension uncited → `Judged(CitationFailed, …)`; otherwise → `Judged(Completed, …)`.
  3. Every `Judged` verdict carries `promptVersion: CODE_QUALITY_AGENT_PROMPT_VERSION`, the given model and provider, and `scope`:
     - `baseSha: report.mergeBaseSha`;
     - `wasTruncated: report.wasCapped`;
     - `unreviewedPaths: scopePaths − openedPaths`.

**`record-code-review-scope.ts`**, `recordCodeReviewScope({ runId, attempt, scope, database? })`: a guarded update of `baseSha` / `wasTruncated` / `unreviewedPaths`, the same guard `measureReviewDiff` uses.

**`read-eval-run-provenance.ts`**, `readEvalRunProvenance({ runId }): { modelId: string; providerSlug: string | null }`: reads the `model_id` / `provider_slug` C1's proxy stamped on the running row. It falls back to `MODEL_ASSESSMENT_EVAL` / null when the agent never reached the model.

## 7. Smoke script (`scripts/dev/smoke-code-review.ts`)

Usage is `bun scripts/dev/smoke-code-review.ts --assessment <id> [--keep]`. Don't add a package script; it's a dev tool, like the `debug-workbench-*` scripts.

1. Load the assessment's `code_quality` run on its submitted head.
2. Put it into `running` on a new attempt **without sending an event**:
   - a direct guarded update in the script: status `running`, `attempt + 1`, `startedAt`, and the C1 columns reset;
   - bumping the attempt makes any in-flight Inngest work for the old attempt a no-op.
3. `createReviewSandbox`, then `startCodeReviewSlot(slot 0)`.
4. Poll `readCodeReviewSlot` every 10s, printing elapsed time, `cost_nano_usd` and (with `--keep`) `ps`/`free` from the VM.
5. `toCodeReviewVerdict`, then print it: level, per-dimension citations with `L` ranges, rejected citations, opened vs scope paths, and cost.
6. Store for real: `recordCodeReviewScope` plus `storeEvalRunResult` / `settleEvalRun` / `failEvalRun`. The answer board then shows it.
7. `revokeEvalRunToken`. Kill the VM unless `--keep`; with it, print the sandbox id for `e2b sandbox connect`.

To reproduce S9, add `--slots <n>`, which starts the same assessment into n slots. Only slot 0's result is stored.

## 8. Tests

- **`tests/unit/code-review/to-code-review-verdict.test.ts`:**
  - every outcome → verdict mapping;
  - a schema failure → CitationFailed;
  - an uncited dimension → CitationFailed;
  - `unreviewedPaths` = scope − opened;
  - `wasTruncated` follows `wasCapped`.
- **`tests/unit/code-review/start-code-review-slot.test.ts`.** Uses a fake `ReviewSandbox` and mocks `createInstallationToken`, `mintEvalRunToken` and `findAssessmentGithubContext`. Checks:
  - the GitHub token appears only in `envs` of the clone command, and never in a command string or a written file;
  - the run token appears only in `envs` of the launch;
  - a clone "not our ref" → `CodeReviewCloneUnavailableError`;
  - no baseline → `CodeReviewBaselineMissingError`.
- **`tests/unit/code-review/read-code-review-slot.test.ts`:**
  - a missing outcome → null;
  - a bad JSON → `AgentFailed`;
  - completed with a missing report → `AgentFailed`.
- **`tests/unit/code-review/build-code-review-slot-paths.test.ts`.**
- **`reviewer-runner/tests/`:**
  - `list-review-scope` against a temp git repo built in the test (bun test can shell out to git);
  - `build-slot-config` has no `ask` anywhere and denies `edit`/`webfetch`/`external_directory`;
  - `write-slot-files` writes `outcome.json` last.

## What the user runs

1. `cd reviewer-runner && bun install && bun run build && bun run build:template`, with `E2B_REVIEWER_TEMPLATE_ID=recruit-me-reviewer` set in the root `.env`.
2. Start the stack (`bun run all`, which starts cloudflared so `WORKBENCH_API_PUBLIC_URL` resolves).
3. `bun scripts/dev/smoke-code-review.ts --assessment <a submitted assessment id>`. Then again with `--slots 8 --keep` for S9.
4. Fill in §0's answers in this doc.

## Verification

- `bun run check`, which now includes `reviewer:check`.
- The smoke run:
  - completes with a stored level and line citations that open the right lines on GitHub;
  - leaves `llm_usage` rows at stage `assessment_eval`, a non-zero `cost_nano_usd` and a null `token_hash`;
  - leaves no VM behind (`e2b sandbox list`).
- **A negative smoke:** set the cap constant to a few cents locally. The slot ends `BudgetExhausted` and the run `failed`.
