# R3 — Engineering-process eval

PR title: `feat(evals): engineering-process eval`

Part of [07 — MVP PR split](../07-mvp-pr-split.md). Implements [06 — Evals](../06-evals.md) §4 (`engineering_process`) and rule 4 of §2. Built on [R1](r1-eval-pipeline-code-quality.md).

## Context

This PR adds the `engineering_process` eval, which answers "how did they run the work?". It rates up to four dimensions from 1 to 5:
- incremental progress;
- commit hygiene;
- prioritisation;
- time management, for timed assessments only.

It is the smallest server-side pipeline: one judge call over the submission's commit history, its pull requests and check runs, and the assessment's milestones. 07 puts it right after R1 because it proves that R1's pipeline shape generalises to a second eval. That makes it the PR that introduces the **evidence-key citation** pieces R2 later reuses:
- `evidenceKeyCitationSchema` and the widened `EvalCitation` union;
- the shown-set check;
- the eval-scoped key helper;
- the DB key resolver.

What it does **not** ship:
- the lifecycle, the judge contract, the orchestrator or the ops script (all from R1);
- any UI (A1);
- the timed-assessment columns. It reads what T1 has shipped. The T3 fields are wired by whichever of R3 and T3 lands second (see Timing).

## Depends on

- **From R1:**
  - `INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED` `{ runId, eval, organizationId, attempt }`, and the per-eval skeleton:
    - `ASSESSMENT_EVAL_RETRIES`;
    - org and global concurrency;
    - `singleton` on `runId`;
    - `onFailure` → `executeFailEvalRunActivity`;
    - `if: "event.data.eval == 'engineering_process'"`;
    - `claim` first (null exits), `store` last;
  - the services `claimEvalRun` → `ClaimedEvalRun` (with `headSha`), `settleEvalRun`, `storeEvalRunResult` and `EvalJudgement`;
  - `buildEvalJudgeOutputSchema`, `buildEvalSystemTurn`;
  - `resolveEvalEligibility`, `AssessmentEvalSettleReason` (including `NoBaseline` and `CompareUnavailable`) and `ASSESSMENT_EVAL_SETTLE_SUMMARIES`;
  - `ASSESSMENT_EVALS_AVAILABLE`, `EvalDimensionDefinition<TKey>`;
  - `ASSESSMENT_EVAL_CITATION_ATTEMPTS`, `ASSESSMENT_EVAL_MAX_CITATIONS_PER_ITEM`, `ASSESSMENT_EVAL_MAX_FINDINGS`, `ASSESSMENT_EVAL_TIMEOUT_MS`, `ASSESSMENT_EVAL_REASONING_EFFORT`, `ASSESSMENT_EVAL_BRIEF_MAX_CHARS`;
  - `MODEL_ASSESSMENT_EVAL`, `LlmCallStage.AssessmentEval`;
  - `to-inngest-error.ts`;
  - `ops:run-evals`.
- **GitHub:** `createInstallationOctokit`, `findAssessmentGithubContext`, `splitRepositoryFullName` and `toGithubRestError`, which R1 also uses.
- **Shipped activity capture:**
  - `assessment_commit` (push webhook plus `reconcile-activity.ts`);
  - `assessment_pull_request`;
  - `assessment_check_run`;
  - `isCountedCandidateCommit` (`src/lib/helpers/assessments/commit-filters.ts`).
