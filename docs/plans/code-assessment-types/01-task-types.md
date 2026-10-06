# 01 — Task types

Part of [README](README.md). Defines what kind of coding work an assessment asks for. [02](02-eval-profiles.md) turns each type into a profile the reviewer grades with.

## Why a type

A bug fix tests diagnosis. A refactor tests whether behaviour survives the change. A greenfield build tests design from nothing. Today all three get the same four dimensions, so the reviewer grades a one-line root-cause fix on "structure and design", and grades a refactor without knowing the point was to keep behaviour identical.

The type is the one fact that changes **what good looks like**, so it's chosen up front and pinned.

## The types

`CodeTaskType` in `src/lib/enums/assessments.ts`, mirrored by a `code_task_type` pgEnum in `schema.ts` with identical values.

| Value | Label | The candidate is asked to… | Starter repo | Reference (grader-only) |
|---|---|---|---|---|
| `greenfield` | Build from scratch | build a feature or small app with little or no starting code | Optional | Optional: design points a strong answer would consider |
| `extend_codebase` | Extend a codebase | add a feature to an existing, non-trivial codebase | **Required** | Optional: the conventions that matter, the files a good change would touch |
| `bug_fix` | Fix a bug | find and fix one or more planted bugs from a symptom report | **Required** | **Required**: each bug's symptom, root cause and location; optional repro command |
| `refactor` | Refactor | improve the structure of working code without changing what it does | **Required** | **Required**: the behaviour to preserve and the test command that proves it; the smell to fix |
| `performance` | Make it faster | improve a measured property (latency, throughput, memory) | **Required** | **Required**: the metric, the benchmark command, the baseline figure, the target |
| `general` | General | anything that doesn't fit | Optional | None |

- **`general`** is today's behaviour: the same four dimensions and the same prompt. Assessments created before types read as General (below).
- **One type per assessment.** "Fix the bug, then add a feature" picks its primary type; success criteria ([03](03-success-criteria.md)) cover the rest. See the README's open question 1.

## The reference

Facts the grader needs and the candidate must never see. It's what lets the reviewer say "they patched the symptom in the controller; the bug was the off-by-one in the pager" instead of guessing what was planted.

- **Shape:** `codeTaskReferenceSchema` in `src/lib/schemas.ts`, a discriminated union on `type`. One variant per type; `general` has none.

```ts
// bug_fix
{ type: "bug_fix", bugs: [{ id, symptom, rootCause, location, reproCommand? }] }   // 1–3 bugs
// refactor
{ type: "refactor", preserve: string, testCommand: string, smell: string }
// performance
{ type: "performance", metric: string, benchmarkCommand: string, baseline: string, target: string }
// extend_codebase
{ type: "extend_codebase", conventions?: string, expectedAreas?: string[] }
// greenfield
{ type: "greenfield", designPoints?: string[] }
```

- **Text limits** are constants in `src/lib/constants/code-task-types.ts` (`CODE_TASK_REFERENCE_TEXT_MAX`, `CODE_TASK_MAX_BUGS = 3`).
- **Commands** in the reference (`reproCommand`, `testCommand`, `benchmarkCommand`) are run at baseline and head by evals-v2's [Outcome](../evals-v2/README.md#outcome--did-they-get-it-working) eval. They're optional for `bug_fix`; without one Outcome drafts a repro from the reference text, and the reviewer judges the fix by reading.
- **Grader-only, always.** The reference is never rendered into the README (`write-brief-readme.ts`), the candidate brief page, or any candidate-facing payload. A unit test asserts the candidate projection carries no reference keys, the same way simulations test that case notes carry no persona or must-do keys.

## Storage

**`role_assessment`:**

| Column | Type | Notes |
|---|---|---|
| `code_task_type` | `code_task_type` pgEnum, nullable | Set for every new code assessment; null for simulations and for code assessments created before this series |
| `code_task_reference` | jsonb `CodeTaskReference`, nullable | Content: an edit after the first issue bumps `version` |

**`assessment`** (pinned at issue, like `environment` and `followUpQuestions`):

| Column | Type | Notes |
|---|---|---|
| `code_task_type` | `code_task_type` pgEnum, nullable | |
| `code_task_reference` | jsonb, nullable | Bug ids minted at issue, so verdicts never point at an array index |

- **Null means General.** `resolveCodeTaskType({ kind, codeTaskType })` in `src/lib/helpers/assessments/resolve-code-task-type.ts` returns `CodeTaskType.General` for a code row with null, and is the only place that reads the column raw. No backfill, so existing scores keep meaning what they meant.
- **Validation:** a `superRefine` on the create/update schemas requires a type for new code assessments, requires a reference for the types marked Required above, and requires a template repo for those marked Required. A type and its reference must match variants.
- **Generated migration.** Two nullable columns on each table and one new enum; no hand fix.

## Kind policy

`AssessmentKindPolicy` (`src/lib/constants/assessment-kinds.ts`) gains nothing per type. Type-level policy lives beside the profiles:

```ts
/** What each code task type needs from the company and offers in the wizard. */
export const CODE_TASK_TYPE_POLICIES: Record<CodeTaskType, CodeTaskTypePolicy> = { … };
// { label, description, needsTemplateRepository, needsReference, wizardExample }
```

## Setup wizard

`assessment-setup-wizard.tsx`, Draft B chapters.

- **Type chapter.** After choosing Coding task, a second row of cards picks the task type. Each card: label, one-line description, and what it needs ("Needs a starter repo with the bug planted in it"). Cards for types not yet in `CODE_TASK_TYPES_AVAILABLE` (evals-v2 [Validation](../evals-v2/README.md#validation)) are hidden. Chosen at creation and fixed afterwards, like `kind`; edit mode shows it read-only.
- **Brief chapter** gains two steps, added to the code policy's `setupSteps`:
  - `AssessmentSetupStep.Reference` — the type's reference form, headed "For the grader only. The candidate never sees this." Hidden for `general`.
  - `AssessmentSetupStep.Criteria` — [03](03-success-criteria.md).
- **Setup chapter.** The template repo field becomes required for the types that need it, with the reason in its helper text.
- **Review chapter** lists the type, the reference (collapsed) and the criteria.
- `ASSESSMENT_SETUP_FIELD_STEPS` (`src/lib/constants/assessments.ts`) maps `codeTaskType` → `Type`, `codeTaskReference` → `Reference`, `successCriteria` → `Criteria`, so a validation error opens the right step.

## Copilot

`build-action-tools.ts`:

- `propose_create_role_assessment` accepts `codeTaskType` and `codeTaskReference`.
- `propose_update_role_assessment` accepts `codeTaskReference` but not `codeTaskType` (fixed after creation).
- The tool descriptions list the types with one line each, so the copilot can pick one from "I want to see how they debug".

## Done when

- A new code assessment can't be published without a type, and a bug-fix one can't be published without a reference and a template repo.
- An assessment issued, then edited, keeps its pinned type and reference.
- A pre-series code assessment resolves to General and is graded exactly as today.
- No candidate-facing payload, README or page contains reference text (unit test on the projection).
- Unit tests: the create/update `superRefine` per type; `resolveCodeTaskType`.
