# 03 — Success criteria

Part of [README](README.md). Independent of task types: any code assessment, General included, can have criteria. [04](04-grading.md) grades them; [05](05-outcomes-report.md) shows them.

**Shipped in PRs 1 and 2**, except starter chips, which come with PR 3 or 4. In [evals-v2](../evals-v2/README.md), the Outcome eval takes over criterion verdicts and exercises each criterion by running the submission, so there is no separate "checked" kind and no hidden criterion.

**Success criteria** are the company's statement of what must be true of a good submission. They answer "did they hit the goal?", separately from the Code quality level, which answers "is the code good?".

## Why a checklist, not a scale

- A company-written 1–5 scale can't be calibrated, and every company's "4" would mean something different.
- A criterion is a statement that is true or false of a submission. That is easy to write, easy to verify against citations, and easy for a recruiter to read: "4 of 5 must-haves met".
- It's the same shape simulations already use for must-dos, so the verdict values and UI are shared.

## The criterion

`successCriterionSchema` in `src/lib/schemas.ts`:

| Field | Type | Rule |
|---|---|---|
| `id` | string | Minted at issue (below) |
| `text` | string ≤ 240 | One checkable statement, present tense: "Duplicate webhook deliveries are processed once" |
| `priority` | `SuccessCriterionPriority` | `must`, `should`, `nice` |

- **Enums:** `SuccessCriterionPriority` in `src/lib/enums/success-criteria.ts`. TS-only, stored inside jsonb.
- **Limits:** at most `SUCCESS_CRITERIA_MAX = 8`, in `src/lib/constants/success-criteria.ts`. More than eight is a spec, not a goal list, and the reviewer's attention splits.
- **A criterion is not a dimension.** "Code is readable" is rejected by the authoring hint and the drafting prompt: quality is the profile's job.

## The fairness rule

Judging a candidate against a goal they were never told is hard to defend, and it makes the result look arbitrary to a recruiter who later reads the brief.

- **Every criterion is visible to the candidate.** There are no grader-only criteria and no hidden tests: companies won't write or maintain them, and evals-v2's Outcome QAs the visible criteria instead.
- The candidate sees criteria **text only**: never priority.

## Storage

Same pattern as follow-up questions: authored on the role assessment, pinned onto the assessment at issue with ids minted.

| Table | Column | Type |
|---|---|---|
| `role_assessment` | `success_criteria` | jsonb `RoleAssessmentSuccessCriterion[]`, not null, default `[]` |
| `assessment` | `success_criteria` | jsonb `SuccessCriterionSnapshot`, nullable |

- **Content.** An edit after the first issue bumps `role_assessment.version`, like the brief and follow-up questions.
- **Pinned at issue** with `id`s minted per criterion (`C1`, `C2`… in authored order), so verdicts reference ids, never indices.
- **jsonb, not a table.** Criteria are read and written whole, always with their assessment, and the pinned-snapshot pattern already exists for follow-up questions and exercises. A table would only add joins.
- **Generated migration**, no hand fix.

## Starter criteria

Each task type offers a starter set in `SUCCESS_CRITERIA_STARTERS: Record<CodeTaskType, readonly StarterSuccessCriterion[]>`. They're shown as suggestions the author adds with one click, never pre-filled silently.

| Type | Starters |
|---|---|
| `bug_fix` | "The reported symptom no longer occurs" (must) · "A test reproduces the bug and now passes" (must) · "No unrelated behaviour changes" (should) |
| `refactor` | "All existing tests pass unchanged" (must) · "No public interface changes" (should) |
| `performance` | "The benchmark meets the target" (must) · "Results are unchanged" (must) |
| `extend_codebase` | "The feature works through the existing entry points" (must) · "Existing tests still pass" (must) |
| `greenfield` / `general` | none; drafted from the brief instead |

## Drafting

Writing good criteria is the hard part, so the wizard and the copilot both draft them.

- **Suggest criteria.** A button on the Criteria step calls `suggestSuccessCriteriaAction`. It runs a structured completion over the brief, the task type, the reference and company context (`search_company_context`), and returns up to six suggestions with priority. Nothing is saved until the author accepts. Service: `src/server/services/success-criteria/suggest-success-criteria.ts`.
- **Copilot.** `propose_create_role_assessment` and `propose_update_role_assessment` accept `successCriteria`. The tool description carries the "not a dimension" rule.
- **Linting.** The suggestion service also flags existing criteria that are vague ("works well"), quality statements, or not checkable from code. Flags are hints in the step, never blockers.

## Authoring UI

`AssessmentSetupStep.Criteria`, in the Brief chapter after the brief and the reference ([01](01-task-types.md)).

- A list of rows. Each row: text field and priority segmented control.
- Starter chips above the list, a **Suggest criteria** button, and lint hints under each flagged row.
- A must-have that already passes on the untouched template is warned about by evals-v2's setup detection at publish, not here.
- Empty is allowed. The Review chapter shows "No success criteria: the Outcomes card will be empty" with a link to the step.

## What the candidate sees

- `write-brief-readme.ts` appends a **What we'll check** section listing the criteria, below the brief body.
- The candidate assessment page shows the same list under the brief.
- A unit test asserts the candidate projection carries no priority.

## Done when

- A role assessment saves, versions and pins criteria; an issued attempt keeps its pinned set after the role assessment is edited.
- The README and candidate page show criteria text only.
- Suggest returns criteria that pass the schema; the copilot can propose criteria on create and update.
- Unit tests: the schema refines; id minting at issue; the candidate projection.
