# 04 — Requirements

> **Status (2026-09-26):** the brief rubric and human review have been removed: `assessment_rubric_criterion`, `assessment_human_review`, `rubric-editor.tsx` and `update-rubric.ts` no longer exist. This design extends that table, so when it is picked up, requirements need their own versioned table. The rest of the design still applies.

## Goal

A company defines what the candidate must deliver as structured **requirements** the candidate sees, separately from the **rubric** the grader uses. Each item says how it is evaluated: **judged** (by a human or an LLM reviewer) or **checked** (by an automated test or command). This is what the auto-reviewers in 05 score against.

## What exists

- `assessment_brief.body`: free markdown prose, shown to the candidate and written into the README for blank repositories (`write-brief-readme.ts`).
- `assessment_rubric_criterion`: `title`, `description`, `weight` and `position`, versioned by `briefVersion`. Edited in `rubric-editor.tsx` via `update-rubric.ts`. Today only humans read it (`assessment_human_review`, one row per reviewer per criterion).
- Whether the candidate sees the rubric isn't modelled. It is implicit in which pages render it.

## Moving pieces

### 1. One list, two properties

Rather than a new "requirements" table beside the rubric, extend `assessment_rubric_criterion`. Every item is scored, and every scored item is either shown to the candidate or not:

| Column | Values | Meaning |
|---|---|---|
| `visibility` | `candidate` / `grader` | `candidate` items are **requirements**: rendered in the brief, the README and the candidate page. `grader` items are hidden rubric |
| `kind` | `judged` / `checked` | `judged` is scored by humans and LLM reviewers from the code. `checked` is pass/fail from a test-runner reviewer (05) |
| `check_config` | jsonb, `checked` only | Which test-runner reviewer and which test selector (for example a test file or name pattern) decides this item |

New pgEnums `rubric_criterion_visibility` and `rubric_criterion_kind`, each with a TS enum. The defaults (`grader`, `judged`) leave existing rows unchanged.

Why one list: reviewers, human review and the comparison table all join on criterion id, and the versioning helper already copies criteria forward. A second table would duplicate all of that.

### 2. Candidate rendering

- The candidate-visible items render as a checklist under the brief body on the candidate assessment page, in the generated README, and (for timed assessments) on the start screen, so the candidate knows exactly what is expected before the clock starts.
- `checked` items say they are verified automatically ("Checked by automated tests"). After submitting, the candidate sees only that the submission succeeded: no pass/fail, no scores (decided 2026-09-26).
- Hidden (`grader`) items never leave the server for candidate routes. This is a loader-level filter, not a UI hide.

### 3. Authoring

- `rubric-editor.tsx` becomes a **Requirements & rubric** editor: each row gets a visibility toggle (eye icon) and a kind selector. `checked` rows pick the test-runner reviewer and selector from the reviewers configured in 05.
- Weight is unchanged. **Partial credit is allowed (decided 2026-09-26):** a `checked` item scores `weight × passed / total` over the tests its selector matches. 7 of 10 passing earns 70% of the weight. A test runner that crashes or times out scores the item zero and marks the run `failed`, so a broken harness never counts as a candidate failure without a human seeing it.
- Validation: a `checked` item must reference an existing test-runner reviewer, and a brief with `checked` items must have one.

### 4. Starter requirement sets

Ship a few presets a company can insert and edit: "Tests pass", "README explains how to run", "No secrets committed", "Handles errors on the API boundary". These double as the baseline reviewer's default criteria when a company hasn't written a rubric (05).

## Touch points

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | two enums, three columns on `assessment_rubric_criterion` |
| `src/lib/enums/assessments.ts` | `RubricCriterionVisibility`, `RubricCriterionKind` |
| `src/lib/schemas.ts` | `rubricCriterionEditSchema` gains the fields; `check_config` schema |
| `src/server/services/assessment-briefs/update-rubric.ts`, `helpers.ts` | persist and copy forward the new columns |
| `workers/activities/assessments/write-brief-readme.ts` | render candidate-visible requirements |
| candidate assessment loader + page | checklist; filter out grader items |
| `briefs/[briefId]/components/rubric-editor.tsx` | visibility, kind, check config |

## Open questions

None blocking.

- **Brief prose and requirements (decided 2026-09-26):** keep both. The free-text `body` sets context and the requirements checklist renders beneath it as the contract. The user expects to redesign the whole brief-authoring flow (it is non-intuitive today), so treat the editor UI described here as provisional and keep the data model independent of it.
