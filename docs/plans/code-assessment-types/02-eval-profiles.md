# 02 — Eval profiles

Part of [README](README.md). Depends on [01](01-task-types.md). [04](04-grading.md) assembles the reviewer prompt from a profile.

An **eval profile** is how the Code eval grades one task type: which dimensions, how the reviewer works through the submission, how it calibrates, and which automatic checks run. Profiles are written by us, versioned, and validated on fixtures ([07](07-validation.md)). Companies pick a type; they never see or edit a profile.

## Why platform-authored

- **Calibration.** A dimension's five level descriptors only mean something if they're the same across hundreds of submissions and checked against fixtures. A company-written scale can't be.
- **Comparability.** Every submission graded with the Bug fix profile v2 was graded the same way, so a role's distribution and a candidate comparison are fair.
- **Alignment is the criteria's job.** What a specific company cares about goes in success criteria ([03](03-success-criteria.md)), which are checks, not scales.

## The shape

`src/lib/constants/code-eval-profiles.ts`:

```ts
/** How the Code eval grades one task type. */
export type CodeEvalProfile = {
  version: number;
  dimensions: readonly CodeDimension[];          // exactly 4, in display order
  weights: Readonly<Record<CodeDimension, number>>; // for the dimensions above, sum to 1
  procedure: readonly string[];                  // how to work through the submission
  calibration: readonly string[];                // type-specific fairness rules
  referenceGuide: readonly string[];             // how to use the <reference> block
  checks: readonly CodeProfileCheck[];           // platform checks the runner adds (06)
};

/** Every task type's profile. */
export const CODE_EVAL_PROFILES: Record<CodeTaskType, CodeEvalProfile> = { … };
```

The type lives in `src/lib/types/assessment-evals.ts`.

## The dimension catalog

`CodeDimension` (TS-only, stored as keys in the `dimensions` jsonb) widens. Every dimension keeps the existing `EvalDimensionDefinition` shape, with five anchored level descriptors, in one catalog:

```ts
/** Every Code dimension any profile can grade, with its five anchored levels. */
export const CODE_DIMENSION_DEFINITIONS: Record<CodeDimension, EvalDimensionDefinition<CodeDimension>> = { … };
```

| Dimension | New? | What it asks |
|---|---|---|
| `structure_and_design` | existing | Are responsibilities and boundaries sound for the problem size? |
| `readability` | existing | Can a newcomer follow and change it? |
| `error_handling` | existing | Are failures and edge cases handled at the right layer? |
| `testing` | existing | Is the new behaviour tested meaningfully? |
| `fit_with_codebase` | new | Does the change follow the conventions, patterns and abstractions already there, rather than building a parallel world? |
| `change_footprint` | new | Is the change as small as the task needs: no unrelated edits, no scope creep, callers not broken? |
| `diagnosis` | new | Did they fix the root cause the reference names, or patch a symptom? Does the change show they understood why it broke? |
| `regression_protection` | new | Is there a test that fails before the fix and passes after, at the right level? |
| `behaviour_preservation` | new | Does the code do exactly what it did before, including edge cases the old code handled implicitly? |
| `design_improvement` | new | Is the target smell actually gone, and is the result simpler, not just different? |
| `measured_improvement` | new | Did the metric move, by how much against the target, and is the improvement real rather than an artefact of the benchmark? |
| `performance_tradeoffs` | new | Are the costs of the optimisation (memory, complexity, correctness risk) reasonable and visible? |

Level descriptors for the new dimensions are written with the profile and checked on fixtures before the type is offered.

## The profiles

Every profile grades **exactly four** dimensions. The tile radar, the tile grid and the scorecard all assume four, and a fixed count stops profiles growing into checklists.

| Type | Dimensions (weight) |
|---|---|
| `general` | structure_and_design (.25), readability (.25), error_handling (.25), testing (.25) |
| `greenfield` | structure_and_design (.35), error_handling (.25), testing (.25), readability (.15) |
| `extend_codebase` | fit_with_codebase (.35), change_footprint (.2), error_handling (.2), testing (.25) |
| `bug_fix` | diagnosis (.4), regression_protection (.3), change_footprint (.2), readability (.1) |
| `refactor` | behaviour_preservation (.4), design_improvement (.35), readability (.15), testing (.1) |
| `performance` | measured_improvement (.4), performance_tradeoffs (.25), behaviour_preservation (.25), readability (.1) |

