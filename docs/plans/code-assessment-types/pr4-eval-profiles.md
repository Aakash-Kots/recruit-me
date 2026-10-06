# PR 4 — Eval profiles and the computed level

Part of [README](README.md). The build plan for the fourth and last PR of the series, checked against `main` at `80292a0`. The design is [02](02-eval-profiles.md), the profile half of [04](04-grading.md)'s prompt assembly, and the Code-tab line from [05](05-outcomes-report.md). [PR 3](pr3-task-types.md) gave the reviewer the task type and the reference; this PR changes what the reviewer grades.

`feat(evals): code eval profiles and computed level`

After PR 3, a bug fix is graded by a reviewer that knows where the bug was but still scores structure and design, readability, error handling and testing. PR 4 ships profiles end to end:

- each task type gets a platform-authored **profile**: four dimensions with weights, a procedure, calibration and reference guidance;
- the reviewer's prompt, its output schema and the runner's answer check are built from the profile;
- the **overall Code level is computed** from the weighted dimension levels, not chosen by the model;
- each run stores the profile and version it was graded with, and the recruiter's views read them.

Reading Outcome's results, dropping criterion verdicts from the reviewer, the issue-count ranking signal, fixtures and widening the gate in production are all evals-v2 (see Out of scope).

## Corrections to 02, 04, 05 and evals-v2

Read these before building.

1. **General can't stay byte-identical (02, evals-v2 Validation).**
   - 02 wants General's prompt unchanged *and* a computed level. They conflict: computing the level means the reviewer stops giving one, so the shared rule "The overall level must lie between the lowest and the highest dimension level" (`build-eval-system-turn.ts:31`) and the schema's `level` field both go.
   - Every type, General included, gets the computed level. One rule for every Code run is easier to explain than "computed, except General".
   - General's dimensions, descriptors, procedure and calibration stay word for word, so its **dimension** levels keep their meaning. Only the overall level changes. It becomes the mean of the four dimension levels, which always lies inside the old allowed range.
   - evals-v2's "General parity" target is reworded to match (that doc's Validation table is edited in this PR).
2. **Weights are integer percentages (02).**
   - 02 types weights as fractions summing to 1. `0.35 * 3 + 0.25 * 4 …` picks up float error right at the `.5` boundaries that rounding decides on.
   - Each profile dimension carries `weightPercent`, and a profile's sum to 100. The mean is computed in integers, then rounded half up once.
   - The profile holds `dimensions: { key, weightPercent }[]` in display order, not a `Record<CodeDimension, number>`. A `Record` over the whole twelve-key catalog can't say "exactly these four".
3. **"Unbuilt scope" doesn't apply to the core of a typed task (02, 04).**
   - `CODE_REVIEW_CALIBRATION` says "Never mark down scope left unbuilt". For a bug fix that would forbid lowering diagnosis when a reference bug is left unfixed. But finding the bug *is* the task.
   - Each profile's calibration names the dimensions this exception covers:
     - bug fix: an unfixed reference bug lowers diagnosis and regression protection;
     - refactor: a smell left in place lowers design improvement;
     - performance: an untouched slow path lowers performance improvement.
   - The shared rule stays as written for everything else, including success criteria. Because those calibration lines come after `CODE_REVIEW_CALIBRATION` and `CODE_REVIEW_CRITERIA_RULES` ("Scope left unbuilt is a missed criterion, never a lower level"), each says outright that it overrides them.
   - `CODE_REVIEW_CRITERIA_RULES` drops "or the overall level": the overall level is no longer the reviewer's to change.
4. **`measured_improvement` can't be measured yet (02).**
   - The reviewer has no shell, and Outcome (which runs benchmarks) is evals-v2. A dimension called "measured" that is graded by reading would be mislabelled from day one, and keys are stored forever.
   - It becomes `performance_improvement` ("Performance improvement"): whether the change removes the stated bottleneck, judged by reading. A benchmark the candidate added is evidence, and a README number is a claim. When evals-v2 hands the reviewer Outcome's benchmark result, the descriptors are rewritten and the profile's `version` is bumped. The key stays.
