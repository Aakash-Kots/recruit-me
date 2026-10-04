# 06 — Check runner

Part of [README](README.md). Feeds [04](04-grading.md). Commands come from checked criteria ([03](03-success-criteria.md)) and from the profile ([02](02-eval-profiles.md)) via the reference ([01](01-task-types.md)).

The runner executes commands against the submission and records pass or fail. It's the only place in the Code eval that **runs** the candidate's code, which makes it the main fix for correctness not being measured.

## Why a separate runner

The reviewer stays read-only. `build-slot-config.ts` denies `bash` on purpose: OpenCode's command rules can't safely allowlist even `git log`. Running code needs a different trust model, so it gets its own sandbox, and the reviewer only reads the results.

## What runs

| Source | Command | Runs at | Means |
|---|---|---|---|
| Checked criterion | the criterion's `command` | head | exit 0 → `passed` |
| `bug_fix` profile | each bug's `reproCommand` | baseline **and** head | must fail at baseline and pass at head |
| `refactor` profile | the reference's `testCommand` | baseline and head | tests that pass at baseline must pass at head |
| `performance` profile | the reference's `benchmarkCommand` | baseline and head | records both outputs; the reviewer compares them against the target |

- Profile checks are declared as `CodeProfileCheck` entries on the profile, naming which reference field holds the command and which refs to run.
- Running at **baseline** is what makes the bug-fix and refactor checks meaningful. A repro that passes at baseline proves nothing about the fix.

## Grader material

Hidden tests need to live somewhere the candidate can't see.

- **Grader repository:** `role_assessment.grader_repository_full_name`, a private repo on the same GitHub App installation, validated like the template repo.
- **Pinned at issue as a commit:** `assessment.grader_commit_sha`, so a later push to the grader repo doesn't change how an existing attempt is graded.
- **Overlay:** after cloning the submission, the runner copies the grader repo's `telos/` directory into the working tree at `GRADER_OVERLAY_PATH` (default `.telos-grader/`). Commands reference it: `bun test .telos-grader/webhooks.test.ts`.
- Optional. Without a grader repo, commands run against the submission alone (for example the candidate's own test suite, or a build).

This replaces timed-assessments 03's unshipped grader-only paths.

## Pipeline

Inngest function `assessment-checks` in `workers/workflows/assessment-checks/run-checks.ts`.

- **Trigger:** `assessment/evals.requested`, when the assessment has any checked criterion or its profile declares checks.
- **Singleton:** keyed by `assessmentId` + `headSha`.

**Steps:**

1. **`claim`:** create or reset the `assessment_check_run` row, guarded on attempt.
2. **`provision`:** an E2B sandbox from a dedicated check-runner template (not the reviewer template). Clone the submission with the reviewer runner's clone and quarantine scripts, then overlay grader material.
3. **`setup`:** run `role_assessment.check_setup_command` (for example `bun install`), with network on, capped at `CODE_CHECKS_SETUP_TIMEOUT_MS`.
4. **`run`:** network off. Each check runs in order with `CODE_CHECKS_COMMAND_TIMEOUT_MS` (default 5 min) and a total cap of `CODE_CHECKS_TOTAL_TIMEOUT_MS` (default 15 min). Baseline runs check out the baseline SHA in a second worktree.
5. **`store`:** write results, then send `assessment/checks.completed`. The code review waits on it ([04](04-grading.md)).
6. **`teardown`:** kill the sandbox, always (`onFailure` too).

## Safety

The submission is untrusted code, and grader material is the company's secret.

- **No secrets in the sandbox.** No Telos tokens, no proxy keys, no installation tokens after the clone. The clone token is short-lived and removed before setup.
- **Network off after setup.** Setup gets the network to install dependencies; checks don't.
- **Grader material never leaves.** Output tails are stored for the recruiter, but the overlay directory is never copied back, and output is capped so a test can't dump the grader repo.
- **Output is untrusted.** Stored truncated to `CODE_CHECKS_OUTPUT_TAIL_BYTES` (default 8 KB), rendered as plain text, and passed to the reviewer as a file in the slot, never in the prompt.
- **Resource caps:** CPU, memory and disk from the template; a fork bomb fails the check, not the runner.

## Storage

New table `assessment_check_run`:

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | |
| `assessment_id` | fk → `assessment`, cascade | |
| `head_sha` | text | |
| `status` | the existing `assessment_eval_run_status` pgEnum | reused so status chips and settle copy are shared |
| `attempt` | integer | bumped by re-run |
| `results` | jsonb `StoredCheckResult[]`, nullable | `{ id, source: criterion \| profile, criterionId?, bugId?, ref: baseline \| head, command, outcome, exitCode, durationMs, outputTail }` |
| `provider_sandbox_id` | text, nullable | |
| `error` | text, nullable | |
| `created_at`, `started_at`, `completed_at` | timestamp | |

- **Unique** on `(assessment_id, head_sha)`.
- `CheckOutcome` in `src/lib/enums/code-checks.ts`: `passed`, `failed`, `errored`, `timed_out`. TS-only.
- **Re-run:** re-running the Code eval re-runs checks first.
- Generated migration, no hand fix.

## Test checks at authoring

Like simulations' Test call, the author can prove the checks before publishing.

- **Test checks** on the Criteria step runs the same pipeline against the **template repo's baseline**, with `purpose: authoring` and no assessment. Results show inline:
  - a must-have check that **passes** at baseline is warned: it can't tell a solution from an untouched repo;
  - a bug-fix repro that passes at baseline is an error: the reference doesn't reproduce the bug;
  - a setup or command error is shown with its output.
- `role_assessment.checks_last_tested_hash` stores a hash of the commands, setup and grader commit last tested, so the Review chapter can say "Checks changed since they were last tested", the same way `exercisesLastTestedHash` works.

## Done when

- A checked criterion with a hidden test in a grader repo passes on a correct fixture and fails on a broken one, and the reviewer's verdict matches.
- A bug-fix repro fails at baseline and passes at head on the fixed fixture.
- A submission that tries to read the network or env during a check gets no secrets, and its output is truncated.
- Test checks flags a must-have that already passes at baseline.
- The review starts after checks settle, or after the wait cap when the runner is stuck.