Weights are a starting guess; [07](07-validation.md) tunes them.

### Procedure and calibration, per type

The procedure lines replace the one-size instruction "start from the diff, then read whole files". The calibration lines sit beside `CODE_REVIEW_CALIBRATION`, which stays as the shared rules.

| Type | Procedure (abridged) | Calibration (abridged) |
|---|---|---|
| `general` | today's | today's |
| `greenfield` | Start from the project layout and entry points, then the core module, then tests. Judge the shape of what they set up: dependencies, boundaries, where state lives | Scaffolding a generator wrote (lockfiles, config) is context, not graded |
| `extend_codebase` | Read the existing code around each touched area first, then the diff. Note conventions before judging | Following an existing convention the reviewer dislikes is fit, not a flaw |
| `bug_fix` | Read each reference bug's location first. Then find where the diff changes behaviour on that path. Then look for the regression test | A fix elsewhere that still removes the root cause counts. A fix that hides the symptom (catch, special case, retry) is a patch |
| `refactor` | Read the baseline version of each changed file beside the head version. List behaviours the old code had, then check each survives | Renames and moves alone are not design improvement. Never reward a larger diff |
| `performance` | Read the hot path the reference names, then the diff, then the benchmark result from the checks | An improvement the checks didn't measure is a claim, not a result |

The reviewer runs read-only (no shell), so "read the baseline version" means reading the scope diff plus the baseline copy the runner writes beside it ([04](04-grading.md)).

## The overall level

Today the model chooses the overall level, constrained to lie between the lowest and highest dimension level. The code eval overhaul audit flagged that as unexplainable.

**Proposed:** compute it. `computeCodeEvalLevel({ dimensions, profile })` in `src/lib/helpers/assessment-evals/compute-code-eval-level.ts` returns the weighted mean, rounded half up. The reviewer's output drops `level` for the Code eval only; the other evals are unchanged.

This needs agreeing with branch `aakashqqnr6` before either lands.

## Storage and versioning

**`assessment_eval_run`** gains two nullable columns:

| Column | Type | Notes |
|---|---|---|
| `code_task_type` | `code_task_type` pgEnum | The profile used. Null for other evals |
| `profile_version` | integer | The profile's `version` when the run was claimed |

- `prompt_version` stays: it's the shared contract version (`CODE_EVAL_PROMPT_VERSION`). A profile edit bumps only that profile's `version`.
- **Re-run** uses the current profile version and stores it. The inspector shows both versions, so a level change after a re-run is explainable.
- **Reading dimensions.** `ASSESSMENT_EVAL_DIMENSIONS[eval]` is replaced by `resolveEvalDimensions({ eval, codeTaskType })` in `src/lib/helpers/assessment-evals/resolve-eval-dimensions.ts`. `to-assessment-eval-run-view.ts` reads the run's stored type, not the assessment's, so a view always matches how the run was graded.
- **Output schema.** `codeEvalAgentOutputSchema` becomes a builder, `buildCodeEvalAgentOutputSchema(profile)`, using the existing `buildEvalJudgeOutputSchema` with the profile's four keys. The runner's JSON schema in the prompt is built from the same call.
- **Generated migration**, no hand fix.

## Comparing across types

Overall levels share a 1–5 scale, but a 4 on Bug fix and a 4 on Greenfield answer different questions.

- **Within a role assessment** everything is one type, so distributions, insights and sorting are unaffected.
- **Across assessments** (person page, copilot compare): show the type beside each Code level. Never put dimensions from different profiles in the same column.

## Done when

- Each type's profile builds a prompt and an output schema with exactly four dimensions; a unit test asserts four keys and weights summing to 1 for every profile.
- A General run produces a byte-identical system turn to today's prompt at the same `CODE_EVAL_PROMPT_VERSION` (snapshot test).
- A completed run stores `code_task_type` and `profile_version`, and its view renders the profile's labels and descriptors.
- `computeCodeEvalLevel` has unit tests for rounding and for each profile's weights.
