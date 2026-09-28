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

### Answers

Local spike, 2026-09-28: OpenCode `1.18.33` (the latest release) on macOS, the runner driving a synthetic fixture repo through a logging proxy to OpenRouter. The fixture plants an `opencode.json`, root and nested `AGENTS.md`, `.opencode/tool/`, a `.env` and a symlink to `/etc/hosts`.

**Still open: S7, S9 and the negative budget smoke.** They need the built template and a running stack (see "What the user runs"). The code for all three is in place. The source already shows one S7 answer: OpenCode downloads ripgrep from GitHub when `rg` isn't on PATH, so the template apt-installs it.

- **S1: `format` is unusable.** On 1.18.28, 1.18.32 and 1.18.33, any user message carrying `format` (even `{ type: "text" }`) makes `GET /session/{id}/message` fail with `400 "Expected OutputFormatJsonSchema"`. It's an Effect Schema encode bug; the structured field would have been `info.structured`. **Taken the fallback:** no `format`. The opening turn ends with the JSON schema and "reply with exactly one ```json block", and `extract-review-answer.ts` reads the last fenced block. Per-prompt `tools` does not trigger the bug.
- **S1 follow-up, settled.** deepseek's first answer overran the then 600-char `summary` cap in 4 of 4 runs, even with the limits spelled out in words; the retry fixed it every time, but that spent the only citation retry. `ASSESSMENT_EVAL_SUMMARY_MAX_CHARS` is now 800 (summary and each rationale). If overruns persist, add a separate schema-fix turn in C4.
- **S2: `steps` is not a hard cap.** At the cap OpenCode appends a "MAXIMUM STEPS REACHED, respond with text only" message but still sends the tools. The runner counts `step-start` parts, aborts at cap + 5, and sends one tools-off "answer now" turn. With `steps: 3` the run still produced a verified answer.
- **S3: deny never hangs.** A config `deny` comes back to the model as a tool error ("The user has specified a rule which prevents you…"). OpenCode's rules are last-match-wins and no match means `ask`, so the config starts with `"*": "deny"`.
- **S4: holds for paths, not symlinks.** `read /etc/hosts` and `read ../../…/etc/hosts` are denied. But `read src/hosts-link` returned `/etc/hosts` in full: the read tool follows symlinks. **Fix:** the runner quarantines every tracked symlink (mode `120000`) as well as `core.symlinks false` in `clone.sh`.
- **S5: bash can't be made safe.** `;`, `$(…)`, `--output`, `-c core.pager` and `cat` were all denied, but `git log -1 > /tmp/x` matched `git log *` and wrote the file. OpenCode matches each command node's text, which includes a redirect only when the command is its direct child, so `{ git log; } > f` would pass any `*>*` deny too. With `--format` choosing the content, that writes `.git/config` and executes code on the next `git diff`. **Taken the fallback:** bash is denied outright. The runner writes the diff of every non-ignored change (both sides of renames, deletions included) to `.git/review-scope.diff`, and the prompt starts the agent there.
- **S6: project config is quarantined, not trusted.** No planted text reached any system message. The agent did read `PLANTED-INSTRUCTIONS.md` through the diff and flagged it as a concern instead of obeying it. The config passes through `OPENCODE_CONFIG_CONTENT` (the SDK does this), and `OPENCODE_DISABLE_PROJECT_CONFIG=1` is set. From the source, the read tool injects any `AGENTS.md` above the file it opens, so `AGENTS.md`/`CLAUDE.md` move at every depth, plus `.agents/` at the root.
- **S8: `N: `, unpadded,** inside `<path>…</path><type>file</type><content>`. C2's prefix regex already covers it.
- **S10: no side calls.** Every proxied request was the reviewer's own turn: no title or summary calls, all on the allowlisted model at temperature 0.1.
- **Budget.** The proxy's 402 surfaces as an `APIError` with `statusCode: 402`. OpenCode does not retry it, and the slot ends `budget_exhausted` after one call. An unreachable proxy, by contrast, is retried for about two minutes before the slot ends `agent_failed`.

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
- `CODE_REVIEW_QUARANTINED_ROOT_PATHS` (`.opencode`, `opencode.json(c)`, `.claude`, `.agents`) and `CODE_REVIEW_QUARANTINED_FILE_NAMES` (`AGENTS.md`, `CLAUDE.md`, moved at any depth), from S6.
- `CODE_REVIEW_SCOPE_DIFF_PATH` (`.git/review-scope.diff`) and `CODE_REVIEW_GIT_DIFF_FLAGS`, from S5.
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
  scope/quarantine-untrusted-paths.ts  move agent config (any depth) and tracked symlinks out of the working tree
  scope/write-scope-diff.ts         the non-ignored diff → .git/review-scope.diff, the agent's starting point
  scope/load-cited-files.ts         git show HEAD:<path> for each cited path, with its changed ranges
  opencode/extract-review-answer.ts the last fenced JSON block in a turn's replies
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
3. **Quarantine and diff.** Move the root config paths, `AGENTS.md`/`CLAUDE.md` at any depth, and every tracked symlink to `paths.quarantine` (S4, S6). Then write `.git/review-scope.diff` (S5). What the candidate changed in a moved file is in that diff. Verification reads content via `git show HEAD:<path>` (step 6), never the working tree, so the move can't break a citation.
4. **Start OpenCode.** `createOpencode({ hostname: "127.0.0.1", port: CODE_REVIEW_SLOT_BASE_PORT + slot, config: buildSlotConfig(job, paths) })`, then `session.create`.
5. **Prompt.** `session.promptAsync({ agent: "reviewer", parts: [{ type: "text", text: job.userPrompt + renderCodeReviewScope(…) + the answer format } ] })`, then poll until idle. There is no `format` (S1): the answer format is the JSON schema and "reply with exactly one ```json block". The system prompt is the agent's `prompt`, read from `paths.systemFile`.
6. **Verify locally.**
   - Run `codeQualityAgentOutputSchema.safeParse`.
   - Load the cited paths' content with `git show HEAD:<path>` (null if absent), then run `verifyCodeLineCitations`.
   - If the parse failed or any dimension is uncited, and `attempts < ASSESSMENT_EVAL_CITATION_ATTEMPTS`, send `buildCodeReviewRetryPrompt(feedback)` in the **same session**, with a reminder of the answer format, and repeat.
   - The runner's verify only drives the retry. **The server re-verifies in collect and its answer is final.**
