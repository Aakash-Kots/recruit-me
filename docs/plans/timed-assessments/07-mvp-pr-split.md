# 07 — MVP PR split

The area docs (01–06) describe the moving pieces. This file says which PRs build the MVP, in what order, and what each one owns. The area docs stay the source of truth for behaviour. Where this file narrows them for the MVP, it says so.

**Each PR has its own doc**, in [mvp/](mvp/) for tracks T and R and in [analytics/](analytics/) for track A. The sections below are summaries. Where a PR doc and this file disagree, the PR doc wins: each one was checked against the code and lists its deviations from this file under "Reconciliation".

## MVP scope

| In | Out (post-MVP) |
|---|---|
| A company authors a **timed** brief and issues it | Take-home deadline enforcement (02c's jobs for take-homes) |
| The candidate accepts, gets a read-only repo, and presses **Start** when ready | Source snapshots, grader-only paths, hidden tests (03) |
| The clock runs from Start. Work is **auto-collected** at time-up | Candidate-visible requirements, `checked` items (04) |
| Four platform-standard **evals** run on the collected commit (06) | Company custom reviewers, model choice, test runners (05) |
| Companies can **toggle** evals per brief | Time extensions, grace config, outage extensions |
| Results appear on the **answer board**, in **brief cohort** insights and in **role comparison** | Org-wide overview analytics, reviewer calibration harness |

## Tracks

```text
Track T (clock)      T1 ──► T2 ──► T3 ──► T4
Track R (evals)      R1 ──┬──► R3 ──► R2   engineering process, then AI collaboration
                          └──► R4a ──► R4b   runnability
Track A (analytics)  R1 ──► A1 ──► A2 ──► A3          (A2 also needs T3)
```

| PR | Title | Depends on | Schema / migration |
|---|---|---|---|
| [T1](mvp/t1-timed-format.md) | `feat(assessments): timed format on briefs and assessments` | — | yes |
| [T2](mvp/t2-ready-and-start.md) | `feat(assessments): ready state and candidate Start` | T1 | yes |
| [T3](mvp/t3-deadline-and-collect.md) | `feat(assessments): deadline jobs and shared collect path` | T2 | yes |
| [T4](mvp/t4-candidate-countdown.md) | `feat(assessments): candidate countdown and time-up states` | T3 | no |
| [R1](mvp/r1-eval-pipeline-code-quality.md) | `feat(evals): eval pipeline, storage and code-quality eval` | — | yes |
| [R2](mvp/r2-ai-collaboration-eval.md) | `feat(evals): AI-collaboration eval` | R1, R3 | no |
| [R3](mvp/r3-engineering-process-eval.md) | `feat(evals): engineering-process eval` | R1 | no |
| [R4a](mvp/r4a-runnability-sandbox-and-proxy.md) | `feat(evals): runnability sandbox, runner and model proxy` | R1 | yes |
| [R4b](mvp/r4b-runnability-eval.md) | `feat(evals): runnability eval` | R4a | no |
| [A1](analytics/a1-answer-board-evals.md) | `feat(assessments): eval results on the answer board` | R1 | no |
| [A2](analytics/a2-brief-cohort-insights.md) | `feat(assessments): brief cohort insights` | A1, T3 | no |
| [A3](analytics/a3-role-comparison.md) | `feat(roles): candidate comparison by eval` | A1 | no |

R2 depends on R3 because it reuses R3's evidence-key citation helpers (`toEvalEvidenceKey`, `resolveEvalEvidenceKeys`, `verifyEvidenceKeyCitations`). The analytics rules shared by A1–A3 are in [analytics/README.md](analytics/README.md).

### Suggested order

1. **T1 and R1 in parallel.** They share no files except `schema.ts`, `src/lib/schemas.ts` and `issue-assessment.ts` (T1 pins format, R1 pins evals).
2. **T2, R3, then A1.** R3 is the smallest eval and proves that R1's pipeline shape generalises.
3. **T3, then R2.**
4. **T4, R4a, then R4b.**
5. **A2, then A3.**

### Working rules for this series

- **Migrations are generated one branch at a time.**
  - T and R both edit `schema.ts`. `bun run db:generate` publishes to `main` (`scripts/db/migration-sync.ts`), and two branches that generate from stale schemas have clobbered each other before (migrations 0037 and 0045).
  - Rebase onto `main` before generating, and never generate on two branches at once.
  - The user runs `db:generate` + `db:migrate`. Agents never do.
- **Every new status value needs its exhaustive switches handled.**
  - `AssessmentStatus` has around 27 `case` sites.
  - `ready` must be handled in each: labels, tones, list states, candidate view, copilot, the clock resolver and ingest gates.
  - `tsc` finds the exhaustive switches but not the `if (status === …)` chains, so grep for those too.
- **The collect path is the one join point.** R1 sends `ASSESSMENT_EVALS_REQUESTED` from today's `submitAssessment`. T3 moves that send into `collectAssessment`. Whichever lands second makes the move.

---

## T1 — Timed format on briefs and assessments

Implements [01](01-assessment-format.md), narrowed for the MVP. Detailed in [mvp/t1-timed-format.md](mvp/t1-timed-format.md).

**Schema**
- New pgEnum `assessment_format` (`take_home`, `timed`), plus TS `AssessmentFormat` in `src/lib/enums/assessments.ts`.
- `assessment_brief`:
  - `format` (not null, default `take_home`);
  - `time_limit_minutes` (int, null);
  - `start_window_hours` (int, null).
- `assessment`:
  - `format` (not null, default `take_home`);
  - `time_limit_minutes`;
  - `start_window_hours` (pinned at issue);
  - `start_by` (timestamp, stamped at accept).
- Three new CHECKs: a timed row needs `time_limit_minutes` (on both tables), and a timed accepted row needs `start_by`.
- **Rewrite `assessment_open_due_at_check`** so it names only `in_progress` and `accepted` and never `ready`. It admits a timed `accepted` or `ready` row with a null `due_at`, and `in_progress` stays strict. Postgres refuses a new enum value in the same transaction that adds it, so no CHECK or index predicate may name `ready` in T2's migration.

**Start-by rule (narrows 01).**
- `start_by = acceptedAt + start_window_hours` when the brief has a window. Otherwise it is the invitation's `expiresAt`.
- In either case it is floored at `acceptedAt + ASSESSMENT_MIN_START_WINDOW_MS` (1 hour), because provisioning and the GitHub invite take time.
- The MVP has no per-issue start-by override. The issue form only previews the rule.
- A pure `resolve-start-by.ts` computes it, with tests.

**Services**
- `updateBriefSchema` gains `format`, `timeLimitMinutes` (preset-constrained: 30–240) and `startWindowHours` (1–168).
  - A `superRefine` requires a time limit when the format is timed.
  - `update-brief.ts` persists them and includes them in the version-bump decision.
- `issueAssessmentSchema` / `issue-assessment.ts`:
  - pin `format`, `time_limit_minutes` and `start_window_hours`;
  - a timed brief refuses a non-null `dueAt` with a typed error.
- `accept-assessment.ts`:
  - timed: no `dueAt`, stamp `start_by`;
  - take-home: unchanged.

**UI**
- `brief-editor.tsx`:
  - a format segmented control above the environment field;
  - when timed: time-limit presets (60 / 90 / 120 / 180) and an optional start window;
  - `deadlineDays` and `expectedHours` are hidden when timed.
- `brief-preview.tsx`: "90-minute timed assessment. Start within 3 days of accepting."
- `brief-list.tsx`: a format badge.
- `issue-assessment-form.tsx`: a timed brief hides "Due date" and previews the start-by rule.
- `assessment-acceptance.tsx`: timed copy replaces "~N hours · N days to submit".

**Until T2 lands**, issuing a timed brief throws `AssessmentTimedFormatUnavailableError`, because provisioning's `mark-in-progress` would fail the CHECK on a null `due_at`. Briefs can be authored as timed; T2 deletes the guard.

**Verification**
- Unit: `resolve-start-by`, schema refinements.
- Run `bun run check`.
- By hand: author a timed brief, issue it, accept it, and confirm `start_by` is stamped and `due_at` is null.

**Migration owed:** yes (enum, 7 columns, 3 CHECKs, a rewritten CHECK).

---

## T2 — Ready state and candidate Start

Implements [02](02-clock-and-enforcement.md) §1, §2 and §4. Detailed in [mvp/t2-ready-and-start.md](mvp/t2-ready-and-start.md).

**Schema**
- `assessment_status` gains `ready` (pgEnum + TS).
- No CHECK change: T1's rewrite already admits `ready`.
- `assessment_open_brief_candidate_idx`'s partial predicate is rewritten so it doesn't list statuses by name (a `ready` row must still count as open).

**Transitions** (`resolve-assessment-transition.ts`): add `accepted → ready`, `ready → in_progress` and `ready → cancelled`. The `expired` edges come in T3.

**Provisioning**, when the format is timed (`provision-repository.ts`):
- `load-provisioning-context.ts` loads `format`.
- `invite-candidate-collaborator.ts` invites at `pull`, via the new `ASSESSMENT_COLLABORATOR_PRE_START_PERMISSION = "pull"`. It sits beside `ASSESSMENT_COLLABORATOR_WORKING_PERMISSION` and `…_FROZEN_PERMISSION` in `src/lib/constants/assessments.ts`.
- The last step is `mark-ready` (`accepted → ready`), not `mark-in-progress`.
- Take-homes are unchanged.
- **Own-harness token expiry.**
  - `write-harness-settings.ts` falls back to `now + HARNESS_PUSH_TOKEN_TTL_MS` (30 days) when `dueAt` is null. That is every timed assessment at provisioning.
  - For timed assessments, key the expiry off `start_by + time_limit_minutes + HARNESS_REPO_TOKEN_GRACE_MS` instead. `load-provisioning-context.ts` loads `startBy` and `timeLimitMinutes` for this.
- **Ingest gate.** `is-telemetry-ingest-open.ts` opens only for `in_progress` and the post-submit grace, so `ready` stays closed. Add a test for `ready`.

**Start** (new `src/server/services/assessments/start-assessment.ts`), in this order:
1. Read the row and repository. Refuse unless:
   - status is `ready`;
   - `now < start_by`;
   - the repository status is `collaborator_accepted` (set today by `apply-member-webhook.ts`).
2. Outside any transaction, call `repos.addCollaborator(permission: push)`. For an existing collaborator this changes the permission immediately, with no new invite. If it fails, throw, and the clock hasn't started.
3. `transitionAssessment(ready → in_progress)` with `milestoneAt = now` (so `startedAt`) and `dueAt = now + time_limit_minutes`. If the guarded update loses a race, Start re-reads the row: `in_progress` is an idempotent success, and `expired` or `cancelled` re-freezes the permission and throws.
4. After commit, send `INNGEST_EVENT_ASSESSMENT_STARTED` (`"assessment/clock.started"`, `{ assessmentId, dueAt }`). T2 defines and sends it; T3 adds the consumer.

The candidate action `startTimedAssessment` in `src/app/dashboard/actions.ts` takes `startAssessmentSchema` (`{ assessmentId }`) and calls the `startAssessment` service.

**Cancel.** `cancel-assessment.ts` sends freeze from `ready` as well as from `in_progress`. Today it freezes only from `in_progress`.

**Candidate page** (`src/app/dashboard/(shell)/assessments/[assessmentId]/`):
- A new `assessment-start-screen.tsx` shows:
  - the time limit and the start-by time;
  - "the clock can't be paused";
  - what counts as the submission ("your last pushed commit on the default branch when time runs out");
  - the repository link: "you can read the starter code now; you can push once you start".
- Start stays disabled with "Accept the GitHub invite" until the repository is `collaborator_accepted`.
- Start uses a confirm dialog.

**Company surfaces**
- `ASSESSMENT_STATUS_LABELS_BY_AUDIENCE` / `ASSESSMENT_STATUS_TONES`: "Ready to start".
- The list row shows "start by …" instead of "due …".
- `ASSESSMENT_LIVE_STATUSES` gains `ready`, which the list, overview stats and detail sections read.

**Verification**
- Unit: transition table, the start-eligibility helper (`resolve-start-eligibility.ts`, pure: status, clock, repo status).
- By hand with the user's stack:
  1. Accept a timed assessment.
  2. The repository invite arrives at read.
  3. Start is disabled until you accept on github.com.
  4. Start upgrades to write, and a push succeeds.

**Migration owed:** yes (enum value, rewritten index predicate).

---

## T3 — Deadline jobs and shared collect path

Implements [02](02-clock-and-enforcement.md) §3 and §5 for timed assessments only. Detailed in [mvp/t3-deadline-and-collect.md](mvp/t3-deadline-and-collect.md).

**Schema**
- New pgEnum `assessment_collection_reason` (`submitted`, `time_expired`), plus TS.
- `assessment.collection_reason` (null until collected).
- `assessment_commit.after_deadline` (bool, default false).

**Transitions:** add `ready → expired` and `accepted → expired`. The second covers a timed assessment whose provisioning never finished before `start_by`. `in_progress → expired` stays unused (02 §3).

**Collect path.** Split `collectAssessment({ assessmentId, reason })` out of `submit-assessment.ts`:
1. Read the default-branch HEAD with the installation Octokit. This is outside any lock, because it is a network call.
2. `transitionAssessment(in_progress → submitted)` with `submissionHeadSha`, `collection_reason` and `milestoneAt = now`. The guarded update settles a race between a candidate's submit and the deadline job. The loser sees an invalid transition and returns the winner's result.
3. After commit, send the existing events (freeze, reconcile, and prompt score when instrumented) plus `ASSESSMENT_EVALS_REQUESTED` (from R1).

- Web submit calls `collectAssessment(reason: submitted)`. For timed assessments it first refuses after `dueAt + ASSESSMENT_DEADLINE_GRACE_MS` (2 min), with the existing `AssessmentDeadlinePassedError`. Web submit is the only submit path today; the CLI's submit route is unbuilt.
- Take-home submit is unchanged apart from the extraction.
- **Empty submission:** HEAD equal to `baselineSha` still transitions to `submitted`. The evals mark it `skipped` (06 §2). The Delivered card reads "Submitted: no changes".

**Jobs** (`workers/workflows/assessments/`):
- **`enforce-deadline.ts`** (`id: "assessments-enforce-deadline"`):
  - Triggered by `INNGEST_EVENT_ASSESSMENT_STARTED`, which Start sends after commit.
  - `step.sleepUntil(dueAt + grace)`.
  - It then re-reads the row. If the status is still `in_progress`, it calls `collectAssessment(time_expired)`. Otherwise it exits. It is a verifying job, so `cancelOn` is only an optimisation.
- **`expire-unstarted.ts`** (`id: "assessments-expire-unstarted"`):
  - Triggered by `INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED` (`{ assessmentId, startBy }`), which accept sends for timed assessments.
  - Sleeps until `start_by + ASSESSMENT_DEADLINE_GRACE_MS`, in hops inside the run (`listSleepHops`), because `start_by` can be up to 30 days away and Inngest caps one sleep at 7 days.
  - It then re-reads the row. If it is `accepted` or `ready`, it transitions to `expired` and sends freeze.
- **R3 handoff.** If R3 has merged, T3 fills `timing` in `load-engineering-process-inputs.ts` (see R3).
- Register both in `workers/workflows/functions.ts`. Add the events to `src/lib/constants/inngest-events.ts`, `src/lib/schemas.ts` and `workers/workflows/inngest-client.ts`.
- **Clock comparisons stay in JS** on Drizzle-read values. This sidesteps 02c's open timestamp-zone question, which only bites SQL `now()` comparisons.
- **Ops:** `scripts/ops/send-deadline-jobs.ts` (`ops:send-deadline-jobs --stuck | --assessment <id>`) re-sends both events for timed rows past their instant. Covers a lost send after commit.

**Late work.** Flag commits as `after_deadline` using the **server receive time** of the push webhook delivery, never the commit or push timestamps, because the author controls those. Commits pushed inside the grace window are part of the collected HEAD (grace is tolerance), but they are still flagged. Anything after collection is never evaluated (README constraint 3).

**Verification**
- Unit: collect race (two callers, one wins), the submit guard, the empty-submission check, late-flag classification.
- By hand, with a 2-minute test limit:
  1. Start, push, and wait. The job collects, the collaborator drops to read, and `collection_reason = time_expired`.
  2. Accept, don't start. The row expires at `start_by` + grace.

**Migration owed:** yes.

---

## T4 — Candidate countdown and time-up states

Implements [02](02-clock-and-enforcement.md) §7 and §8. UI only. Detailed in [mvp/t4-candidate-countdown.md](mvp/t4-candidate-countdown.md).

- `src/hooks/use-refresh-at-instant.ts` + `src/shared-components/refresh-at-instant.tsx` (02b's design): calls `router.refresh()` when the next boundary passes, re-arms across the browser's timer cap, and re-checks on `visibilitychange`. Mount it on the candidate page, the workbench layout and the company detail page.
- Candidate `in_progress` (timed):
  - a sticky countdown from `dueAt`, computed from server time sent with the page, not the local clock alone;
  - in-page warnings at T-15 and T-5.
- Candidate `submitted` (timed): "Time's up. Your submission was received (commit abc1234, 14:32)." It shows nothing else (README decision).
- Workbench header countdown. `openWorkbench` already refuses a non-`in_progress` status, so a `ready` timed assessment can't open it early.
- Company: list rows show "Started 14:02 · 38 min left" or "Collected at time-up". `describe-delivery.ts` and the Delivered card show `collection_reason` (a time-up collection never reads as "Late") and the count of commits pushed after time-up. `build-assessment-time-window.ts` draws the working window from `startedAt` to `dueAt`; A1 later adds the collect mark and after-deadline tail on top.

**Verification:** unit tests for the boundary helper; check the countdown and the flip by hand.

---

## R1 — Eval pipeline, storage and code-quality eval

Implements [06](06-evals.md) §1–§4 (`code_quality` only), §6 and §7. Detailed in [mvp/r1-eval-pipeline-code-quality.md](mvp/r1-eval-pipeline-code-quality.md), which also fixes the contracts R2–R4b build on: events, the per-eval function skeleton, lifecycle services, `EvalJudgement`, the judge schema factory and the shared system turn.

**Schema**
- pgEnums `assessment_eval` (`code_quality`, `ai_collaboration`, `engineering_process`, `runnability`) and `assessment_eval_run_status`, plus TS in `src/lib/enums/assessment-evals.ts`.
- `llm_call_stage` gains `assessment_eval` (pgEnum + `LlmCallStage`).
- `assessment_eval_run`, as in 06 §6, without the runnability columns (R4a adds those).
- `assessment_brief.enabled_evals` and `assessment.evals` (`assessment_eval[]`). The default is every eval. Issue pins the set.

**Pipeline**
- `ASSESSMENT_EVALS_REQUESTED`, sent from `submitAssessment` today, with id `evals-${assessmentId}-${headSha}`.
- `run-evals.ts` orchestrator.
- `ASSESSMENT_EVAL_RUN_REQUESTED`, handled by `evaluate-code-quality.ts`.
- Run lifecycle services in `src/server/services/assessment-evals/`: create runs, claim, store, fail and re-run.
- Pure, tested helpers in `src/lib/helpers/assessment-evals/`:
  - `resolve-eval-eligibility.ts`
  - `prepare-review-diff.ts`
  - `parse-diff-hunks.ts`
  - `verify-code-citations.ts`
  - `build-code-quality-messages.ts`
  - `ASSESSMENT_EVAL_IGNORED_PATHS` converges with `WORKBENCH_DIFF_IGNORED_PATHS` through one shared predicate.
- Catalog constants in `src/lib/constants/assessment-evals.ts`: labels, questions, dimensions, level descriptors, budgets, `CODE_QUALITY_PROMPT_VERSION`.
- `MODEL_ASSESSMENT_EVAL` in `src/lib/constants/models.ts`.
- Truncation-only first. The map step lands when real submissions exceed the budget. The step layout in 06 §4 leaves room for it.

**Brief editor:** an **Evals** card with one switch per eval (`src/app/org/[orgSlug]/assessments/briefs/[briefId]/components/eval-toggles.tsx`). It saves through a new `saveWorkspaceBriefEvals` action.

**Ops:** `scripts/ops/run-evals.ts` (`ops:run-evals --assessment <id> [--eval <key>]`) sends, backfills (evals that became available after the submission) or re-runs evals and prints the stored rows. Nothing is visible in the UI until A1.

**Verification**
- Unit: eligibility, diff preparation and budget ordering, hunk parsing, citation verification (quote in hunk, quote in another hunk, invented path).
- Run `bun run check`.
- By hand: `ops:run-evals` against a real submitted assessment. Inspect the row, its citations and the `llm_usage` rows at `assessment_eval`.

**Migration owed:** yes.

---

## R2 — AI-collaboration eval

Implements [06](06-evals.md) §4 (`ai_collaboration`). No schema. Detailed in [mvp/r2-ai-collaboration-eval.md](mvp/r2-ai-collaboration-eval.md). Builds on R3's evidence-key helpers.

- `evaluate-ai-collaboration.ts` runs these steps:
  1. `step.sleep(WORKBENCH_TELEMETRY_LATE_GRACE_MS)`.
  2. Claim.
  3. List sessions.
  4. One `read-session-<id>` map step per session.
  5. Judge.
  6. Verify.
  7. Store.
- `src/server/services/assessment-evals/load-ai-collaboration-inputs.ts` handles:
  - per-environment loading from the capture tables;
  - 09b prompt-score means;
  - the latest 09c narrative;
  - the 08c edit-ledger summary (agent-written lines kept vs rewritten vs reverted).
- Helpers: `build-session-digest-messages.ts` and `build-ai-collaboration-messages.ts`. They reuse `renderSessionTranscriptWithinBudget` and `to-reasoning-evidence-key.ts`, and follow `verify-reasoning-evidence.ts` for key verification.
- `resolve-eval-eligibility.ts` gains the capture-presence rule: `not_assessable` for `local` or when no capture exists.

**Verification:**
- Unit: digest message building, key verification with invented keys.
- By hand: `ops:run-evals --eval ai_collaboration` on one workbench assessment and one own-harness assessment.

---

## R3 — Engineering-process eval

Implements [06](06-evals.md) §4 (`engineering_process`). No schema. Detailed in [mvp/r3-engineering-process-eval.md](mvp/r3-engineering-process-eval.md).

- `evaluate-engineering-process.ts` runs claim, judge, verify and store.
- The input loader reads:
  - candidate-authored commits;
  - pull requests and check runs;
  - milestones;
  - for timed assessments, time used vs limit and `collection_reason`. Before T3 lands this reads null, and the prompt treats the time dimension as not applicable.
- `build-engineering-process-messages.ts`. Citations are `C:<sha>` and milestone keys.

**Verification:** unit tests on message building and key verification; `ops:run-evals --eval engineering_process`.

---

## R4a — Runnability sandbox, runner and model proxy

Implements [06](06-evals.md) §5 (infrastructure). Detailed in [mvp/r4a-runnability-sandbox-and-proxy.md](mvp/r4a-runnability-sandbox-and-proxy.md).

**Schema:** `assessment_eval_run` gains `report` (jsonb), `token_hash`, `cost_nano_usd` and `provider_sandbox_id`. `rerunEvalRun` resets all four. `runnabilityReportSchema` lands here too, because the runner contract and the dev script both need it.

**Runner and template**
- New package `reviewer-runner/`, modelled on `sandbox-daemon/`: `package.json` pins `@anthropic-ai/claude-agent-sdk`, and there is a build script.
- Entry `index.ts`:
  - reads `/review/job.json`;
  - runs `query()` with `cwd: /review/repo`, the allowed tools, `maxTurns`, and `ANTHROPIC_BASE_URL` + the run token from per-command envs;
  - records commands to `/review/out/commands.jsonl` through hooks;
  - writes `/review/out/report.json`.
- `reviewer-runner/e2b/build-template.ts` builds `recruit-me-reviewer`:
  - git, Node, Python, Go, bun;
  - the SDK with its native linux binary;
  - `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`.
  - The build is a manual step for the user (`bun run build:template` in `reviewer-runner/`).

**Server**
- `src/server/sandbox/e2b-review-sandbox.ts` provides create (`onTimeout` kill), write files, run command, read file and kill. It is separate from the workbench `SandboxProvider`.
- `server/routes/eval-model-proxy.ts`, mounted at `/api/evals/model`:
  1. Bearer run token → hash lookup on a `running` run.
  2. Forward `POST /v1/messages` (streaming) to Anthropic with `ANTHROPIC_API_KEY`.
  3. Read usage from `message_start` / `message_delta`, `recordLlmUsage` at `assessment_eval`, and add to `cost_nano_usd`.
  4. Return 402 once the run's cap is reached.
  - Any other path gets a 404, and the proxy logs it so the endpoint list can be confirmed.
- `mint-eval-run-token.ts` / `revoke-eval-run-token.ts`.
- Env in `src/env.ts` + `.env.example`: `ANTHROPIC_API_KEY`, `E2B_REVIEWER_TEMPLATE_ID`. The proxy's public URL reuses `WORKBENCH_API_PUBLIC_URL`, which means cloudflared in dev.
- Dev script `scripts/dev/run-runnability-job.ts`: creates a sandbox, clones a given repo at a SHA, runs a canned job through the proxy, and prints the report.

**Verification:**
- Unit: token hashing and lookup, usage extraction from a recorded stream, cap enforcement.
- By hand: `run-runnability-job.ts` against a small public-shaped repo in the org. Confirm the key is absent from the sandbox environment (`env` inside the sandbox) and that `llm_usage` rows land.

**Migration owed:** yes.

---

## R4b — Runnability eval

Implements [06](06-evals.md) §5 (pipeline). No schema. Detailed in [mvp/r4b-runnability-eval.md](mvp/r4b-runnability-eval.md).

- `evaluate-runnability.ts` has three steps:
  - claim;
  - `run-agent`, a single step: mint token, create sandbox, clone at `headSha` with a one-shot repo-scoped installation token, write the job, run under a hard timeout, read the report and log, kill, revoke;
  - store: Zod-validate the report and resolve `logRef` citations against the log.
- `build-runnability-job.ts`: the prompt (brief title and body, what to try, the report contract, the untrusted-data line), `maxTurns` and `ASSESSMENT_EVAL_RUNNABILITY_TIMEOUT_MS`.
- Its own caps: org concurrency 1, global 4, one Inngest retry. A failed agent run is final until a human re-runs it.
- The report stores `logExcerpts` (at most 40, 2,000 characters each) so A1 can show cited log lines.

**Verification:**
- Unit: report schema, log-citation resolution.
- By hand: `ops:run-evals --eval runnability` on three submissions: one that builds and passes, one with a broken build, and one empty.

---

## A1–A3 — Analytics

See [analytics/README.md](analytics/README.md) for the shared rules, and the per-PR docs: [A1](analytics/a1-answer-board-evals.md), [A2](analytics/a2-brief-cohort-insights.md), [A3](analytics/a3-role-comparison.md).

## Carried to post-MVP

- 02c for take-homes: deadline enforcement, the 7-day re-arming hop, the backfill.
- 03 source snapshots and grader-only paths. 04 requirements. 05 test runners, custom reviewers, model choice.
- Pre-warming the workbench sandbox in `ready` (02 §6).
- `recruit-me start` / `recruit-me time` in the CLI.
- "Accepted but not started" reminders (`assessment-invitations/07`).
- The eval calibration harness (`eval:assessment-evals`) and a per-org monthly eval budget.
