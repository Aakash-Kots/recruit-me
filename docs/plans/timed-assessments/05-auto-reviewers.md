# 05 — Auto-reviewers

> **Status (2026-09-26):** the brief rubric and human review have been removed, so there are no criteria to score against and no human review to show results beside. Reviewers here need 04's requirements, rebuilt on their own table, before they can be picked up. Until then the shipped evals (`06-evals.md`) are the automated judgement.

## Goal

Each brief carries a list of **reviewers**, automated evaluators that run against the collected commit once work is in:

- **Baseline reviewer** (ours, on by default): an LLM review of the submission diff against the brief's requirements and rubric, with every score cited to real code.
- **Custom LLM reviewers** (the company's): the same machinery, with the company's instructions, focus areas and a chosen subset of criteria.
- **Test-runner reviewers** (the company's): run a command, usually the hidden tests from grader-only material, against the submission in an isolated sandbox, and decide the `checked` requirements.

Results show next to human review on the answer board, labelled advisory.

This area supersedes `business-platform/08-pull-request-model-review.md`. Its citation contract, injection posture, diff preparation and advisory copy carry over unchanged. Its PR trigger does not, because submit is no longer PR-based. Its one-model, hard-wired design does not either.

## What exists

- `createStructuredCompletion` (`src/server/ai/structured-completion.ts`): Zod-validated output through OpenRouter, a primary model plus per-stage fallback, bounded retries, and every attempt logged to `llm_usage` with a `LlmCallStage`.
- Judge patterns to copy: 09b prompt scoring (`workers/workflows/workbench/score-prompts.ts` → `src/server/services/workbench/score-workbench-session-prompts.ts`, messages built in `src/lib/helpers/workbench/`) and 09c evidence-verified reasoning (`verify-reasoning-evidence.ts`).
- Submission facts: `assessment.submissionHeadSha`, `assessment_repository.baselineSha`, and an installation Octokit (`createInstallationOctokit`) to fetch `compare/baseline...head`.
- Signals already collected: CI `check_run`s, commits, 09a metrics, 09b prompt scores, 09c reasoning graph.
- E2B provider (`src/server/sandbox/e2b-sandbox-provider.ts`) and sandbox lifecycle code from the workbench.
- The human review surface: `assessment_human_review`, `assessment-review-section.tsx`, `review-rubric-table.tsx`.

## Moving pieces

### 1. Reviewer configuration (per brief, versioned)

New table `assessment_reviewer`:

| Column | Notes |
|---|---|
| `briefId`, `briefVersion`, `position` | Versioned exactly like rubric criteria: copied forward on edit after `firstIssuedAt` |
| `kind` | pgEnum `assessment_reviewer_kind`: `baseline_llm`, `custom_llm`, `test_runner` |
| `name` | Shown on results ("Security pass", "Hidden test suite") |
| `enabled` | So the baseline can be switched off without deleting it |
| `criterionIds` | Which criteria this reviewer scores. Default: all `judged` for LLM kinds, the linked `checked` items for test runners |
| `config` | jsonb, validated per kind by a discriminated Zod union in `src/lib/schemas.ts` |

Per-kind config:

- `baseline_llm`: nothing, or only a strictness preset. The prompt is ours and versioned in code.
- `custom_llm`: `instructions` (the company's prompt, layered under our system prompt, never replacing it) and `focusPaths` (optional globs). **Post-MVP:** a `model` field, since companies will be able to choose the reviewer model (decided 2026-09-26). In the MVP every LLM reviewer uses the platform's `ASSESSMENT_REVIEW_MODEL`. Design the config union so adding `model` later is additive.
- `test_runner`: `image` / runtime preset (Node, Python, Go…), `setupCommand`, `testCommand`, `timeoutSeconds`, `resultFormat` (JUnit XML / TAP / exit code), and where the hidden tests come from (grader-only paths, 03).

A new brief gets one `baseline_llm` reviewer automatically.

### 2. The review run pipeline

Triggered by the shared collect path (02 §3), whether the candidate submitted or time ran out, after freeze:

```text
workers/workflows/assessments/run-reviews.ts           id: "assessments-run-reviews"
  event: ASSESSMENT_REVIEWS_REQUESTED { assessmentId, headSha }   id: reviews-${assessmentId}-${headSha}
  step.run("load-context")    → reviewers at pinned brief version, criteria, repository, sha pair
  step.run("create-runs")     → one pending assessment_review_run per enabled reviewer
  step.sendEvent("fan-out")   → one ASSESSMENT_REVIEW_RUN per run

workers/workflows/assessments/run-review.ts            id: "assessments-run-review"
  singleton per run id; concurrency cap per org; onFailure → mark run failed
  kind = llm         → fetch + prepare diff → structured completion → verify citations → store scores
  kind = test_runner → boot sandbox → clone at headSha → overlay grading assets → setup → test → parse → store
```

- **Diff input:** `compare(baselineSha...headSha)` through the installation token, prepared as `business-platform/08` describes: ignored paths (lockfiles, build output, binaries), a character budget, smallest files first, and `wasTruncated` / `unreviewedPaths` recorded.
- **Large submissions:** a per-file map step, then a per-criterion reduce, when the diff exceeds the budget. Start with truncation and add map-reduce when the need appears.
- **Extra context for the baseline reviewer:** the candidate-visible requirements, CI check-run conclusions, and the test-runner results if they have finished (so the baseline can say "tests fail, so correctness is capped"). The order is test runners first, then LLM reviewers, which is simple to express in the fan-out.
- **Citations or no score:** every criterion score must cite `path` + hunk + quote, verified in code (`verify-review-citations.ts`), with bounded retries and `citation_failed` otherwise.
- **Injection:** the rubric, requirements and company instructions go in the system turn. The candidate's code is data. The candidate's README and comments are untrusted. The concerns list asks the model to flag embedded instructions.
- **Cost:** a per-run token cap, a per-org monthly budget, and `llm_usage` rows at the new stage `assessment_review`.

### 3. Test-runner execution

**Decided (2026-09-26):** a sandbox is spun up with the candidate's collected repository plus the hidden tests from the company's source repository.

- Uses a fresh E2B sandbox, never the candidate's workbench sandbox. Network is off after setup where the runtime allows.
- Clones the candidate repository at `headSha` with an installation token scoped to that repository (`createInstallationOctokit({ repositoryNames })`). It then overlays the grader-only files (the hidden tests) from the source repository at the pinned `source_commit_sha` (03 §3). The candidate never sees this sandbox. The overlay lands after the candidate's code, so a candidate file at the same path can't shadow a hidden test.
- Runs `setupCommand` and then `testCommand` with a hard timeout. Stores stdout/stderr (truncated), exit code and parsed per-test results.
- Maps results to `checked` criteria through each criterion's `check_config` selector.
- Needs E2B templates per runtime preset. Start with one general-purpose image (Node + Python + Go toolchains) and add more when demanded.

### 4. Storage

```text
assessment_review_run
  id, assessmentId, reviewerId, briefVersion, headSha, baseSha
  status            pgEnum: pending | running | completed | citation_failed | failed | skipped
  summary, concerns (jsonb), wasTruncated, unreviewedPaths[]
  promptVersion     (our system prompt version constant)
  modelId, providerSlug      (what actually served, as with claim_evidence)
  testOutput (jsonb: exitCode, counts, per-test results, truncated logs)   -- test_runner only
  error, createdAt, startedAt, completedAt
  unique (reviewerId, headSha)

assessment_review_score
  id, runId, criterionId, score, passed (checked only), rationale, citations (jsonb)
  unique (runId, criterionId)
```

`llm_call_stage` gains `assessment_review`, with its TS mirror.

### 5. Results on the answer board

In the Review section of `src/app/org/[orgSlug]/assessments/[assessmentId]/`:

- **Per-reviewer panels:** summary, concerns, truncation notice, and per-criterion score + rationale + citation links (`{repo}/blob/{headSha}/{path}#L…`). Test runners show a pass/fail table and logs.
- **Comparison table:** criteria × (each reviewer, each human, human mean), with the human mean in bold. No standalone aggregate model score (constraint 4).
- Fixed advisory copy on every automated panel.
- Status chips while reviews run. "Re-run" for failed runs (and for "prompt version updated").
- The workspace copilot gets a read tool over review runs (it already reads prompt scores and reasoning).

Candidate side: **nothing (decided 2026-09-26).** The candidate sees only that the submission succeeded. No automated review, test results or scores appear on any candidate route, and loaders for candidate pages never select from the review tables. This overrides the "model review visible after submit" stance in `business-platform/README` and `business-platform/08`.

### 6. Authoring and calibration

- A **Reviewers** panel in the brief editor: the baseline toggle, "Add custom reviewer" (name, instructions, criteria), and "Add test runner" (preset, commands, hidden-test source, test → requirement mapping).
- **Dry run:** "Run reviewers against a sample" executes the reviewers against a chosen ref in the source repository, usually the reference solution branch, and shows results inline without creating an assessment. This is how a company checks that its hidden tests actually pass on its own solution and that the baseline reviewer's scores look sane before issuing. Dry-run runs are stored with `assessmentId = null` and a `briefId` reference, or in a separate table.
- A golden-set calibration job (as in `10c-model-bakeoff`) once there are enough human-scored assessments, to tune the baseline prompt. That is ops work, not product surface.

## Touch points

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `assessment_reviewer`, `assessment_review_run`, `assessment_review_score`, two enums, `llm_call_stage` value |
| `src/lib/enums/assessments.ts`, `src/lib/enums/ai.ts` | mirrors |
| `src/lib/schemas.ts` | reviewer config union, structured review output, event payloads |
| `src/lib/constants/assessments.ts`, `models.ts`, `inngest-events.ts` | ignored paths, budgets, prompt version, model, events |
| `src/lib/helpers/assessments/` | `prepare-review-diff`, `parse-diff-hunks`, `verify-review-citations`, `build-review-messages`, `parse-test-results`, all pure and tested |
| new `src/server/services/assessment-reviews/` | config CRUD, run lifecycle, load for UI, grading assets |
| new `workers/workflows/assessments/run-reviews.ts`, `run-review.ts` + activities | pipeline |
| `src/server/services/assessments/submit-assessment.ts` (the collect path) | send `ASSESSMENT_REVIEWS_REQUESTED` |
| `briefs/[briefId]/components/` | reviewers panel, dry run |
| `assessments/[assessmentId]/components/` | reviewer panels, comparison table |

## Open questions

- Post-MVP model choice: a curated list or any OpenRouter model? How is the cost passed through?
- Should reviews also run on intermediate pushes (a "live" review for take-homes), or only on the collected commit? Recommendation: collected only, which keeps spend bounded; `business-platform/08`'s per-push budget can come later.
- Should a failing test runner cap the baseline reviewer's correctness score, or only inform it?
- A follow-up "defend your diff" question round (`docs/ideas/01`) could become a fourth reviewer kind later.