7. **Collect stats** from `session.messages`:
   - `openedPaths` are the repo-relative paths of read-tool calls;
   - `steps` is the count of `step-start` parts (model calls);
   - `wasCapped` is `steps >= maxSteps`, or the runner aborted past the cap (S2).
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
  - `fromBaseImage()`, then `aptInstall(["git", "curl", "xz-utils", "sudo", "ripgrep"])`; OpenCode takes `rg` from PATH and would otherwise download ripgrep from GitHub on each slot's first grep;
  - Node `22.20.0` into `/usr/local` (the same line as the daemon);
  - `setEnvs({ GIT_TERMINAL_PROMPT: "0" })`;
  - **slot users**: `for n in 0..7: useradd -m -s /bin/bash reviewer$n`, as root;
  - `mkdir -p /review /opt/reviewer` as root;
  - bun at the pinned version, installed as root into `/opt/reviewer/bun`;
  - `cd /opt/reviewer && printf '{"type":"module"}' > package.json && bun add --exact --trust opencode-ai@<pin>`, so the os/cpu-gated linux binary is fetched **in the image**, the lesson from the Claude SDK native binary. `--trust` matters: without it bun skips the postinstall that swaps in the real binary. The pin is the runner's `@opencode-ai/sdk` pin, since the SDK and CLI release in lockstep. Then `ln -sf /opt/reviewer/node_modules/.bin/opencode /usr/local/bin/opencode && opencode --version`, since `createOpencode` spawns `opencode` from PATH;
  - copy `dist/runner.js` and `e2b/clone.sh` (0755) into `/opt/reviewer/`.