- **T1** (probably merged first): `format`, `time_limit_minutes` and `start_by`, where present on `main`.
- **T3** (after R3 in 07's order): `collection_reason` and `assessment_commit.after_deadline`.

### Needs from R1

Nothing outstanding. R1 ships `settleEvalRun` for a mid-pipeline `skipped` or `not_assessable`, a schema factory that takes any `z.enum` of dimension keys (so the untimed three-dimension set needs no R1 change), and an `EvalCitation` union that it says later PRs will widen. R3 edits these R1 files by one entry or line each:
- `create-eval-runs.ts` passes `countedCandidateCommitCount: null`;
- `ASSESSMENT_EVALS_AVAILABLE` gains `EngineeringProcess`;
- `ASSESSMENT_EVAL_SETTLE_SUMMARIES` gains one sentence;
- rule 2 of `resolveEvalEligibility` widens to `engineering_process`;
- `EvalCitation` widens.

`fetchReviewDiff` isn't reusable here: it calls compare with `per_page: 1` precisely to keep the commit list small. R3 makes its own paginated compare call.

## Reconciliation with what shipped (read before coding)

- **`assessment_commit` holds every pushed ref and has no ancestry.** `reconcile-commits.ts` walks the default branch and every stored PR's head ref, and a row has no parent SHAs and no branch. The DB alone can't say which commits make up the submission, so R3 takes the submission set from GitHub's compare `baselineSha...headSha`.
- **Commit timestamps are author-controlled.** `authoredAt` and `committedAt` come from the commit object, and a rebase or squash rewrites them. Push receive time isn't stored until T3's `after_deadline`, which is taken from the webhook delivery. R3 keeps compare's order, labels times "author-reported" and flags anomalies.
- **Ingestion races the eval.** `submitAssessment` sends the reconcile and `INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED` in the same `inngest.send`. A commit pushed without a webhook delivery may have no row yet, hence the `await-commits` poll.
- **`to-reasoning-evidence-key.ts` covers neither milestones nor PRs.** It has only `E:`, `M:` and `C:` (`ReasoningEvidenceKind`), and its parser returns null for any other prefix. That enum and `reasoningEvidenceRefSchema` feed the 09c graph, the copilot tools and the reasoning-graph UI. Widening them would push eval-only kinds into three unrelated readers, so R3 adds an eval-scoped helper that delegates `C:` to the existing one.
- **Milestone columns on `assessment`:** `invitedAt`, `acceptedAt`, `startedAt`, `dueAt`, `submittedAt`, `completedAt` and `closedAt`.
- **T-track fields don't exist on `main` today:** `format`, `time_limit_minutes`, `start_by`, `collection_reason` and `after_deadline`.
- **A null `baselineSha`** (the column is nullable) leaves compare nothing to diff against. R1's rule 2 (`NoBaseline`) therefore widens to cover `engineering_process`.
- **09c isn't an input,** although 06's source table lists it. The final snapshot lands at least 15 minutes after submit, R3 doesn't wait, and no dimension needs it.
- **`wasTruncated` stays false.** R1 sets it only inside `code_quality`'s `measure-diff`, and `EvalJudgement` has no truncation field. A commit cap that bites is stated in the judge's coverage block, and so in its summary.

## As built (where the code departs from this doc)

The sections below are the original plan. Where they disagree with this list, the code and this list win.

- **T1 had already shipped `start_by`.** It was on `main` by the time R3 was built, so `T:start_by` is a real milestone. `format`, `time_limit_minutes`, `collection_reason` and `after_deadline` are the fields still waiting.
- **Everything timed is deferred to T3.** That covers the `time_management` schema, the `<timing>` block and the `(before start)` flag. Nothing records whether a timed assessment was collected at time-up, so no code path could reach them. Every run uses `untimedEngineeringProcessJudgeOutputSchema`, which has three dimensions, and `ENGINEERING_PROCESS_DIMENSIONS` holds only those three. T3 adds the fourth dimension with its descriptors, the timed schema and the timing block.
- **R1's factory takes `dimension` (an `EnumLike`), not `dimensionKey`.** The untimed schema passes `z.enum([...three values]).enum`.
- **Verification is a single pass.** The judge collects the cited keys that were shown, asks `resolveEvalEvidenceKeys` which of them don't exist, then runs `verifyEvidenceKeyCitations({ output, shownKeys, unresolvedKeys })` once. Rejection reasons, in order of precedence:
  - `malformed`;
  - `not_shown`;
  - `unresolved`.
- **The resolver covers all five key kinds** (`C:`, `P:`, `T:`, `E:`, `M:`), so R2 doesn't touch it. Each lookup is scoped to the assessment:
  - commits and PRs through `assessment_repository`, since `assessment_commit` has no `assessmentId`;
  - messages through the `assessment_agent_session` join.
- **Rule 4 lives in the pipeline, not in `resolveEvalEligibility`.** `create-runs` can never know the commit count, so a `countedCandidateCommitCount: null` input would be dead. `create-eval-runs.ts` is unchanged. The workflow settles `skipped` / `no_candidate_commits` through a new `settle-eval-run` activity, which R2 can reuse for `no_captured_prompts`.
- **Untrusted text uses copilot's quoting.** Copilot's private `quoteUntrusted` moved to `src/lib/helpers/common/quote-untrusted-text.ts` (`JSON.stringify` plus `<` and `>` escaped as `<` and `>`), and copilot imports it from there. This replaces the `</` → `<\/` escaping this doc describes.
- **`EvalEvidenceRef` is a TS type only.** There is no Zod schema for it, because nothing parses refs from JSON.
- **`listAssessmentEvalMilestones`** (`src/lib/helpers/assessment-evals/`) lists a row's non-null milestones in lifecycle order. The loader renders from it and the resolver checks `T:` keys against it, so the two can't drift.
- **The outside-the-submission count is nullable.** When the 250 cap drops older submission commits, the loader can't tell those apart from abandoned-branch commits. Coverage then says the count is unknown instead of overstating it.
- **Only the most recent commits are kept** when the prompt exceeds the 60k-character budget. The number left out is stated in `<coverage>`.
- **Check verdicts are words, not symbols:** `passed`, `failed`, `no verdict` or `running`.

## Pipeline

`workers/workflows/assessment-evals/evaluate-engineering-process.ts` exports `evaluateEngineeringProcessFunction`, with id `"assessment-evals-engineering-process"`:

```text
step "claim"                      claimEvalRun → null exits
step "list-submission-commits"    compare(baselineSha...headSha), paginated → { shas, totalCommits } | { unavailable: true }
                                  unavailable (404) → step "settle" (NotAssessable / CompareUnavailable) and return
step "await-commits-<round>"      → { missingShaCount, countedCandidateCommitCount }
  step.sleep("await-commits-sleep-<round>", ASSESSMENT_EVAL_PROCESS_COMMIT_POLL_MS)   while missing > 0
                                  count = 0 → step "settle" (Skipped / NoCandidateCommits) and return
step "judge"                      load → render → completion → shown-set check → DB check → ≤1 retry → EvalJudgement
step "store"                      storeEvalRunResult
```

- **Small outputs.** SHAs are 40 characters, and the list is capped at `ASSESSMENT_EVAL_PROCESS_MAX_COMMITS` and kept in compare order. The `judge` activity receives the list as an argument. Messages, titles and check names are loaded inside `judge` and never returned from a step.
- **Poll rounds** are keyed by round number, which is each round's identity. After `ASSESSMENT_EVAL_PROCESS_COMMIT_POLL_ROUNDS`, SHAs still missing are listed to the judge as "not ingested", without keys, and the run continues.
- **One judge call.** Verification runs inside `judge`, because R1 folds 06's `verify` step into it.
- **Over the cap,** the most recent commits are kept, and the omitted count goes in `<coverage>`.

## Eligibility

`resolveEvalEligibility`'s input gains `countedCandidateCommitCount: number | null`.

| Rule | Condition | Result | Where |
|---|---|---|---|
| 1 (R1) | `headSha === baselineSha` | `skipped` / `EmptySubmission` | `create-runs` |
| 2 (widened) | `code_quality` **or `engineering_process`**, and `baselineSha === null` | `not_assessable` / `NoBaseline` | `create-runs` |
| 4 | `engineering_process` and `countedCandidateCommitCount === 0` | `skipped` / `NoCandidateCommits` | `await-commits`, via `settleEvalRun` |
| — | count `null` | no decision | `create-runs` passes null |

- The count covers submission commits that pass `isCountedCandidateCommit`: candidate-authored, not baseline, not merge.
- `AssessmentEvalSettleReason.NoCandidateCommits = "no_candidate_commits"` has the summary "No commits by the candidate were found in the submission."

## Inputs

`load-engineering-process-inputs.ts` (in `src/server/services/assessment-evals/`) takes `{ assessmentId, submissionShas, totalCommits }` and returns `EngineeringProcessInputs`:
- **brief:** title and body;
- **commits:** DB rows for `submissionShas`, in that order, with `message`, `authoredAt`, `committedAt`, `additions`, `deletions`, `changedFileCount`, `isCandidateAuthored`, `isBaseline` and `isMergeCommit`. Only counted commits get lines; the others are counted by reason;
- **outside the submission:** a count of this repository's counted candidate commits not in the set (abandoned branches);
- **pull requests:** `number`, `title`, `state`, `isDraft`, `headRef`, `commitCount`, sizes, `openedAt`, `mergedAt` and `closedAt`. **`body` is excluded:** it is long, free-form and untrusted, and no dimension needs it;
- **check runs:** grouped by `headSha` as `name`, `status`, `conclusion` and `completedAt`. A group on a shown commit renders on that commit's line; the rest are counted;
- **milestones:** the non-null values among `invitedAt`, `acceptedAt`, `startedAt`, `dueAt` and `submittedAt`, plus `start_by` once T1 exists;
- **timing:** `EngineeringProcessTiming | null`;
- **dimension set:** timed (`timing` non-null) or untimed.

### Timing

`EngineeringProcessTiming` is `{ timeLimitMinutes, startedAt, dueAt, submittedAt, minutesUsed, collectionReason, afterDeadlineShas }`.

- **Before T3,** `timing` is null for every assessment, T1 timed ones included. Without `collection_reason` the judge can't tell a deliberate submit from a time-up collection, and 07 fixes "not applicable" for this window.
- **Handoff:** whichever of R3 and T3 lands second does three things:
  - fills `timing` when `format = timed` and `collectionReason` is non-null;
  - adds `after_deadline` to the commit select, so `afterDeadlineShas` render as a flag on their lines;
  - switches the judge to the timed schema.

  In 07's order that is T3, and T3's doc lists the file.
- **Take-homes** never get `time_management`, because their `dueAt` is a deadline, not a working clock.

## Evidence keys and citations

| Key | Meaning | Minted by |
|---|---|---|
| `C:<sha>` | a commit in the submission | `toReasoningEvidenceKey` (existing) |
| `P:<number>` | a pull request on the assessment repository | `toEvalEvidenceKey` (**new**) |
| `T:<milestone>` | an assessment milestone, e.g. `T:started` | `toEvalEvidenceKey` (**new**) |

- **`src/lib/helpers/assessment-evals/to-eval-evidence-key.ts`** exports `toEvalEvidenceKey(ref: EvalEvidenceRef)` and `parseEvalEvidenceKey(key)`.
  - `EvalEvidenceRef` (`evalEvidenceRefSchema`) is `reasoningEvidenceRefSchema` plus `{ kind: EvalEvidenceKind.PullRequest, number }` and `{ kind: EvalEvidenceKind.Milestone, milestone }`.
  - The reasoning kinds are delegated, so a `C:` key has one spelling everywhere.
  - A `T:` value outside `AssessmentEvalMilestone`, or a non-integer `P:`, parses to null.
- **`AssessmentEvalMilestone`** is `invited`, `accepted`, `started`, `due` and `submitted`, plus `start_by` once T1's column exists. `completed` and `closed` come after collection, so they aren't process evidence.
- **Citation schema.** `evidenceKeyCitationSchema = z.string().min(3).max(ASSESSMENT_EVAL_EVIDENCE_KEY_MAX_CHARS)` is the model-facing form. `EvalCitation` widens to `CodeCitation | EvidenceKeyCitation`. Readers (A1) discriminate with `typeof citation === "string"`. R2 reuses both.
- **Shown-set check.** `verifyEvidenceKeyCitations({ output, shownKeys }) → EvidenceKeyCitationVerification` in `src/lib/helpers/assessment-evals/verify-evidence-key-citations.ts` (pure) mirrors `verifyCodeCitations`:
  - it returns `{ output, rejected, uncitedDimensions }`;
  - each `rejected` entry is `{ key, reason: EvidenceKeyRejection }`, where the reason is `Malformed`, `NotShown` or `Unresolved`;
  - a strength or concern left uncited is dropped.
- **DB check.** `resolveEvalEvidenceKeys({ assessmentId, keys })` in `src/server/services/assessment-evals/resolve-eval-evidence-keys.ts` returns the keys that don't resolve. Those are fed back as `Unresolved` before the retry decision (R2 adds `E:` and `M:`):
  - `C:` → an `assessment_commit` row in this assessment's repository;
  - `P:` → an `assessment_pull_request` row with that number in this repository;
  - `T:` → the matching `assessment` column is non-null.

## Messages and untrusted data

`build-engineering-process-messages.ts` (pure):
- **System turn:** `buildEvalSystemTurn` with:
  - the instructions (time rules below);
  - `ENGINEERING_PROCESS_PROMPT_VERSION`;
  - the applicable `ENGINEERING_PROCESS_DIMENSIONS`;
  - the brief;
  - the citation contract: cite keys exactly as written in `<milestones>`, `<commits>` or `<pull_requests>`, and nothing else;
  - `untrustedDataLine: ASSESSMENT_EVAL_UNTRUSTED_MESSAGE_LINE`.

  The instructions say that commit times are author-reported and can be rewritten. Order is compare order, and the flags are hints, not proof.
- **User turn:**
  - `<milestones>`: one server-recorded line each, e.g. `[T:started] 2026-09-26T14:02:11Z`;
  - `<commits>`: oldest first, one line per counted commit, e.g. `[C:<sha>] #7 authored 14:31 (author-reported) +120 −4 in 6 files · checks: test ✓ lint ✗ · message "feat: add parser"`, plus any flags;
  - `<pull_requests>`, e.g. `[P:3] merged · 5 commits · +300 −20 · head "feature/parser" · title "Add parser"`;
  - `<coverage>`: non-counted commits by reason, commits outside the submission, SHAs not ingested, and the cap;
  - `<timing>`, when applicable;
  - on a retry, the rejected keys and uncited items.

**Untrusted strings.** Commit messages, PR titles, head ref names and check names are all treated as untrusted:
- each is clipped to `ASSESSMENT_EVAL_PROCESS_TEXT_MAX_CHARS`, has `</` escaped to `<\/`, and is then `JSON.stringify`-ed onto its line. Newlines become `\n` and quotes are escaped, so a message can't start a forged `[C:…]` line, leave its quotes or close `</commits>`;
- a key typed inside a message (`"… [P:99] …"`) is inert. The shown set is built from rendered rows (a `C:` per commit line, a `P:` per PR, a `T:` per milestone), never parsed from text, and every surviving key is resolved against the DB.

**Flags** (`flag-commit-time-anomalies.ts`, pure) are rendered as a suffix on the commit line:
- `(time before previous)`: `committedAt` earlier than the previous commit in compare order;
- `(rewritten?)`: in a run of `ASSESSMENT_EVAL_PROCESS_REWRITE_RUN_MIN` or more consecutive commits whose `committedAt` fall within `ASSESSMENT_EVAL_PROCESS_REWRITE_WINDOW_MS`, the signature of a rebase or squash;
- `(before start)`: timed only, `authoredAt` before `T:started`.

## Judge

`judge-engineering-process.ts` calls `createStructuredCompletion` with:
- `MODEL_ASSESSMENT_EVAL`;
- the schema `engineeringProcessJudgeOutputSchema` (all four dimensions) when timed, or `untimedEngineeringProcessJudgeOutputSchema` otherwise. The latter is `buildEvalJudgeOutputSchema({ dimensionKey: z.enum(EngineeringProcessDimension).exclude([EngineeringProcessDimension.TimeManagement]), citation: evidenceKeyCitationSchema })`;
- `schemaName: "engineering_process_eval"`;
- `ASSESSMENT_EVAL_REASONING_EFFORT` and `ASSESSMENT_EVAL_TIMEOUT_MS`;
- `LlmCallStage.AssessmentEval`.

It then runs `verifyEvidenceKeyCitations` and `resolveEvalEvidenceKeys`. A dimension left uncited gets one retry naming the bad keys. After `ASSESSMENT_EVAL_CITATION_ATTEMPTS` the result is `CitationFailed`, with the uncited dimensions in `error`. Otherwise it is `Completed`, with `promptVersion` and the serving `modelId` / `providerSlug`.

### Dimension descriptors

`ENGINEERING_PROCESS_DIMENSIONS: readonly EvalDimensionDefinition<EngineeringProcessDimension>[]`.

**Incremental progress** (`incremental_progress`):
1. One commit, or a burst at the end, holds all the work, with no visible working state before submission.
2. A few large commits, and the intermediate states are mostly unfinished or broken (failing checks, "wip").
3. Several steps, but uneven: some commits are coherent increments, others bundle large unfinished changes.
4. The work lands in steps, each leaving the project coherent, and checks pass at most of them.
5. Each commit is a small working increment on the last. A thin working slice appears early, with features layered on it, and failures are fixed in the next commit rather than piled up.

**Commit hygiene** (`commit_hygiene`):
1. Messages are empty or meaningless ("update", "asdf"), unrelated changes are mixed, and generated or secret-like files are committed.
2. Messages name the area but not the change, and commits often mix concerns.
3. Messages mostly say what changed. Some commits mix concerns or carry noise (formatting mixed with logic).
4. Messages say what changed and usually why, each commit has one concern, and generated output is left out.
5. The history reads as a narrative a reviewer could follow commit by commit: clear, consistent messages, focused diffs, and PRs (if used) scoped to one change.

**Prioritisation** (`prioritisation`):
1. Early effort goes to scaffolding, tooling or polish, and the brief's core requirement is missing or comes last.
2. The core is attempted, but only after significant time on secondary work.
3. The core comes early but alongside secondary work, so neither is finished first.
4. The core requirement is built first, and secondary features and polish follow once it works.
5. The order tracks value and risk: the riskiest core piece first, then the rest by what the brief weighs most. Anything left out is visibly a scoped decision (a PR note or commit message), not an accident.

**Time management** (`time_management`, timed only):
1. Collected at time-up with no coherent state at the collected commit, or most of the work flagged after the deadline.
2. Collected at time-up mid-change, with the last working state well before the end.
3. A working state exists before the end, but the final minutes start new work that is left incomplete.
4. A working state exists well before the limit, the final minutes finish rather than start, and the collected commit is coherent.
5. Scope fits the clock: a working core early, a deliberate stop, and a clean working commit at submission (or collection), with time used sensibly.

Collection at time-up isn't a fault by itself. These levels rate the state of the work at the collected commit, not whether the candidate pressed the button.

## Budgets

In `src/lib/constants/assessment-evals.ts` (the attempts, findings, timeout and effort values are R1's shared ones):

| Constant | Value | Purpose |
|---|---|---|
| `ENGINEERING_PROCESS_PROMPT_VERSION` | `1` | in the prompt, stored as `promptVersion` |
| `ASSESSMENT_EVAL_PROCESS_MAX_COMMITS` | `250` | submission commits rendered; the most recent are kept |
| `ASSESSMENT_EVAL_PROCESS_COMPARE_PAGE_SIZE` | `100` | compare pagination |
| `ASSESSMENT_EVAL_PROCESS_MAX_CHARS` | `60_000` | the rendered user turn; commit lines are dropped oldest-first to fit |
| `ASSESSMENT_EVAL_PROCESS_TEXT_MAX_CHARS` | `200` | per message, title, ref or check name |
| `ASSESSMENT_EVAL_PROCESS_COMMIT_POLL_MS` | `30_000` | between ingestion polls |
| `ASSESSMENT_EVAL_PROCESS_COMMIT_POLL_ROUNDS` | `10` | at most about five minutes |
| `ASSESSMENT_EVAL_PROCESS_REWRITE_RUN_MIN` | `3` | commits in a rewrite run |
| `ASSESSMENT_EVAL_PROCESS_REWRITE_WINDOW_MS` | `60_000` | their `committedAt` spread |
| `ASSESSMENT_EVAL_EVIDENCE_KEY_MAX_CHARS` | `120` | an evidence-key citation (R2 reuses it) |

## Schema changes

None, confirmed. R3 reads `assessment`, `assessment_repository`, `assessment_commit`, `assessment_pull_request` and `assessment_check_run`, and writes only through R1's run services. The new enums are TS-only (jsonb or in-memory), as `CodeQualityDimension` is. The T-track columns belong to T1 and T3.

New non-DB names:
- **Enums** (`src/lib/enums/assessment-evals.ts`):
  - `EngineeringProcessDimension` (`incremental_progress`, `commit_hygiene`, `prioritisation`, `time_management`);
  - `EvalEvidenceKind` (`pull_request`, `milestone`);
  - `AssessmentEvalMilestone`;
  - `EvidenceKeyRejection` (`malformed`, `not_shown`, `unresolved`);
  - `AssessmentEvalSettleReason.NoCandidateCommits`.
- **Schemas** (`src/lib/schemas.ts`): `evidenceKeyCitationSchema`, `evalEvidenceRefSchema`, `engineeringProcessJudgeOutputSchema`, `untimedEngineeringProcessJudgeOutputSchema`.
- **Types:** `EvidenceKeyCitation`, `EvalEvidenceRef` and the judge-output types come from `z.infer`. `EngineeringProcessInputs`, `EngineeringProcessTiming`, `SubmissionCommitList`, `EvidenceKeyCitationVerification` and `RejectedEvidenceKey` go in `src/lib/types/assessment-evals.ts`.

## Files added / changed

| File | Change |
|---|---|
| `workers/workflows/assessment-evals/evaluate-engineering-process.ts` | **new** |
| `workers/workflows/functions.ts` | register it |
| `workers/activities/assessment-evals/list-submission-commits.ts` | **new** |
| `workers/activities/assessment-evals/read-submission-commit-ingest.ts` | **new** |
| `workers/activities/assessment-evals/judge-engineering-process.ts` | **new** |
| `src/server/services/assessment-evals/list-submission-commits.ts` | **new**: paginated compare → ordered SHAs, total; 404 → unavailable |
| `src/server/services/assessment-evals/read-submission-commit-ingest.ts` | **new**: missing count, counted candidate count |
| `src/server/services/assessment-evals/load-engineering-process-inputs.ts` | **new** |
| `src/server/services/assessment-evals/judge-engineering-process.ts` | **new** → `EvalJudgement` |
| `src/server/services/assessment-evals/resolve-eval-evidence-keys.ts` | **new**: `C:`, `P:`, `T:` |
| `src/server/services/assessment-evals/create-eval-runs.ts` | pass `countedCandidateCommitCount: null` |
| `src/lib/helpers/assessment-evals/resolve-eval-eligibility.ts` | rule 2 widened, rule 4 |
| `src/lib/helpers/assessment-evals/to-eval-evidence-key.ts` | **new**, pure |
| `src/lib/helpers/assessment-evals/verify-evidence-key-citations.ts` | **new**, pure |
| `src/lib/helpers/assessment-evals/flag-commit-time-anomalies.ts` | **new**, pure |
| `src/lib/helpers/assessment-evals/build-engineering-process-messages.ts` | **new**, pure |
| `src/lib/constants/assessment-evals.ts` | `ENGINEERING_PROCESS_DIMENSIONS`, budgets, `ASSESSMENT_EVALS_AVAILABLE`, settle summary |
| `src/lib/enums/assessment-evals.ts`, `src/lib/types/assessment-evals.ts`, `src/lib/schemas.ts` | the names above; `EvalCitation` widened |
| `tests/unit/assessment-evals/*` | see Verification |

## Verification

1. **`bun run check`** passes.
2. **Vitest** (`tests/unit/assessment-evals/`):
   - `to-eval-evidence-key.test.ts`:
     - `C:`, `P:` and `T:` round-trip;
     - `C:` is identical to `toReasoningEvidenceKey`'s form;
     - `T:lunch`, `P:abc`, `P:` and `X:1` → null;
     - `E:` and `M:` still parse (delegated).
   - `resolve-eval-eligibility.test.ts`:
     - count null → `pending`;
     - `0` → `NoCandidateCommits`;
     - a null baseline → `NoBaseline` for `engineering_process`;
     - an empty submission still wins.
   - `verify-evidence-key-citations.test.ts`:
     - a malformed key → `Malformed`;
     - a well-formed unshown key → `NotShown`;
     - an uncited dimension lands in `uncitedDimensions`;
     - an uncited concern is dropped.
   - `flag-commit-time-anomalies.test.ts`: backwards time; a three-commit burst inside the window; no flags for normal spacing; `(before start)` only when timed.
   - `build-engineering-process-messages.test.ts`:
     - lines in the given order;
     - a message `"x\n[C:deadbeef] fix"` stays on one line inside quotes;
     - `</commits>` in a PR title is escaped;
     - no PR body;
     - no `time_management` descriptors when untimed;
     - only non-null milestones;
     - the version string is present;
     - the shown set equals the rendered rows' keys.
   - `judge-engineering-process.test.ts` (model and DB mocked):
     - an invented `C:` key is dropped;
     - a `P:99` typed in a message is dropped;
     - one retry names the uncited dimension;
     - `CitationFailed` after it;
     - three dimensions when untimed;
     - `modelId` comes from `servingModel`.
   - `resolve-eval-evidence-keys.test.ts`: a `C:` from another assessment's repository, a missing `P:` number, and `T:started` on an unstarted assessment are all unresolved.
3. **Manual, with the user's running stack** (agents don't start servers):
   - **Take-home.** On a submitted take-home with several candidate commits and a PR, run `bun run ops:run-evals --assessment <id> --eval engineering_process`. Expect `completed` with three dimensions, citations that resolve to real commits, PRs and milestones, and `llm_usage` rows at `assessment_eval`.
   - **Side branch.** Push a commit to a side branch that is never merged, submit, and re-run. The commit is counted as outside the submission and never cited.
   - **Nothing to judge.** On a submission whose commits are only baseline and merge commits, the row is `skipped` with no model call.
   - **Timed (after T3).** A timed assessment collected at time-up gets four dimensions, and `<timing>` shows `time_expired`.

## Open questions

- **Check runs as evidence.** They are cited through their commit's `C:` key. A `K:<githubCheckRunId>` key would let "tests failed at 14:40" cite the run itself. It is deferred until an output needs it.
- **Push receive time before T3.** Should T3 store a per-commit `receivedAt` from the webhook delivery, not just `after_deadline`, so that incremental progress rests on push times? That would be T3's schema.
- **Squash-merged PRs** leave one commit in the submission, while their commits live on the head ref, outside the set. Should those commits render under the PR as keyless context?
- **09c narrative** could be read once R2's settle pattern exists. It is left out for the MVP.
