# PR 1 — Foundation

Part of [README](README.md). The build plan for the first PR of the series, checked against `main` at `d88a535`. The design is [01](01-foundation.md). Nothing in this PR grades anyone. It clears out the old catalog and lays the plumbing every later eval plugs into.

`refactor(evals): steering rename, eval chain order and run history`

After this PR:

- the catalog is `code` and `steering`. Engineering process is gone, and AI collaboration is renamed with no change in behaviour;
- evals run in upstream order, through a new `assessment/eval-run.finished` event and one after-run function;
- a re-run keeps the result it replaces, and the inspector lists earlier runs;
- each eval has its own $2 cost cap, and hitting it settles the run instead of failing it.

The check runner, Outcome, the "In calibration" state and the "Re-run downstream" offer are later PRs (see [Out of scope](#out-of-scope)).

## Corrections to 01

Read these before building.

1. **`outcome` and `ownership` aren't added yet.**
   - 01 adds both values now and keeps them out of the default `enabled_evals`. On main that can't hold. `role_assessment.enabled_evals` and `assessment.evals` default to `enum_range(null::assessment_eval)` (`schema.ts:1127`, `:1462`), and `ASSESSMENT_DEFAULT_SETTINGS.enabledEvals` is `Object.values(AssessmentEval)` (`src/lib/constants/assessments.ts:213`). A new value would be enabled on every new role assessment. Its runs would be created `pending`, with no function to consume them.
   - Each value is added by the PR that builds its workflow: `outcome` with [03](03-outcome.md), `ownership` with [06](06-ownership.md). That's a generated `ADD VALUE` migration each, with no hand fix. The defaults stay as they are and stay correct.
   - So the type this PR recreates is `('code', 'steering')`.
2. **The upstream map starts as `steering: [code]`.**
   - Without `outcome`, 01's map (`code: [outcome]`, `steering: [outcome, code]`) can't be written. This PR ships `{ code: [], steering: [code] }`. The Outcome PR adds itself to both entries.
   - That's still a real chain: Steering waits for Code. Steering then settles `BeingRebuilt` at once, as it does today.
3. **The gate is "all enabled upstreams terminal", everywhere.**
   - 01 has `run-evals` request only evals with no enabled upstream. That leaves a gap: an upstream run born terminal (skipped or not assessable at creation) never sends `eval-run.finished`, so its downstream would wait forever.
   - One pure gate, `areEvalUpstreamsSettled`, is used by `run-evals`, `rerunEvalRun`, the after-run function and `scripts/ops/run-evals.ts`. It is true when every enabled upstream run for the head is terminal. A run born terminal therefore opens the gate at submit.
4. **"Re-run downstream" waits for a downstream that reads an upstream.**
   - In this PR, Steering reads nothing from Code. So no downstream result can go stale, and the offer would never show.
   - It ships with the first PR where a downstream reads its upstream's result ([03](03-outcome.md)/[04](04-code.md) or [05](05-steering.md)). That PR also adds the stamp it needs: which upstream attempts the run read.
   - Re-runs still don't cascade on their own. That part of 01 holds from this PR on.
5. **"In calibration" waits for the first unreleased eval.**
   - Code is released, and Steering never completes (it always settles `BeingRebuilt`). `ASSESSMENT_EVALS_RELEASED` and the tile's calibration state would have no live path, which the no-dead-code rule forbids.
   - Both land with Outcome, the first eval to ship unreleased.
6. **Version stamps are mostly there; the gap is re-runs.**
   - `prompt_version`, `code_task_type` and `profile_version` already exist on `assessment_eval_run` (`schema.ts:1774-1777`). `ASSESSMENT_EVAL_PROMPT_VERSIONS` is the per-eval version. No new column is needed.
   - The gap: `rerunEvalRun` clears the result but not these stamps (`rerun-eval-run.ts`), so a pending re-run still shows the old prompt and profile. This PR clears them on re-run, after copying them into history (below).
7. **There are no direct model calls left to cap.**
   - Once Engineering process is deleted, no eval workflow calls a model outside the proxy. Engineering process's judge calls (`run-evidence-key-judge.ts`) never touched `cost_nano_usd`, and `add-eval-run-cost.ts` already has no callers.
   - The direct-call budget check ships with the first eval that makes a direct call (Steering's recording check, [05](05-steering.md)). The per-eval cap constant ships here, because the proxy reads it.
8. **Replaces eval-chain 03's hand-off, which was never built.**
   - `after-code`, `code_run_attempt`, `rerun_requested_at` and `announceEvalRunFinished` exist only in [eval-chain 03](../eval-chain/03-chain-orchestration.md).
   - This PR builds the generic version: same event, same announce helper, one `after-run` function. It adds neither column. 03's automatic cascade is replaced by on-request re-runs (01).

## Scope

### 1. Catalog migration

**Enums, in the same change:**

- `assessmentEvalEnum` in `schema.ts:351` and `AssessmentEval` in `src/lib/enums/assessment-evals.ts`. Both become `code`, `steering`.
- `AssessmentEval.AiCollaboration` becomes `AssessmentEval.Steering`.

**Legacy names in jsonb:**

- `normalizeLegacyEvalList` gains `ai_collaboration → Steering` and `engineering_process → null` in `LEGACY_EVAL_REPLACEMENTS`.
- Stored copilot action previews and inputs keep parsing.

**Defaults:**

- `ASSESSMENT_KINDS[Code].evals` (`src/lib/constants/assessment-kinds.ts:31`) becomes `[Code, Steering]`.
- Both `enabled_evals` defaults stay `enum_range(...)` (Correction 1).

### 2. Delete Engineering process

Delete:

- `workers/workflows/assessment-evals/evaluate-engineering-process.ts`, and its registration in `workers/workflows/functions.ts`.
- The judge:
  - `workers/activities/assessment-evals/judge-engineering-process.ts`
  - `src/server/services/assessment-evals/judge-engineering-process.ts`
  - `load-engineering-process-inputs.ts`
  - `src/lib/helpers/assessment-evals/build-engineering-process-messages.ts`
- **The evidence-key judge chain, which only Engineering process uses:**
  - `run-evidence-key-judge.ts`
  - `resolve-eval-evidence-keys.ts`
  - `verify-evidence-key-citations.ts`
  - `classify-evidence-key.ts`
  - `render-evidence-key-retry.ts`
  - `flag-commit-time-anomalies.ts`
  - their types, and `EvidenceKeyRejection`
- **The commit-listing chain:**
  - `list-submission-commits` and `read-submission-commit-ingest`, both the services and the activities.
- **Enums and constants:**
  - `EngineeringProcessDimension`
  - `AssessmentEvalSettleReason.NoCandidateCommits` and its summary
  - the catalog entry
  - the "Engineering process" constants section
  - its `ASSESSMENT_EVAL_PROMPT_VERSIONS` entry
- `untimedEngineeringProcessJudgeOutputSchema` in `schemas.ts`.
- The "Engineering process" section of `src/lib/types/assessment-evals.ts`. Keep `AssessmentEvalMilestoneTimes`/`At`, which the session record reads.
- **Tests:** `judge-engineering-process`, `build-engineering-process-messages` and `verify-evidence-key-citations`. `resolve-eval-evidence-keys.test.ts` goes with its service. `_engineering-process-fixtures.ts` goes once nothing imports `shaOf` from it.

Edit the branches in:

- `resolve-eval-dimensions.ts`
- `resolve-eval-eligibility.ts`: the no-baseline rule becomes Code-only.
- `describe-eval-scope.ts`: the timed late-commit lines. `afterDeadlineCommitCount` stays, because `assessment-delivered-section.tsx` reads it.
- `scripts/dev/seed-test-data.ts`.

Keep `to-eval-evidence-key`, `list-assessment-eval-milestones`, `EvalEvidenceKind` and `AssessmentEvalMilestone`. Copilot, the session record and capture-query use them.

### 3. Rename AI collaboration to Steering

Behaviour is unchanged. The function still claims, then settles `not_assessable` with `BeingRebuilt`.

**Catalog:**

- Label `Steering`.
- Question "Were they in control of the agent, or a passenger?"
- A description in the same voice as Code's.
- The `LocalEnvironment` and `BeingRebuilt` settle summaries name Steering.

**Renames:**

| From | To |
|---|---|
| `evaluate-ai-collaboration.ts`, function id `assessment-evals-ai-collaboration` | `evaluate-steering.ts`, `assessment-evals-steering` |
| `AiCollaborationDimension` | `SteeringDimension` (values unchanged; [05](05-steering.md) owns them) |
| `AI_COLLABORATION_PROMPT_VERSION`, `AI_COLLABORATION_DIMENSIONS` | `STEERING_PROMPT_VERSION` (stays `2`), `STEERING_DIMENSIONS` |

**Other references:**

- the branches in `resolve-eval-dimensions`, `resolve-eval-eligibility`, `describe-eval-scope` and `to-eval-run-pill`;
- `seed-test-data.ts`;
- the raw `'ai_collaboration'` in `scripts/ops/purge-pre-capture-data.ts`.

**Kept as is:**

- `WorkingHabitKind.Steering` in the workbench enums is a different domain, so it's left alone.
- The landing page's "AI collaboration" and "Engineering process" cards are marketing copy, not the enum. They're out of scope (below).

### 4. Chain order

**The constant.** `ASSESSMENT_EVAL_UPSTREAMS: Record<AssessmentEval, readonly AssessmentEval[]>` in `src/lib/constants/assessment-evals.ts` is `{ code: [], steering: [code] }` (Correction 2).

**The gate.** `areEvalUpstreamsSettled({ eval, enabledEvals, runs })`, in `src/lib/helpers/assessment-evals/` and pure:

- it reads only upstreams that are in `enabledEvals`;
- it returns true when each of them has a run for the head whose status is in `ASSESSMENT_EVAL_TERMINAL_STATUSES`.

**The event:**

- `INNGEST_EVENT_ASSESSMENT_EVAL_RUN_FINISHED = "assessment/eval-run.finished"` in `src/lib/constants/inngest-events.ts`.
- Its schema, `assessmentEvalRunFinishedEventSchema` (`{ runId, assessmentId, eval, headSha, attempt, status }`), goes in `schemas.ts`. Register it in the event map in `inngest-client.ts`.
- Event id: `eval-run-finished-${runId}-${attempt}`.

**Announcing.** `announceEvalRunFinished({ runId, attempt, database })` in `src/server/services/assessment-evals/helpers.ts` reads the row back. It sends the event only if the row is still at `attempt` and terminal. Writers call it after every guarded write, whether or not the update changed a row:

- **Why always:** a writer whose `inngest.send` threw is retried by its step. The retry's guarded update then matches nothing. Because the helper re-reads the row, the retry still announces, and the event id dedupes the repeat. A newer attempt or a row still in flight announces nothing.
- **Outside any transaction.** Never call it before the write commits.

The writers that call it:

- `settle-eval-run.ts` and `fail-eval-run.ts`. Through them, so do `abandon-code-review-batch.ts`, `claim-code-review-batch.ts`, `start-code-review-batch.ts`, and the Settled and Failed paths of `store-code-review-verdict.ts`.
- `store-code-review-verdict.ts`'s Judged path, once its transaction commits. `storeEvalRunResult` itself doesn't announce, because its only caller runs it inside that transaction.
- `reconcile-stuck-code-reviews.ts`, for each row its update returns (`.returning({ id, attempt })`). A retry after its update can't see those rows again, so reconcile's guarantee is weaker. The next sweep doesn't re-find them either, because they're already terminal.

`create-eval-runs.ts` doesn't announce runs born terminal. It returns every run for the head (`CreatedEvalRuns.runs`), and `run-evals` reads them through the gate (Correction 3).

**The after-run function.** `assessment-evals-after-run` lives in `workers/workflows/assessment-evals/after-run.ts`:

- **Trigger:** `eval-run.finished`.
- **Concurrency:** key `event.data.assessmentId`, limit 1, queued. Two quick finishes must each be seen.
- **Steps:**
  1. Load the assessment's pinned evals and its runs for `headSha` (`loadEvalChainState`).
  2. Send `eval-run.requested`, with id `eval-run-${runId}-${attempt}`, for every run `listRequestableEvalRuns` returns: the `pending` runs whose gate is open. A run that is running or terminal is left alone, because re-runs never cascade on their own. A run already requested resends under its own id, which dedupes it.
- **The activity** goes in `workers/activities/assessment-evals/`. The loader is a service beside `load-eval-orchestration-context.ts`.

**The requesters:**

- **`run-evals`:** sends only the runs `listRequestableEvalRuns` returns. Code has no upstream, so it's still requested at submit and still batched by `review-code-batch.ts`.
- **`rerunEvalRun`:** resets, then reads the siblings once the reset commits, and sends only if `areEvalUpstreamsSettled` holds. Otherwise the run stays `pending` until after-run requests it. If an upstream finishes in between, one of the two sees it, and the event id dedupes the case where both do.
- **`scripts/ops/run-evals.ts`:** uses `listRequestableEvalRuns` too.

### 5. Run history

**Storage.** A new table, `assessment_eval_run_attempt`. It holds one row per replaced attempt and is written by `rerunEvalRun` in the same transaction as the reset.

- **Why not one row per attempt in `assessment_eval_run`:** that breaks the `(assessment, eval, head)` unique index, which is the creation idempotency key. It also breaks every reader that expects one row. A history table changes nothing that reads the current result.

| Column | Notes |
|---|---|
| `id` | uuid |
| `run_id` | references `assessment_eval_run`, cascade on delete |
| `attempt` | the attempt being replaced |
| `status`, `level`, `summary`, `dimensions`, `strengths`, `concerns`, `criteria` | copied as they were |
| `prompt_version`, `code_task_type`, `profile_version`, `model_id`, `provider_slug` | the version stamps |
| `cost_nano_usd`, `was_truncated`, `unreviewed_paths`, `error` | copied |
| `started_at`, `completed_at`, `created_at` | `created_at` is when the attempt was replaced |

- Unique on `(run_id, attempt)`, so a retried re-run can't write the same attempt twice.
- Only terminal attempts are ever replaced, because `ASSESSMENT_EVAL_RERUNNABLE_STATUSES` gates re-runs.

**What `rerunEvalRun` changes:**

- it copies the row into history before resetting it;
- it also clears `prompt_version`, `code_task_type` and `profile_version` (Correction 6). The check `assessment_eval_run_code_profile_check` holds, because the last two clear together.

**Who reads it:**

- `listEvalRunAttempts({ runIds, database })` returns a summary of each history row, keyed by run and newest first. It takes several run ids so the board loads with one query. Validation tooling ([09](09-validation.md)) builds on it later.
- `assessment_eval_run_event` is already keyed by `(run_id, attempt)`, so each earlier attempt's live-stream events are kept.

**UI:**

- "About this run" (`eval-report-about.tsx`) gains an **Earlier runs** list, one line per attempt: attempt number, status or level, prompt version, model and finish time. It's hidden when there are none. It renders only on completed reports, because that component does.
- It's read-only. Opening an earlier attempt's full report is out of scope.
- The board loader (`load-assessment-evals.ts`) and the run view gain `earlierAttempts`.

### 6. Cost caps

**The constant:**

- `ASSESSMENT_EVAL_MAX_COST_NANO_USD: Record<AssessmentEval, number>` in `src/lib/constants/assessment-evals.ts`, at `2_000_000_000` for each eval.
- It replaces `CODE_REVIEW_MAX_COST_NANO_USD` (`src/lib/constants/code-review.ts:15`), so Code's cap rises from $1 to $2.

**The proxy.** `server/middleware/eval-run-auth.ts` compares spend against `ASSESSMENT_EVAL_MAX_COST_NANO_USD[evalRun.eval]`. `EVAL_MODEL_PROXY_EVALS` stays `[Code]`; Outcome adds itself.

**Hitting the cap settles, it doesn't fail:**

- A new `AssessmentEvalSettleReason.CostCapReached`, with the summary "This eval reached its model spend cap before it finished, so it has no result."
- In `to-code-review-verdict.ts`, `CodeReviewSlotOutcome.BudgetExhausted` maps to a settled verdict (`not_assessable`, `CostCapReached`) instead of `FAILED_SLOT_SENTENCES`.
- This is server-side only. The runner already reports `budget_exhausted`, so the reviewer template doesn't need a rebuild.
- `not_assessable` isn't re-runnable. Re-running at the same cap would spend another $2 to the same end. If a manager needs it, `scripts/ops/run-evals.ts` can still force a run.

## Out of scope

- The `outcome` and `ownership` enum values (Correction 1).
- `ASSESSMENT_EVALS_RELEASED` and the "In calibration" tile (Correction 5).
- "Re-run downstream" and upstream-attempt stamps (Correction 4).
- The direct-call cost check (Correction 7).
- Opening an earlier attempt's full report.
- **The landing page.** `evaluation-section.tsx` still shows an Engineering process card and calls the second eval "AI collaboration". The landing copy is reworked with the evals as a whole, so these cards can be pulled in its own change.
- Making `reconcile-stuck-code-reviews.ts` attempt-guarded. It's a pre-existing gap, and only Code reaches it.

## Migration

The agent edits `schema.ts` only: the enum, and the new `assessment_eval_run_attempt` table. You run `db:generate`, then **hand-fix** the generated SQL. Drizzle sees a rename as a drop plus an add, so the enum part must be rewritten to the pattern of `0090_nice_tinkerer.sql`. Keep each statement separated by `--> statement-breakpoint`:

1. `ALTER TYPE assessment_eval RENAME VALUE 'ai_collaboration' TO 'steering'`
2. `UPDATE role_assessment SET enabled_evals = array_remove(enabled_evals, 'engineering_process')`, and the same on `assessment.evals`
3. `DELETE FROM assessment_eval_run WHERE eval = 'engineering_process'`
4. `ALTER TABLE assessment_eval_run DROP CONSTRAINT assessment_eval_run_code_profile_check`. Migration 0104's check compares `eval = 'code'`, so the casts below fail while it's in place. 0090 predates the check, which is why its pattern lacks this step.
5. `DROP DEFAULT` on `role_assessment.enabled_evals` and `assessment.evals`
6. Cast the three columns to `text[]`, `text[]` and `text`
7. `DROP TYPE assessment_eval`, then `CREATE TYPE assessment_eval AS ENUM ('code', 'steering')`
8. Cast them back with `USING ...::assessment_eval[]` (and `::assessment_eval`)
9. Restore both defaults to `enum_range(null::assessment_eval)`
10. Re-add `assessment_eval_run_code_profile_check`, with the same expression as in `schema.ts`
11. The generated `CREATE TABLE assessment_eval_run_attempt`, unchanged

Push the hand-fixed migration to `main` before `db:migrate`, or migrate syncs the generated version back over it. Dev data for Engineering process runs is lost. Steering runs keep their rows.

**Deploy:** no template rebuild. The Inngest function ids `assessment-evals-ai-collaboration` and `assessment-evals-engineering-process` disappear on deploy, and `assessment-evals-steering` and `assessment-evals-after-run` appear. Any `eval-run.requested` still queued for `ai_collaboration` finds no consumer, and its run stays `pending`. On dev that's harmless. In production, deploy when no submission is mid-eval.

## Tests

- `are-eval-upstreams-settled.test.ts`:
  - no upstreams;
  - an upstream not enabled;
  - an upstream pending, running and terminal;
  - an upstream with no run for the head.
- **`list-requestable-eval-runs.test.ts`:** a downstream that is pending with the gate open (requested), pending with the gate closed (not), running (not), and terminal (not).
- **`announce-eval-run-finished.test.ts`:**
  - `settleEvalRun`, `failEvalRun` and `reconcileStuckCodeReviews` announce a row that is terminal at their attempt, including on a retried no-op;
  - they don't announce for a newer attempt, a row still in flight, or a row that's gone;
  - a failed send throws.
- **`store-code-review-verdict.test.ts`:** the Judged path announces once its transaction commits, and never after a rolled-back store.
- **`rerunEvalRun`:**
  - writes a history row with the replaced attempt's result and stamps;
  - clears the stamps;
  - doesn't send while an upstream is running.
- **`to-code-review-verdict`:** `BudgetExhausted` settles with `CostCapReached`.
- **`normalize-legacy-eval-list`:** `ai_collaboration` maps to `steering`; `engineering_process` is dropped.
- **Update the existing tests that name either eval:**
  - in `tests/unit/assessment-evals/`: `bucket-eval-distributions`, `eval-display-helpers`, `eval-judge-output-schema`, `find-tour-eval`, `resolve-eval-dimensions`, `resolve-eval-eligibility`, `to-assessment-eval-run-view`, `to-eval-cell-summaries`, `authenticate-eval-run-token`;
  - in `tests/unit/assessments/`: `brief-insights-url-state`, `issue-assessment`, `issue-simulation-assessment`, `list-assessment-setting-rows`;
  - in `tests/unit/copilot/`: `build-action-tools`, `decide-copilot-action`;
  - `tests/unit/code-review/dedupe-eval-run-requests`.

## Done when

- `bun run check` passes, and nothing references `EngineeringProcess`, `engineering_process`, `AiCollaboration` or `ai_collaboration` outside `normalizeLegacyEvalList`, the migrations and the plan docs.
- The migration applies on a dev DB holding runs of both old evals. Engineering process runs are gone, AI collaboration rows read `steering`, and new role assessments default to `{code, steering}`.
- **A dev submission with both evals:**
  - Code is requested at submit and reviewed in a batch as before;
  - Steering stays `pending` until Code's run is terminal, then settles `BeingRebuilt`.
- A submission with Steering only settles it at submit.
- Re-running a completed Code run lists the previous attempt under "Earlier runs", with its level and prompt version. Steering isn't re-run.
- A Code run that hits $2 settles `not_assessable` with the cost-cap sentence, not `failed`.