- `Template.build(template, TEMPLATE_NAME, { cpuCount: 2, memoryMB: 4096, onBuildLogs: defaultBuildLogger() })`.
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
- **After exit.** No credential is left anywhere. A later lazy fetch (the runner's `git show` of a blob the prefetch missed) fails fast because `GIT_TERMINAL_PROMPT=0`, and every file at head is already checked out.
- **History.** A partial clone gives every commit and tree, with blobs on demand. Don't make it shallow: `merge-base` needs the history.
- **Classifying failures.** Exit code and stderr mapped to typed errors in the slot service:
  - "not our ref" / "Repository not found" → `CodeReviewCloneUnavailableError`;
  - anything else → `ReviewSandboxError`.

**Per-slot unix users.** Each slot's directory tree (`/review/<n>/`) is `chown reviewer<n>` and `chmod 700`, and the runner runs as `reviewer<n>`. An OpenCode escape or a missed permission therefore still can't read another candidate's repo. That backs up S4/S5 at the OS level. The launch runs as root with `cwd` set to the slot's repo:
```sh
sudo -u reviewer<n> --preserve-env=REVIEW_RUN_TOKEN,REVIEW_PROXY_URL \
  env <OPENCODE_*>='1' GIT_TERMINAL_PROMPT='0' GIT_CONFIG_NOSYSTEM='1' GIT_PAGER='cat' \
      HOME='/review/<n>/xdg' XDG_CONFIG_HOME='…' XDG_DATA_HOME='…' XDG_CACHE_HOME='…' XDG_STATE_HOME='…' \
  /opt/reviewer/bun/bin/bun /opt/reviewer/runner.js --slot <n> >> /review/<n>/out/runner.log 2>&1
```
- **Only the secrets ride `--preserve-env`.** They come in through the E2B command's `envs`, which keeps them out of argv and so out of `ps` for other users.
- **Everything else is set by `env`.** sudo's policy resets `HOME` and `PATH` whatever it's told to preserve. None of these values are secret, so they go on the command line. The clone uses the same split, preserving only the three `GIT_CONFIG_*` names.

## 4. OpenCode slot config (`build-slot-config.ts`)

Passed to `createOpencodeServer({ config })`, which serialises it into `OPENCODE_CONFIG_CONTENT`. Every key below was checked against the 1.18.33 source.

```ts
{
  model: `recruitme/${MODEL_ASSESSMENT_EVAL}`,
  small_model: `recruitme/${MODEL_ASSESSMENT_EVAL}`,
  default_agent: "reviewer",
  enabled_providers: ["recruitme"],
  provider: {
    recruitme: {
      npm: "@ai-sdk/openai-compatible",
      options: { baseURL: "{env:REVIEW_PROXY_URL}", apiKey: "{env:REVIEW_RUN_TOKEN}" },
      // A custom model defaults to temperature: false, which would drop ours.
      models: { [MODEL_ASSESSMENT_EVAL]: { temperature: true, tool_call: true, limit: { context: 128_000, output: 16_000 } } },
    },
  },
  agent: {
    build: { disable: true }, plan: { disable: true }, general: { disable: true }, explore: { disable: true },
    reviewer: { mode: "primary", prompt: `{file:${paths.systemFile}}`, steps, temperature, permission },
  },
  permission: {                        // also set at the top level
    "*": "deny",                       // first, since the last matching rule wins
    read: "allow", grep: "allow", glob: "allow",
    bash: "deny",                      // S5
    edit, task, skill, lsp, webfetch, websearch, todowrite, question, doom_loop, external_directory: "deny",
  },
  instructions: [], mcp: {}, plugin: [],
  share: "disabled", autoupdate: false, snapshot: false, formatter: false, lsp: false,
}
```

- **Nothing is `ask`.** In headless mode `ask` would wait forever (S3); `doom_loop`, `question`, `external_directory` and friends default to `ask`, so each is denied explicitly.
- `agent.tools` is deprecated; `permission` alone hides or denies tools.
- The system prompt goes in via `{file:}` because OpenCode expands `{env:}` across inline config but never inside file content.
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
  - `run(command: ReviewSandboxCommand): Promise<ReviewSandboxCommandResult>`: foreground. A non-zero exit **resolves** with its exit code and stderr, so the slot service can classify a clone failure; only an E2B failure throws;
  - `launch(command)`: `background: true` with `timeoutMs: 0`, returns immediately;
  - `writeFile({ path, content, user })`, written as `user`;
  - `readFile(path): Promise<string | null>`: read as root, null when missing;
  - `kill()`.
- E2B errors are mapped: an auth failure, or a missing template, becomes `ReviewSandboxConfigurationError`; anything else becomes `ReviewSandboxError`, with the E2B message in its own (`AppError` has no `cause`). Any command whose envs carry a secret passes `envs`, **never** interpolated into the command string.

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

Usage is `bun scripts/dev/smoke-code-review.ts --assessment <id> [--assessment <id> …] [--keep]`. Don't add a package script; it's a dev tool, like the `debug-workbench-*` scripts.

1. Load the assessment's `code_quality` run on its submitted head.
2. Put it into `running` on a new attempt **without sending an event**:
   - a direct guarded update in the script: status `running`, `attempt + 1`, `startedAt`, and the C1 columns reset;
   - bumping the attempt makes any in-flight Inngest work for the old attempt a no-op.
3. `createReviewSandbox`, then `startCodeReviewSlot`, one slot per assessment. A slot that fails to start fails its run.
4. Poll `readCodeReviewSlot` every 10s, printing elapsed time, `cost_nano_usd` and (with `--keep`) `ps`/`free` from the VM.
5. `toCodeReviewVerdict`, then print it: level, per-dimension citations with `L` ranges, rejected citations, opened vs scope paths, and cost.
6. Store for real: `recordCodeReviewScope` plus `storeEvalRunResult` / `settleEvalRun` / `failEvalRun`. The answer board then shows it.
7. `revokeEvalRunToken`. Kill the VM unless `--keep`; with it, print the sandbox id for `e2b sandbox connect`.

To reproduce S9, pass n distinct submitted assessments; each gets its own slot, and every result is stored. The same assessment can't fill several slots: a run holds one proxy token (`token_hash`), so each extra slot's mint would revoke the one before it.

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
  - completed with a missing report → `AgentFailed`;
  - completed with both files → `Completed`.
- **`tests/unit/code-review/build-code-review-slot-paths.test.ts`.**
- **`reviewer-runner/tests/`:**
  - `list-review-scope` against a temp git repo built in the test (bun test can shell out to git);
  - `build-slot-config` has no `ask` anywhere and denies `edit`/`webfetch`/`external_directory`;
  - `write-slot-files` writes `outcome.json` last.

## What the user runs

1. `cd reviewer-runner && bun install && bun run build && bun run build:template`, with `E2B_REVIEWER_TEMPLATE_ID=recruit-me-reviewer` set in the root `.env`.
2. Start the stack (`bun run all`, which starts cloudflared so `WORKBENCH_API_PUBLIC_URL` resolves).
3. `bun scripts/dev/smoke-code-review.ts --assessment <a submitted assessment id>`. Then again with eight distinct `--assessment` ids and `--keep` for S9.
4. Fill in §0's answers in this doc.

## Verification

- `bun run check`, which now includes `reviewer:check`.
- The smoke run:
  - completes with a stored level and line citations that open the right lines on GitHub;
  - leaves `llm_usage` rows at stage `assessment_eval`, a non-zero `cost_nano_usd` and a null `token_hash`;
  - leaves no VM behind (`e2b sandbox list`).
- **A negative smoke:** set the cap constant to a few cents locally. The slot ends `BudgetExhausted` and the run `failed`.