5. **No baseline copies (02, 04).**
   - 02 has the runner write baseline copies of changed files for refactor and performance. The scope diff (`.git/review-scope.diff`, written with git's default context) already holds every removed line beside what replaced it, and that is what the refactor procedure reads.
   - Writing copies means more runner code, more files in the slot, and more paths to fence out of citations (removed code can't be cited). Defer it until evals-v2 fixtures show the reviewer missing an old behaviour that the diff hides.
6. **The runner checks answers against the profile, so the template must be rebuilt (04).**
   - PR 3 needed no rebuild. PR 4 does: `run-review-session.ts:317` parses each answer against `codeEvalAgentOutputSchema` inside the VM, to decide its retry.
   - An old runner would demand General's four keys and a `level`, and its retry turn would talk a bug-fix reviewer back into General's keys. The server's parse would then refuse the answer.
   - The job carries the keys (§4), so later profile edits need no rebuild, the same way `criterionIds` and `model` already work. This PR still needs one rebuild: `cd reviewer-runner && bun run build:template`.
7. **Nobody emits the live-stream event yet (05).**
   - `answerAcceptedEvalRunEventSchema` (`schemas.ts:2871-2878`) has a `level` and `z.enum(CodeDimension)`, but nothing on `main` emits `AnswerAccepted`; the live-stream branch never merged.
   - The schema widens with the enum on its own, and `max(Object.keys(CodeDimension).length)` follows. It is otherwise left untouched: with no emitter, its required `level` binds nothing yet.
8. **The Task type fact moves to the run (05).**
   - PR 3's About fact reads the attempt's pinned type (`eval-report-about.tsx:44-49`). A run graded before this PR used General's dimensions whatever that type says.
   - The fact reads the run's stored profile instead, so it always says how the run was graded. Runs from before this PR show "General (before profiles)".

## Scope

### 1. The dimension catalog

`src/lib/enums/assessment-evals.ts`, `CodeDimension` (TS only, stored as keys in `dimensions` jsonb) gains:

```ts
FitWithCodebase = "fit_with_codebase",
ChangeFootprint = "change_footprint",
Diagnosis = "diagnosis",
RegressionProtection = "regression_protection",
BehaviourPreservation = "behaviour_preservation",
DesignImprovement = "design_improvement",
PerformanceImprovement = "performance_improvement",
PerformanceTradeoffs = "performance_tradeoffs",
```

`src/lib/constants/assessment-evals.ts`:

- `CODE_EVAL_DIMENSIONS` (the array of four) becomes `CODE_DIMENSION_DEFINITIONS: Record<CodeDimension, EvalDimensionDefinition<CodeDimension>>`. The four existing entries are moved over unchanged.
- The eight new entries use the descriptors below. They are first drafts; evals-v2's fixtures tune them, and each tuning bumps the profile's `version`.

Like today's descriptors, level 3 is competent work with visible gaps. Every level describes the code, never how much of it there is.

**`fit_with_codebase`**, "Fit with the codebase":

1. Ignores the codebase: builds a parallel structure, duplicates existing helpers and uses its own conventions throughout.
2. Sits beside the codebase more than inside it. Some existing patterns are reused, but helpers are duplicated or conventions broken where an existing one clearly applies.
3. Mostly follows the codebase's conventions and reuses the obvious existing pieces. A few places reinvent something that already existed, or put code in an unexpected layer.
4. Reads as if a regular contributor wrote it: placed where the codebase would put it, reusing its abstractions, naming and error patterns.
5. Extends the codebase's own abstractions where they were meant to grow, and leaves them more coherent. A maintainer could not tell the change from the original authors' work.

**`change_footprint`**, "Change footprint":

1. Sprawling: large unrelated edits, reformatting or rewrites bury the change, or existing callers are broken.
2. The change is there, but surrounded by unneeded edits, renames or speculative additions.
3. Mostly scoped to the task, with a few unrelated edits or a larger change than needed in one place.
4. Tight: every edit serves the task, callers and interfaces keep working, and any wider change is deliberate.
5. The smallest change that fully does the job. Nothing a reviewer would ask to split out, and any necessary ripple is handled cleanly.

**`diagnosis`**, "Diagnosis":

1. No root cause is addressed: the change misses the bug, or only suppresses the symptom where it shows.
2. The symptom is patched near where it surfaces and the root cause is left in place, or only one of several bugs is touched.
3. The main bug's root cause is fixed, but another bug is left or patched at the symptom, or the fix is broader than the cause.
4. Each bug's root cause is fixed in the right place, and the change shows why it broke.
5. Every root cause is fixed precisely, other places with the same flaw are found, and the fix does not depend on the reported inputs.

**`regression_protection`**, "Regression protection":

1. No test exercises the fixed behaviour.
2. A test touches the area but would pass with the bug still present, or asserts only the reported input.
3. A test reproduces the main bug and would fail without the fix. Other bugs or the cases around it are untested.
4. Each fixed bug has a test that would fail before the fix and pass after, at a level that would catch it coming back.
5. The tests pin the root cause, not just the reported input: neighbouring cases are covered, and the tests read as the bug report.

**`behaviour_preservation`**, "Behaviour preservation":

1. Behaviour visibly changed: outputs, errors or public interfaces differ from before.
2. The main path is preserved, but edge cases the old code handled (empty input, errors, ordering, nulls) are lost.
3. Behaviour is preserved on the paths that matter, with one or two implicit behaviours dropped or changed without notice.
4. Behaviour is preserved, including the old code's implicit edge cases, and any intended change is called out.
5. Plainly the same behaviour: preserved edge cases are pinned by tests or obvious from the code, and nothing changed silently.

**`design_improvement`**, "Design improvement":

1. The target problem remains, or the code is worse: more indirection, more duplication, or the smell moved rather than removed.
2. Code was moved or renamed, but the underlying problem is mostly intact.
3. The target smell is reduced in the main places, though some remains, or the new structure adds complexity of its own.
4. The target smell is gone and the result is simpler: fewer concepts, clearer boundaries, less duplication.
5. The new design makes the problem hard to reintroduce, and it is plainly simpler than both the old code and the obvious alternatives.

**`performance_improvement`**, "Performance improvement" (Correction 4):

1. Nothing on the slow path changes, or the change cannot plausibly move the stated metric.
2. Surface tweaks on the slow path, or caching the wrong thing, are unlikely to reach the target.
3. The main bottleneck is addressed with a plausible gain, but obvious cost is left behind, or the target looks out of reach.
4. The bottleneck is removed by a change whose gain is clear from the code, such as quadratic work made linear, and a measurement in the repository backs it.
5. A decisive, well-targeted improvement that holds across input sizes, not just the benchmark case, backed by a benchmark in the repository.

**`performance_tradeoffs`**, "Performance trade-offs":

1. Speed is bought with correctness risk or hidden cost: races, unbounded caches or memory, or broken edge cases.
2. The costs are significant and unacknowledged: memory growth, much harder code, or new failure modes.
3. The costs are reasonable on the main path, but one (memory, invalidation, complexity) is unaddressed or unexplained.
4. The costs are bounded and visible: caches are bounded and invalidated, complexity is contained, and the trade-off is noted.
5. As simple as the gain allows. The costs are bounded and explained, and the code makes the trade-off easy to revisit.

### 2. Profiles

**Type** (`src/lib/types/assessment-evals.ts`):

```ts
/** One dimension a profile grades and its share of the overall level. */
export type CodeProfileDimension = {
  key: CodeDimension;
  /** Whole percent; a profile's four sum to 100. */
  weightPercent: number;
};

/** How the Code eval grades one task type. */
export type CodeEvalProfile = {
  version: number;
  /** Exactly four, in display order. */
  dimensions: readonly CodeProfileDimension[];
  /** Replaces the instruction sentence that says where to start reading. */
  procedure: string;
  /** Appended to the shared calibration. */
  calibration: readonly string[];
  /** Appended to the reference rules when a reference is rendered. */
  referenceGuide: readonly string[];
};

/** Which profile and version graded a Code run. */
export type CodeEvalProfileStamp = {
  codeTaskType: CodeTaskType;
  profileVersion: number;
};
```

**Constants** (`src/lib/constants/code-eval-profiles.ts`, new): `CODE_EVAL_PROFILES: Record<CodeTaskType, CodeEvalProfile>`, every version `1`, and `CODE_EVAL_PROFILE_DIMENSION_COUNT = 4`. General's procedure interpolates `CODE_REVIEW_SCOPE_DIFF_PATH`, so the file imports it from `constants/code-review.ts`.

| Type | Dimensions (weight %) |
| --- | --- |
| `general` | structure_and_design 25 · readability 25 · error_handling 25 · testing 25 |
| `greenfield` | structure_and_design 35 · error_handling 25 · testing 25 · readability 15 |
| `extend_codebase` | fit_with_codebase 35 · testing 25 · change_footprint 20 · error_handling 20 |
| `bug_fix` | diagnosis 40 · regression_protection 30 · change_footprint 20 · readability 10 |
| `refactor` | behaviour_preservation 40 · design_improvement 35 · readability 15 · testing 10 |
| `performance` | performance_improvement 40 · performance_tradeoffs 25 · behaviour_preservation 25 · readability 10 |

Display order is weight order, so the heaviest dimension leads the tile and the scorecard. General keeps today's order.

**Procedure** (the sentence that replaces "Start from {diff}, then read whole files, callers and tests to judge it in context."):

| Type | Procedure |
| --- | --- |
| `general` | Today's sentence, unchanged. |
| `greenfield` | Start from the project layout and its entry points, then the core module, then the tests. Judge the shape they set up: dependencies, boundaries and where state lives. |
| `extend_codebase` | Before judging, read the existing code around each area the diff touches and note its conventions; then read the diff against them. |
| `bug_fix` | Start at each bug's location in <reference>, then find where the diff changes behaviour on that path, then look for a test that reproduces it. |
| `refactor` | Start from the diff's removed lines: list what the old code did, including edge cases it handled implicitly, then check each one survives in the new code. |
| `performance` | Start at the slow path <reference> names, then the diff's changes to it, then any benchmark or measurement the candidate added. |

Procedures that name `<reference>` still read correctly without one: the reference is required to publish those types (PR 3), and an attempt issued before PR 3 is General.

**Calibration** (appended after `CODE_REVIEW_CALIBRATION`, under a "For this task type:" line; General adds nothing):

- **greenfield:** Generated scaffolding (lockfiles, framework boilerplate, config) is context, not graded.
- **extend_codebase:**
  - Following an existing convention you would not have chosen is fit, not a flaw.
  - Changing existing code is fine when the feature needs it. Judge how much was changed under change footprint.
- **bug_fix:**
  - A fix in a different place that removes the same root cause is a full fix.
  - A catch, guard, retry or special case that hides the symptom is a patch, however tidy.
  - A bug left unfixed lowers diagnosis and regression protection. Fixing the bugs is the task, so this overrides the rules against marking down unbuilt scope (Correction 3).
- **refactor:**
  - Renames and moves alone are not design improvement. Never reward a larger diff.
  - Changed behaviour is a preservation flaw even when the new behaviour seems better.
  - A smell left in place lowers design improvement. Removing it is the task, so this overrides the rules against marking down unbuilt scope (Correction 3).
- **performance:**
  - You cannot run the code. Judge the improvement by what the change does to the work on the slow path.
  - A README or comment claiming a speed-up is a claim; a benchmark in the repository is evidence.
  - A slow path left untouched lowers performance improvement. Speeding it up is the task, so this overrides the rules against marking down unbuilt scope (Correction 3).

**Reference guide** (appended after `CODE_REVIEW_REFERENCE_RULES`, only when the reference block renders):

- **bug_fix:** Each [Bn] is one planted bug. Grade diagnosis and regression protection against every one of them.
- **refactor:** The behaviour to preserve is what behaviour preservation is graded against. The smell is what design improvement is graded against.
- **performance:** The metric, baseline and target say which path matters and how much faster counts.
- **extend_codebase:** Conventions and expected areas are where to look first. A change elsewhere that fits the codebase is fine.
- **greenfield:** Design points are what a strong design addresses. A different design that handles them counts.

**Helpers** (all in `src/lib/helpers/assessment-evals/`):

- `resolve-code-eval-profile.ts`: `resolveCodeEvalProfile(codeTaskType: CodeTaskType | null): CodeEvalProfile`, which reads null as General through `resolveCodeTaskType`.
- `resolve-eval-dimensions.ts`: `resolveEvalDimensions({ eval, codeTaskType })` returns the definitions in display order. For Code it maps the profile's keys through `CODE_DIMENSION_DEFINITIONS`; for the other evals it returns their arrays. It replaces `ASSESSMENT_EVAL_DIMENSIONS`, which is deleted.
- `compute-code-eval-level.ts`: `computeCodeEvalLevel({ dimensions, profile })` returns the weighted mean, rounded half up: `Math.floor((Σ level × weightPercent + 50) / 100)`. It throws `ValidationError` if a profile key has no graded dimension, which the output schema already rules out.

### 3. Prompt and output schema

**Schema** (`src/lib/schemas.ts`):

- `buildEvalJudgeOutputSchema` is split: its shared fields (summary, dimensions, findings) move into a private `buildEvalJudgeOutputShape`, and the dimension-coverage refinement into `describeJudgedDimensionsIssue`. `buildEvalJudgeOutputSchema` keeps the `level` and its range check for AI collaboration and engineering process, which are unchanged.
- `codeEvalAgentOutputSchema` and `codeEvalAgentOutputWithCriteriaSchema` become `buildCodeEvalAgentOutputSchema({ dimensionKeys })` and `buildCodeEvalAgentOutputWithCriteriaSchema({ dimensionKeys })` (the latter via `.safeExtend`). They build from the shared shape with no `level`, using `z.enum(dimensionKeys).enum` the way the untimed engineering-process schema does. zod v4 refuses `.omit` on a refined object, hence builders of their own rather than an `isLevelComputed` option on the shared one.
- A `level` the model adds anyway is stripped by the parse, never read.
- `CodeEvalAgentOutput` is inferred from the builder's return type, so `key` is typed `CodeDimension` everywhere downstream (`verifyCodeLineCitations`, `listCitedCodePaths`, `clampCodeReviewAnswer`).

**System turn** (`build-eval-system-turn.ts`):

- `BuildEvalSystemTurnInput` gains `isLevelComputed?: boolean`. When true, rule 3 reads "Give no overall level; it is computed from the dimension levels." instead of the range rule.
- The weights are never shown to the reviewer: each dimension is graded on its own scale, and showing weights invites steering the overall.

**Code prompt** (`build-code-review-agent-prompt.ts`):

- `BuildCodeReviewAgentPromptInput` is unchanged. The profile is resolved inside from `codeTaskType`, so callers stay as PR 3 left them.
- `renderInstructions` takes the procedure in place of its fourth sentence.
- `buildEvalSystemTurn` gets `dimensions: resolveEvalDimensions({ eval: Code, codeTaskType })` and `isLevelComputed: true`.
- `renderTaskBlock` appends the profile's `referenceGuide` after `CODE_REVIEW_REFERENCE_RULES`.
- `CODE_REVIEW_CRITERIA_RULES` reads "Criteria never change a dimension level." (Correction 3).
- The calibration block becomes `CODE_REVIEW_CALIBRATION` plus the profile's lines.
- The answer format's JSON schema is built per call from `buildCodeEvalAgentOutputSchema`. The module-level `AGENT_OUTPUT_*_JSON_SCHEMA` constants go.
- `CODE_EVAL_PROMPT_VERSION` 6 → 7: the answer contract dropped `level` (Correction 1). Every v6 run reads as stale and offers a re-run, as after every version bump.

The system turn stays byte-stable per brief version, profile and profile version, so caching is unaffected.

### 4. The runner

`codeReviewJobSchema` gains `dimensionKeys: z.array(z.enum(CodeDimension)).length(CODE_EVAL_PROFILE_DIMENSION_COUNT)`, with General's four as the default:

- `start-code-review-slot.ts` writes `resolveCodeEvalProfile(toCodeTaskType(reviewed.codeTaskType)).dimensions` keys into the job.
- `run-review-session.ts` `checkAnswer` takes the job's `dimensionKeys` and parses with `buildCodeEvalAgentOutputSchema({ dimensionKeys })`, the same split as today: criteria are read apart by `readCodeCriterionAnswers`.
- The runner never computes the level. The server's parse is final, as now.
- The template is rebuilt once with this PR (Correction 6). No runner test builds a job or calls `checkAnswer` (`__tests__` covers slot config, answer extraction and session stats), so the coverage sits in the app: the slot test reads `dimensionKeys` back from the job file, and the schema test refuses General's keys for a bug fix.

### 5. Verdict and storage

**`assessment_eval_run`** (`schema.ts` only; the user generates the migration):

| Column | Type | Notes |
| --- | --- | --- |
| `code_task_type` | `code_task_type` pgEnum, nullable | The profile that graded the run. Null on other evals, and on Code runs from before this PR, which read as General |
| `profile_version` | integer, nullable | That profile's `version` |

- A check, the table's first: `assessment_eval_run_code_profile_check`, `(eval = 'code' or code_task_type is null) and ((code_task_type is null) = (profile_version is null))`. Only Code runs carry a stamp, and a stamp is both columns or neither.
- The enum already exists (PR 3), so this adds columns only. No hand fix.

**Verdict** (`to-code-review-verdict.ts`):

- `EvalRunProvenance` and `ToCodeReviewVerdictInput` (`src/lib/types/code-review.ts`) gain `codeTaskType`. `readEvalRunProvenance` (`src/server/services/code-review/read-eval-run-provenance.ts`) already joins `assessment`, and selects `assessment.code_task_type`, which is pinned at issue and never changes.
- The verdict resolves the profile, parses with its schema, verifies as now, then sets `level: computeCodeEvalLevel(...)`.
- It stamps `codeProfile: { codeTaskType, profileVersion }` on both completed and citation-failed judgements, next to `promptVersion`. The version is the constant at collect time, the same small deploy race `promptVersion` already accepts.

**Store** (`store-eval-run-result.ts`): `CompletedEvalJudgement` and `CitationFailedEvalJudgement` gain `codeProfile?: CodeEvalProfileStamp | null`, like `criteria`. The update writes both columns, and the evidence-key judges leave them null.

**Re-run:** `rerunEvalRun` doesn't reset `promptVersion`, and leaves the two new columns alone the same way. Collect overwrites all three, so a re-run is graded with and stamped by the current profile version. Nothing else changes.

### 6. Recruiter display

**View** (`to-assessment-eval-run-view.ts`):

- `toDimensionViews` resolves definitions with `resolveEvalDimensions({ eval: run.eval, codeTaskType: run.codeTaskType })`, the run's type, never the assessment's.
- Labels and descriptors come from `CODE_DIMENSION_DEFINITIONS` by key, so a pre-profile run always shows General's labels.
- `AssessmentEvalRunMeta` gains `codeProfile: CodeEvalProfileStamp | null`.
- **Staleness:** `isEvalPromptStale` also returns true when a Code run's `profileVersion` is below its profile's current version. The input gains the two flat fields `codeTaskType` and `profileVersion`, not a nested stamp, so both callers keep passing a run row directly. The re-run controls already act on it.
- **Cohort cells:** `to-eval-cell-summaries.ts` calls `isEvalPromptStale` with an `EvalRunLevelRecord`, filled by `readLatestEvalRunsByAssessmentId` (`src/server/services/assessment-evals/helpers.ts`). The record and that select gain both columns.
- **Stale line** (`eval-report-verdict.tsx`): a run stale only by profile would read "Judged under prompt v7; this eval now runs v7". The copy branches: prompt-stale keeps today's sentence; profile-stale reads "Graded with the Fix a bug profile v1; this eval now uses v2."

**Tile** (`eval-tile-grid.tsx`): under the Code tile's title, one muted line, "Graded as Fix a bug", from `CODE_TASK_TYPE_POLICIES[type].label`. No line for General, or for a pre-profile run, so General-only production looks the same.

**Radar and scorecard:** these already render whatever four dimensions the view holds (`eval-tile-radar.tsx:74-82`). The only check is visual: the longest new labels, "Behaviour preservation" and "Regression protection", must wrap cleanly at `LABEL_WRAP_CHARS`.

**About** (`eval-report-about.tsx`): the Task type fact reads `run.codeProfile` (Correction 8). It shows "Fix a bug · profile v1", or "General (before profiles)" when the stamp is null. The `codeTaskType` prop and its threading through `eval-report-panel.tsx` go. `AssessmentBusinessDetail.codeTaskType` had no other reader, so it and its line in `load-assessment.ts` go too.

**Inspector:** no change. `eval-inspector.tsx` renders no prompt version; the version shows in the About facts and the stale line, and the About fact already carries the profile stamp. 05's rendered `<reference>` and `<success_criteria>` view stays with the evals-v2 candidate report, as PR 3 decided.

### 7. Callers of the old constants

- `scripts/dev/seed-test-data.ts:573` reads `resolveEvalDimensions` with General, and seeds a computed level for Code.
- `brief-eval-distributions.tsx` and `load-role-assessment-insights.ts` read only the overall `level`. A role assessment has one type, so they need no change.
- `answerAcceptedEvalRunEventSchema` widens on its own (Correction 7).

## Out of scope

- **Outcome as evidence, and no more criterion verdicts from the reviewer** (evals-v2 [Code](../evals-v2/README.md#code--is-what-they-shipped-good)). The reviewer keeps writing verdicts until Outcome lands.
- **Issue count** for ranking ties (evals-v2).
- **Fixtures, hand labels and weight tuning** (evals-v2 [Validation](../evals-v2/README.md#validation)). Weights and descriptors here are first drafts.
- **Widening `CODE_TASK_TYPES_AVAILABLE` in production.** It stays `[General]` until each type's fixture report passes.
- **Baseline copies** (Correction 5).
- **Cross-assessment comparison notes** on the person page and in copilot compare (02 "Comparing across types"). The person page and copilot don't render Code dimensions today. The note comes with evals-v2 ranking.

## Migration

Generated from `schema.ts`: two nullable columns and one check on `assessment_eval_run`, as `0104_amused_ted_forrester`. The generate script pushed it to `main` (`8ca4d0b`) and it is applied to the dev DB. No hand fix.

**Deploy:** rebuild the reviewer template in the same release (`cd reviewer-runner && bun run build:template`), or bug-fix, refactor and performance reviews will fail their answer check (Correction 6). A short lag is not an outage:

- the old template ignores the new job field (zod strips unknown keys);
- it still demands a `level`, which costs a General review one retry turn, and the server strips the `level` it gets;
- non-General types are gated off in production (`CODE_TASK_TYPES_AVAILABLE = [General]`).

## Tests

**Update:**

- `eval-judge-output-schema.test.ts`: the Code cases drop `level`. The range cases move to an engineering-process schema, which keeps them.
- `clamp-code-review-answer.test.ts`, `to-code-review-verdict.test.ts`, `verify-code-line-citations.test.ts`: fixtures lose `level`, and the verdict tests pass `codeTaskType`.
- `build-code-review-agent-prompt.test.ts`: the test uses `toContain`/`indexOf`, not a byte comparison, so "General unchanged" (Correction 1) becomes concrete assertions: today's procedure sentence, General's four keys in today's order, no "For this task type:", no `level` in the answer schema, and the computed-level rule 3.
- `to-assessment-eval-run-view.test.ts`, `to-eval-cell-summaries.test.ts` and the meta fixtures elsewhere: rows gain the two columns, metas gain `codeProfile`.
- `store-eval-run-result.test.ts`: both outcomes write the stamp; a judgement without one writes nulls.
- `start-code-review-slot.test.ts`: the job carries General's keys for an untyped attempt and the bug-fix keys for a bug fix.

**Add:**

- **`code-eval-profiles.test.ts`:** every profile has exactly four distinct keys, weights summing to 100, and a non-empty procedure; every catalog key has five descriptors; General's procedure equals today's sentence.
- **`compute-code-eval-level.test.ts`:**
  - General 4,4,3,3 → 4 (3.5 rounds up), and 4,3,3,3 → 3;
  - bug fix with diagnosis 5 and the rest 2 → 3 (3.2);
  - the result always lies between the lowest and highest dimension level, for every profile over all level combinations.
- **`resolve-eval-dimensions.test.ts`:** Code with null → General; each type's labels in weight order; the other evals unchanged.
- **`build-code-review-agent-prompt.test.ts`** (extend):
  - a bug fix lists diagnosis first, carries its procedure, calibration and reference guide, and its JSON schema has no `level`;
  - no profile's weights appear in any prompt.
- **`to-code-review-verdict.test.ts`** (extend): a bug-fix answer with General's keys is citation-failed; a valid one stores the computed level and the stamp.
- **`eval-display-helpers.test.ts`** (extend; there is no `is-eval-prompt-stale.test.ts`): a Code run at an older profile version is stale; a run with no stamp is stale only by prompt version.
- **`eval-judge-output-schema.test.ts`** (extend): the bug-fix schema refuses General's keys and accepts its own, and strips a `level`.

## Done when

- `bun run check` passes, and the reviewer runner's own tests pass.
- After the template rebuild, a bug-fix review on dev stores diagnosis, regression protection, change footprint and readability, the computed level, and `bug_fix` / `1` in the new columns. The tile reads "Graded as Fix a bug".
- A General review stores today's four dimensions, a computed level, and `general` / `1`.
- A run from before this PR still renders with General's labels, and shows a re-run offer.
