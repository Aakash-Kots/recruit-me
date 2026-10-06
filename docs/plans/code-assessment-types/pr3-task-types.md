# PR 3 — Task types and the grader-only reference

Part of [README](README.md). The build plan for the third PR of the series, checked against `main` at `debb384`. The design is [01](01-task-types.md), the reference half of [04](04-grading.md)'s prompt assembly, and the starter chips from [03](03-success-criteria.md). [PR 1](pr1-success-criteria.md) shipped criteria; [PR 2](pr2-suggest-and-lint.md) helps write them. This PR says what kind of work the assessment asks for, and tells the grader what was planted.

`feat(assessments): code task types and grader reference`

PR 3 ships task types end to end, on today's General dimensions:

- a company picks a **task type** when it creates a code assessment, and fills the type's **reference**, which only the grader sees;
- the type and reference are pinned on the attempt at issue;
- the code reviewer reads them;
- Suggest, the copilot and the recruiter views know about them.

Profiles (per-type dimensions, procedure and the computed level), running the reference's commands, and widening the gate in production all come later (see Out of scope). The reference is useful before any of them: a reviewer that knows the bug was the off-by-one in the pager can say the candidate patched the symptom in the controller.

## Corrections to 01, 03 and 04

Read these before building.

1. **Tool names (01, 03).**
   - The copilot tools are `add_role_assessment` and `update_role_assessment` (`CopilotToolName`), not `propose_create_role_assessment` / `propose_update_role_assessment`.
2. **`ASSESSMENT_SETUP_FIELD_STEPS` doesn't exist (01).**
   - The real map is `ROLE_ASSESSMENT_SETTING_SETUP_STEPS` (`constants/assessments.ts:173-189`), and it only covers settings. Content errors route through `findStepError` in `assessment-setup-wizard.tsx:531-544`.
3. **The type needs its own chapter (01).**
   - 01 puts the type cards in the Type chapter, under the kind cards. A chapter renders all its steps at once, and `handleKindPick` (`assessment-setup-wizard.tsx:595-615`) advances to the next chapter as soon as a kind is picked. So a type row in the same chapter would be skipped.
   - The type gets `AssessmentSetupStep.TaskType` in a new `AssessmentSetupChapter.Task`, after Type.
   - The kind step is also hidden in production and in edit mode (`list-assessment-setup-steps.ts:18-26`). A shared chapter would make the type's visibility hang on the kind's.
4. **Requirements are publish blockers, not a schema refine (01).**
   - 01 has a `superRefine` refuse a bug fix with no reference or template repo. That refuses the save too, so an author can't save a half-written draft.
   - Drafts save with anything missing. `findRoleAssessmentContentPublishBlocker` refuses to make the assessment active, and it already runs in all three places a status can change: the wizard, `add-role-assessment.ts` and `set-role-assessment-status.ts:76`.
   - The schemas still refuse what's never valid: a reference whose `type` doesn't match the assessment's type, a reference or type on a simulation, more than three bugs.
5. **Commands stay optional (01).**
   - Nothing runs `reproCommand`, `testCommand` or `benchmarkCommand` until evals-v2's [Outcome](../evals-v2/README.md#outcome--did-they-get-it-working) eval, which drafts a repro or benchmark itself when the reference has none. Requiring them only adds friction. Each is optional, and the prompt says it wasn't run.
   - What's required to publish:
     - **bug_fix**: 1–3 bugs, each with `symptom`, `rootCause` and `location`;
     - **refactor**: `preserve` and `smell`;
     - **performance**: `metric`, `baseline` and `target`;
     - **extend_codebase** and **greenfield**: nothing; the reference is optional.
6. **`hasBrief` stops being true to its name (01).**
   - `RoleAssessmentSummary.hasBrief` (`server/services/roles/helpers.ts:268`) is "no publish blocker", and the role page shows "Brief not written yet" when it's false (`role-assessment-cards.tsx:246`). With reference and repo blockers, that label would lie.
   - The summary carries `publishBlocker: string | null` instead, and the draft card shows the blocker's text.
7. **`resolveCodeTaskType` takes the column only (01).**
   - 01's `resolveCodeTaskType({ kind, codeTaskType })` would have to return `CodeTaskType | null` for a simulation, and every caller would check for null again.
   - It's `resolveCodeTaskType(codeTaskType: CodeTaskType | null): CodeTaskType`, called only on code rows; a simulation never reaches it, because every caller is already inside a `kind` switch.
   - Issue pins the resolved value, so a new code attempt never has a null type. Attempts issued before this PR stay null and resolve to General.
8. **The gate is on outside production ([evals-v2](../evals-v2/README.md#the-task-type-gate)).**
   - evals-v2 defines `CODE_TASK_TYPES_AVAILABLE = [CodeTaskType.General]` until each type's fixtures pass. That hides the whole feature everywhere, including from the person building it.
   - It follows `SIMULATION_KIND_ENABLED` (`assessment-kinds.ts:17`): every type outside production, `[General]` in production. evals-v2 [Validation](../evals-v2/README.md#validation) adds types to the production list as their fixture reports pass.
   - `add-role-assessment.ts` enforces it too, so the copilot can't create an unavailable type.
9. **The reference block has no profile yet (04).**
   - 04 renders the reference "with the profile's `referenceGuide`". Profiles are PR 4. This PR renders the reference with one shared set of rules (Scope §5); PR 4 moves the per-type wording into the profile.
   - The dimensions stay General's four for every type, so a bug fix is still graded on structure and design. PR 4 fixes that; this PR only gives the reviewer the facts.
10. **The reviewer runner needs no rebuild (04).**
    - `start-code-review-slot.ts` builds the prompt on the server and hands the runner finished text. The runner imports `@/lib` for scope and output files, none of which change here.
11. **Starter chips are judged only (03).**
    - 03's refactor and performance starters are "checked", with the reference's command. Checked criteria are never built (evals-v2 keeps criteria text-only), so they're reworded so the reviewer can judge them by reading, or dropped (Scope §6).
    - A starter must never quote the reference: criteria are shown to the candidate.
12. **The copilot can't create a templated assessment today (01).**
    - The add execute path hard-codes `templateRepositoryFullName: null` (`decide-copilot-action.ts:459`). With this PR, a copilot-made bug fix, refactor, performance or extend-codebase assessment could never be published.
    - `add_role_assessment` gains `templateRepositoryFullName`. `add-role-assessment.ts:84-94` already validates it.

## Scope

### 1. Model and storage

**Enum** (`src/lib/enums/assessments.ts`, DB-backed):

- `CodeTaskType`: `Greenfield = "greenfield"`, `ExtendCodebase = "extend_codebase"`, `BugFix = "bug_fix"`, `Refactor = "refactor"`, `Performance = "performance"`, `General = "general"`.
- `codeTaskTypeEnum = pgEnum("code_task_type", [...])` in `schema.ts`, with identical values, beside `assessmentKindEnum` (`schema.ts:331`).

**Constants** (`src/lib/constants/code-task-types.ts`, new):

- `CODE_TASK_TYPE_POLICIES: Record<CodeTaskType, CodeTaskTypePolicy>`, data only, like `ASSESSMENT_KIND_POLICIES`:
  - `label`: the labels in 01's table;
  - `description`: one line for the card;
  - `needsTemplateRepository`: true for extend_codebase, bug_fix, refactor and performance;
  - `needsReference`: true for bug_fix, refactor and performance;
  - `requirementHint`: the card's "what it needs" line, e.g. "Needs a starter repo with the bug planted in it";
  - `promptDescription`: the one sentence the reviewer reads.
- `CodeTaskTypePolicy` goes in `src/lib/types/assessments.ts`.
- `CODE_TASK_TYPES_AVAILABLE: readonly CodeTaskType[]`: every value outside production, `[CodeTaskType.General]` in production (Correction 8).
- `CODE_TASK_MAX_BUGS = 3`, `CODE_TASK_REFERENCE_TEXT_MAX = 2_000`, `CODE_TASK_REFERENCE_LIST_MAX = 8` (design points, expected areas), `CODE_TASK_REFERENCE_COMMAND_MAX = 500`.
- `SUCCESS_CRITERIA_STARTERS` (§6).

**Helper:** `resolveCodeTaskType` in `src/lib/helpers/assessments/resolve-code-task-type.ts` (Correction 7).

**Schemas** (`src/lib/schemas.ts`, `zod/v4`):

- `codeTaskReferenceSchema`, a `z.discriminatedUnion("type", …)` with five variants, as 01 sketches. General has none.
  - **bug_fix** `bugs`: 0–3 `codeTaskBugSchema` `{ symptom, rootCause, location, reproCommand }`, every field a string, with blank meaning not written. Zero parses, so a draft saves; the publish blocker wants one.
  - **refactor**: `{ preserve, smell, testCommand: string | null }`.
  - **performance**: `{ metric, baseline, target, benchmarkCommand: string | null }`.
  - **extend_codebase**: `{ conventions, expectedAreas: string[] }`.
  - **greenfield**: `{ designPoints: string[] }`.
  - Text fields are trimmed and capped. Blank strings parse, so the blocker, not the schema, decides what's missing.
- `codeTaskReferenceSnapshotSchema`: the same union, with each pinned bug carrying `id` (`B1`…).
- Types `CodeTaskReference` and `CodeTaskReferenceSnapshot` via `z.infer`.

**Settings: `codeTaskType`** (like `kind`, fixed after creation):

- `roleAssessmentSettingsSchema` (`schemas.ts:1608`) gains `codeTaskType: z.enum(CodeTaskType).nullable()`. Its `superRefine` (`:1681`) requires null for a simulation.
- `addRoleAssessmentSchema` (`:1801`) refines: a code assessment's type is non-null.
- Thread it through:
  - `ROLE_ASSESSMENT_DEFAULT_SETTINGS` (General) and the simulation defaults (null);
  - `ROLE_ASSESSMENT_SETTING_SETUP_STEPS` (`codeTaskType` → `TaskType`);
  - `toRoleAssessmentColumns` and `toRoleAssessmentSummary` (`roles/helpers.ts:214-271`);
  - `to-role-assessment-settings.ts`, `to-role-assessment-settings-draft.ts` and `RoleAssessmentSettingsDraft`;
  - `normalizeRoleAssessmentSettings`, which nulls it for a simulation.
- `update-role-assessment.ts:62-66` already refuses a kind change. It also refuses a type change: "An assessment's task type can't be changed once it's created". A legacy null → General save isn't a change, because both resolve to General.

**Content: `codeTaskReference`** (like `successCriteria`, versioned):

- `addRoleAssessmentSchema`, `updateRoleAssessmentContentSchema` (`:2081`) and `saveRoleAssessmentSchema` (`:2104`) gain `codeTaskReference: codeTaskReferenceSchema.nullable()`.
- The services check it against the row's type, through one helper `assertCodeTaskReferenceMatches({ kind, codeTaskType, codeTaskReference })` in `src/lib/helpers/assessments/assert-code-task-reference-matches.ts`, so Suggest and the copilot tools can call it too. It throws `AssessmentKindMismatchError` when:
  - a simulation carries one;
  - a General or legacy-null assessment carries one;
  - its `type` isn't the assessment's type.
- `update-role-assessment-content.ts`:
  - the reference joins the `dequal` in `isUnchanged` (`:131-151`), so editing it after the first issue bumps `version`;
  - it joins `.set` (`:156-169`).
- `save-role-assessment.ts` runs content then settings (`:56-78`). The type comes from the stored row, never the payload, so the content check is correct whatever order they run in.

**DB** (`schema.ts` only; the user generates the migration):

| Table | Column | Type |
| --- | --- | --- |
| `role_assessment` | `code_task_type` | `code_task_type`, nullable |
| `role_assessment` | `code_task_reference` | jsonb `CodeTaskReference`, nullable |
| `assessment` | `code_task_type` | `code_task_type`, nullable |
| `assessment` | `code_task_reference` | jsonb `CodeTaskReferenceSnapshot`, nullable |

- A check on each table, beside the existing `*_kind_environment_check`: `kind = 'code' or (code_task_type is null and code_task_reference is null)`.
- No backfill: null is General (01).
- The enum is a new `CREATE TYPE`, not a new value on an existing type, so the "enum value used in the transaction that adds it" problem doesn't apply. No hand fix.

### 2. Pinning

`issue-assessment.ts`:

- `PinnedAttemptColumns` (`:83-96`) gains `codeTaskType` and `codeTaskReference`.
- The Code branch (`:115-130`) pins:
  - `codeTaskType: resolveCodeTaskType(hosted.codeTaskType)`;
  - `codeTaskReference: toPinnedCodeTaskReference(hosted.codeTaskReference)`.
- The Simulation branch pins null for both.
- `toPinnedCodeTaskReference` (`src/lib/helpers/assessments/to-pinned-code-task-reference.ts`, new, beside `to-pinned-success-criteria.ts`):
  - mints `B1`…`Bn` in order for a bug fix's bugs;
  - passes other variants through;
  - null stays null.
- Issue doesn't re-check the blocker: only an active assessment can be sent (`:229`), and activation already passed it.

### 3. Publish blocker

`findRoleAssessmentContentPublishBlocker` (`src/lib/helpers/assessments/find-role-assessment-content-publish-blocker.ts`):

- Input gains `codeTaskType`, `codeTaskReference` and `templateRepositoryFullName`.
- The Code case checks in this order, returning the first that fails:
  1. the brief: "Write the brief before making it active" (unchanged);
  2. `needsTemplateRepository` with no template repo: "Pick a starting repository. A {label} task starts from existing code.";
  3. `needsReference` with no reference, or a required field blank, or a bug fix with no bugs: "Fill in the grader reference before making it active".
- A legacy null type resolves to General and is never blocked by 2 or 3.
- Callers pass the new fields:
  - `findRoleAssessmentPublishBlocker` (`roles/helpers.ts:227`);
  - `add-role-assessment.ts:70-80`;
  - the wizard's `publishBlocker` (`assessment-setup-wizard.tsx:548-556`).

`RoleAssessmentSummary` (`types/roles.ts:56`) swaps `hasBrief` for `publishBlocker: string | null` (Correction 6):

- `LiveCardBody` (`role-assessment-cards.tsx:239-252`):
  - shows "Ready to publish" when it's null, otherwise the blocker text;
  - the button reads "Edit assessment" when it's null, otherwise "Finish setup".

**Gate:** `add-role-assessment.ts` throws `CodeTaskTypeUnavailableError` (`src/lib/errors/assessments.ts`) when the type isn't in `CODE_TASK_TYPES_AVAILABLE`. The action's error translation shows its message.

### 4. Setup wizard

**Steps and chapters:**

- `AssessmentSetupStep` gains `TaskType = "task_type"` and `Reference = "reference"`. `AssessmentSetupChapter` gains `Task = "task"`.
- The Code `setupSteps` (`assessment-kinds.ts:36-48`) becomes: Type, **TaskType**, Name, Format, Timing, Brief, **Reference**, Criteria, Environment, Evals, AiKeys, FollowUp, Review.
- `STEP_LABELS`: "Task type" and "Grader reference". `STEP_CHAPTERS`: TaskType → Task, Reference → Brief. `CHAPTER_LABELS`: Task → "Task".
- `describe-assessment-setup-step.ts` gains both cases. Its switch is exhaustive, so the typecheck finds every case.

**Hiding** (`list-assessment-setup-steps.ts`):

- `ListAssessmentSetupStepsInput` gains `codeTaskType: CodeTaskType | null`.
- TaskType is hidden in edit mode, and when `CODE_TASK_TYPES_AVAILABLE` has fewer than two entries. That's production today, where the Task chapter disappears, because `listAssessmentSetupChapters` only groups steps that exist.
- Reference is hidden when `resolveCodeTaskType(codeTaskType)` is General.
- The two `loading.tsx` skeletons pass the default (General), so a create skeleton shows no Reference step. It's a skeleton; one step of difference is fine.

**`assessment-task-type-step.tsx`** (new):

- A grid of cards for `CODE_TASK_TYPES_AVAILABLE`, styled like `KindCard` (`assessment-type-step.tsx:33-54`), each with an icon, label, description and `requirementHint`.
- The selected card has `border-primary` and `aria-pressed`.
- General is selected by default, so the chapter's Continue works without a pick.
- Picking a card sets `draft.codeTaskType`, resets the reference to that type's empty value (null for General) and advances, like `handleKindPick`.
- Icons (Phosphor): Sparkle (greenfield), PuzzlePiece (extend), Bug (bug_fix), ArrowsClockwise (refactor), Gauge (performance), Code (general).

**`assessment-reference-step.tsx`** (new):

- Header: `LockKey` icon and "For the grader only. The candidate never sees this." In edit mode, the type shows read-only beside it ("Bug fix task"), since edit mode has no TaskType step.
- One private sub-component per type:
  - **BugFixReferenceFields**: a list of bug cards (symptom, root cause, location, optional repro command), with Add bug disabled at `CODE_TASK_MAX_BUGS` and a remove button on each card;
  - **RefactorReferenceFields**: behaviour to preserve, the smell to fix, optional test command;
  - **PerformanceReferenceFields**: metric, baseline, target, optional benchmark command;
  - **ExtendCodebaseReferenceFields**: conventions, expected areas as a chip list;
  - **GreenfieldReferenceFields**: design points as a chip list.
- Optional command fields carry the hint "Not run yet: the reviewer reads the code."
- The type's empty value lives in `src/lib/helpers/assessments/create-empty-code-task-reference.ts`, shared by the type step and the kind-pick reset.

**`assessment-setup-wizard.tsx`:**

- `SetupFormValues` (`:99-105`) gains `reference: CodeTaskReference | null`, threaded through:
  - `toSetupFormValues` and `fingerprintSetupForm`;
  - the reset in `handleKindPick`;
  - the create payload (`:632-646`) and save payload (`:675-689`).
- `findStepError` routes reference errors to Reference, and `codeTaskType` errors to TaskType.
- `listAssessmentSetupSteps` gets `draft.codeTaskType`.
- `assessment-setup-section.tsx` renders the two new steps in its switch (`:294-382`), with copy in `describeSectionCopy`.

**Other steps:**

- **Environment:** `TemplateRepositoryField` gains `requiredReason: string | null`; non-null means required. When required, the Blank option is hidden and the reason shows under the field.
- **Review:** `assessment-review-step.tsx` gains a **Task type** row and a **Grader reference** row. The reference row is collapsed to one line ("2 bugs", "Preserve: …") and marked with `LockKey`.
- **Criteria:** starter chips and Suggest inputs (§6).

### 5. Grading

**Input:** `BuildCodeReviewAgentPromptInput` (`types/assessment-evals.ts:337-345`) gains `codeTaskType: CodeTaskType` (resolved) and `codeTaskReference: CodeTaskReferenceSnapshot | null`.

**Prompt** (`build-code-review-agent-prompt.ts`). For any type except General, a task block goes between `buildEvalSystemTurn(...)` and `<success_criteria>`:

```text
Task type: Fix a bug. The candidate was asked to find and fix planted bugs from a symptom report.

<reference>
[B1] Symptom: … | Root cause: … | Location: … | Repro (not run): …
</reference>

Reference rules:
- The reference is the hiring team's private answer key. The candidate never saw it.
- Use it to know where to look and what a complete answer is. The code is still the only evidence: cite the code, never the reference.
- A different fix that removes the same root cause is a full answer. Patching the symptom while leaving the root cause is not.
- Commands in the reference were not run. Judge by reading.
- Never repeat the reference's wording in a finding as if the candidate wrote it.
```

- `renderCodeTaskReference(snapshot)` renders each variant on labelled lines. Blank optional fields are left out. A reference with no non-blank fields renders no `<reference>` block, only the type line.
- Company text sits inside the system turn, trusted like the brief (04).
- **General, or a legacy null, adds nothing.** The prompt matches version 5 apart from the version line, so existing scores keep their meaning.
- `CODE_EVAL_PROMPT_VERSION` 5 → 6 (`constants/assessment-evals.ts:170`).

**Slot** (`src/server/services/code-review/start-code-review-slot.ts`):

- The select (`:110-134`) adds `assessment.codeTaskType` and `assessment.codeTaskReference`.
- It passes `resolveCodeTaskType(row.codeTaskType)` and the snapshot to the prompt.

**Recruiter display:**

- `AssessmentBusinessDetail` (`types/assessments.ts:216`) and `loadBusinessAssessment` (`load-assessment.ts:200-246`) gain `codeTaskType` (resolved; null for a simulation).
- `eval-report-about.tsx` adds a **Task type** fact to the Code report's RunFact list (`:38-50`).
- The role assessment card shows the type label beside the kind and environment.
- The reference is never shown in the eval report in this PR. The inspector's `<reference>` view moves to evals-v2's [Candidate report](../evals-v2/README.md#candidate-report).

### 6. Starters, Suggest and lint

**Starters** (`SUCCESS_CRITERIA_STARTERS: Record<CodeTaskType, readonly SuccessCriterionStarter[]>`, `{ text, priority }`):

| Type | Starters |
| --- | --- |
| `bug_fix` | "The reported symptom no longer occurs" (must) · "A test reproduces the bug and now passes" (must) · "No unrelated behaviour changes" (should) |
| `refactor` | "Existing tests are kept and not weakened" (must) · "No public interface changes" (should) |
| `performance` | "Results are unchanged for the same inputs" (must) · "The change targets the slow path, not unrelated code" (should) |
| `extend_codebase` | "The feature works through the existing entry points" (must) · "New code follows the codebase's existing patterns" (should) |
| `greenfield`, `general` | none |

- A test asserts every starter passes `lintSuccessCriterion` (PR 2) and fits `SUCCESS_CRITERION_TEXT_MAX`.
- `assessment-criteria-step.tsx` shows the chips for the resolved type above the list. A chip adds with `createSuccessCriterionDraft`, then hides once a criterion with the same text exists. All chips are disabled at the cap. `cursor-pointer` throughout.

**Suggest:**

- `suggestSuccessCriteriaSchema` (`schemas.ts:1836`) and `SuggestSuccessCriteriaInput` gain `codeTaskType: z.enum(CodeTaskType).nullable()` and `codeTaskReference: codeTaskReferenceSchema.nullable()`.
- The service checks the reference matches the type with `assertCodeTaskReferenceMatches`. It doesn't need the row: Suggest reads the unsaved draft.
- `build-success-criteria-suggestion-messages.ts`:
  - gains a `<task_type>` section (label and `promptDescription`) and a `<reference>` section (`renderCodeTaskReference`, the same renderer as grading), both skipped for General;
  - `SUGGESTION_RULES` gains "Candidates see every criterion. Never put a fact from <reference> in one: no root cause, location, smell, baseline or target figure. Describe the outcome instead."
- The criteria step sends `draft.codeTaskType` and `values.reference`.

**Lint:**

- `SuccessCriterionLintKind.RevealsReference = "reveals_reference"`. TS only; flags aren't stored.
- `SUCCESS_CRITERION_LINT_MESSAGES` gains "This gives away the grader reference. Describe the outcome, not the answer."
- The model can flag it, since the output schema reads `z.enum(SuccessCriterionLintKind)` (`schemas.ts:1863`). The local lint never produces it.
- The suggestion rules tell the model to flag a criterion that repeats a reference fact.

### 7. Copilot and MCP

**`add_role_assessment`** (`build-action-tools.ts:814-851`):

- Input (`addRoleAssessmentInputSchema`, `schemas.ts:6453`) gains:
  - `codeTaskType`: optional, defaults to General;
  - `codeTaskReference`: optional, null;
  - `templateRepositoryFullName`: optional, null.
- The describe text lists each type with its one-line description, and says a bug fix, refactor or performance task needs a reference and a starting repository.
- `toRequestedRoleAssessmentSettings` (`:245-264`) carries `codeTaskType`.
- The execute path (`decide-copilot-action.ts:448-471`) passes the reference and the repository instead of hard-coding null. The service checks the gate, the repository and the match.

**`update_role_assessment`** (`:852-962`):

- Gains `codeTaskReference` only. The type can't change, so it isn't an input.
- The reference is threaded through:
  - `RoleAssessmentContentEdit` and `resolveContentEdit` (`:166-172`, `:269-326`);
  - `changesContent` (`:889-894`) and `bumpsVersion` (`:926-928`), so a reference-only edit runs the content save and shows the version bump;
  - `assertRoleAssessmentUnchanged` (`decide-copilot-action.ts:221-267`), so a stale proposal is refused.

**Also:**

- **Cards:** `copilot-action-card.tsx` shows a **Task type** row on add and a **Grader reference** row (collapsed, `LockKey`) on add and update.
- **Retry prompt:** `describeRoleAssessmentEdit` (`build-copilot-action-retry-prompt.ts:55-84`) names a reference change.
- **Reads:** `get_role_assessment` (`build-workspace-tools.ts:431-464`) returns `codeTaskReference`, so the model can send back a full reference on update. `codeTaskType` already arrives inside `settings`. `CopilotRoleAssessmentDetail` gains the reference.
- **Old rows:** the stored-input and preview schemas (`schemas.ts:6729-6903`) default the new fields, so action rows written before this PR still parse.
- **System prompt:** rule 15 (`build-copilot-messages.ts:89`) gains one line: "Pick the task type that matches what the hiring team wants to see; for a bug fix, refactor or performance task, fill the reference and a starting repository."
- **Workspace MCP:** it reuses these tools (`build-workspace-mcp-server.ts:205-229`), so there's nothing extra.

### 8. The candidate never sees it

- No candidate payload is built from the whole row: `toCandidateKindFields` (`load-assessment.ts:85-128`) and `load-provisioning-context.ts` both map field by field, so nothing changes in them.
- `toCandidateKindFields` moves to `src/lib/helpers/assessments/to-candidate-kind-fields.ts` so it can be tested. It's a move, not a change.
- `write-brief-readme.ts` and `brief-preview.tsx` aren't touched. The preview is "exactly what a candidate would see", so it must never render the reference.

## Built differently

What the implementation changed from the plan above:

- **Blank, not null.** Reference text fields, commands included, are strings, and blank means not written. The form binds them directly, and the prompt leaves blank fields out.
- **The match check lives in `src/lib`** and throws `AssessmentKindMismatchError`, the error a kind mismatch already throws (§1).
- **The summary carries `codeTaskReference`**, so `get_role_assessment` and the edit page read it without another query. `hasBrief` became `publishBlocker` (Correction 6).
- **More helpers:**
  - `toCodeTaskType` converts the pgEnum string to the TS enum;
  - `createEmptyCodeTaskReference` gives the wizard's blank form for each type;
  - `describeCodeTaskReference` writes the one-line summary for the review step and the copilot card;
  - `renderCodeTaskReference` builds the prompt block and escapes tag delimiters in author text, so a reference can't close `<reference>` early.
- **The copilot refuses early.**
  - `add_role_assessment` with `activate` runs the publish blocker before it proposes, so a card that can't go live is never shown.
  - Both tools check the reference against the type when they propose, not only when the card is confirmed.
  - The tool inputs make `codeTaskType`, `templateRepositoryFullName` and `codeTaskReference` required-nullable. The stored-input and preview schemas default them to null, so old rows still parse.
- **Wording.** Card summaries and retry prompts say "with task type Fix a bug"; nothing is added for a General task.
- **The candidate projection** takes a named `StoredCandidateKindColumns` type, so the leak test can pass it a full row that includes the grader columns.
- **The Task type fact** shows only on the Code report's About section, and only for a pinned type. Legacy null attempts show no fact.

## Migration

Generated from `schema.ts`: one new enum, four nullable columns, two checks. The user runs `bun run db:generate`, then `bun run db:migrate`. No hand fix.

## Tests

**Update:**

- Row fixtures gain the new columns as null:
  - `tests/unit/roles/_build-role-assessment-row.ts`;
  - `_build-role-fixtures.ts`;
  - the inline rows in the copilot, roles, `issue-assessment` and `start-code-review-slot` tests.
- `list-assessment-setup-chapters.test.ts` and `describe-assessment-setup-step.test.ts`, for the new steps and chapter.
- Summary tests asserting `hasBrief`, now `publishBlocker`.

**Add:**

- **`tests/unit/code-task-types/code-task-reference-schemas.test.ts`:**
  - each variant parses;
  - four bugs are refused;
  - over-long text is refused;
  - blank fields and zero bugs parse;
  - the copilot's stored add/update inputs from before this PR still parse.
- **`resolve-code-task-type.test.ts`:** null → General; a set value is unchanged.
- **`to-pinned-code-task-reference.test.ts`:** bugs get `B1`…`Bn` in order; other variants pass through; null stays null.
- **`find-role-assessment-content-publish-blocker.test.ts`** (extend):
  - each type with and without a repository and reference;
  - the required fields blank one at a time;
  - a bug fix with zero bugs;
  - General and legacy null never blocked by either;
  - a blank brief still wins.
- **`issue-assessment.test.ts`** (extend):
  - a code attempt pins the resolved type and the minted reference;
  - a legacy null pins General;
  - a simulation pins nulls.
- **Roles services** (extend the existing add/update/content tests):
  - add refuses an unavailable type with `CodeTaskTypeUnavailableError`, and a mismatched reference;
  - update refuses a type change, but allows a legacy null → General;
  - content: a reference edit after the first issue bumps `version`, and an unchanged reference doesn't;
  - content refuses a reference on a simulation or a General assessment.
- **`list-assessment-setup-steps.test.ts`:**
  - TaskType is hidden in edit mode and when one type is available;
  - Reference is hidden for General and null.
- **`build-code-review-agent-prompt.test.ts`** (extend):
  - General and null produce a system turn equal to the version-5 body apart from the version line;
  - a bug fix contains the type line, `<reference>`, `[B1]` and the reference rules, all before `<success_criteria>`;
  - blank optional fields are left out;
  - "(not run)" is next to a command.
- **`start-code-review-slot.test.ts`:** passes the type and snapshot through.
- **Suggest:**
  - the messages carry `<task_type>`, `<reference>` and the no-leak rule for a bug fix, and neither section for General;
  - the service refuses a mismatched reference.
- **`success-criteria-starters.test.ts`:** every starter passes the local lint and the text cap; greenfield and general have none.
- **Copilot** (extend):
  - add passes the type, reference and repository to the service;
  - a reference-only update counts as content and bumps the version;
  - staleness catches a reference changed underneath;
  - the retry prompt names a reference change;
  - `get_role_assessment` returns the reference.
- **`tests/unit/code-task-types/to-candidate-kind-fields.test.ts`:**
  - on a code row with a full bug-fix reference, the projection has no `codeTaskType`, `codeTaskReference`, `rootCause`, `location`, `smell`, `baseline` or `target` key, at any depth;
  - same `PRIVATE_KEYS` pattern as `to-candidate-success-criteria.test.ts`.

## Done when

- `bun run check` passes, and the user has run `db:generate` + `db:migrate`.
- Outside production, creating a code assessment shows the Task chapter. Picking Bug fix shows the Grader reference step, makes the starting repository required, and offers the bug-fix starter chips.
- A bug-fix draft with no reference saves, but won't go active from the wizard, from the role page or through the copilot, and shows the blocker's text on its card.
- An issued bug-fix attempt pins `B1`…; editing the reference afterwards bumps the version and leaves the pinned attempt alone.
- The code review of a bug-fix attempt stores prompt version 6, and its system prompt carries the reference block. A General or pre-series attempt gets the version-5 body.
- The Code report's About section shows the task type.
- No candidate page, README, brief preview or candidate payload contains the type or any reference text (unit test on the projection).
- Suggest on a bug fix never returns a criterion that names the root cause, and a criterion that does is flagged "gives away the grader reference".
- The copilot can create a refactor assessment with its reference and repository, and the card shows all three.
- A production build hides the Task chapter and creates General assessments as today.
- The Task and Reference steps read right in light and dark mode.

## Out of scope

| PR | What | Waits on |
| --- | --- | --- |
| 4 | Profiles: per-type dimensions, procedure, calibration and `referenceGuide`; the computed overall level; "Graded as Bug fix" on the Code tile | Agreeing ownership with `aakashqqnr6` |
| — | Running the reference's commands | evals-v2 [Outcome](../evals-v2/README.md#outcome--did-they-get-it-working) |
| — | Checked criteria, required commands, checked starters | Dropped: criteria stay text-only ([evals-v2](../evals-v2/README.md)) |
| — | Role-level outcomes; the inspector's `<reference>` view | evals-v2 [Ranking](../evals-v2/README.md#ranking) and [Candidate report](../evals-v2/README.md#candidate-report) |
| — | Fixtures per type; adding types to `CODE_TASK_TYPES_AVAILABLE` in production | evals-v2 [Validation](../evals-v2/README.md#validation) |

Also out:

- Feeding the reference to the AI-collaboration or engineering-process evals.
- A starter repo library per type (README open question 3).
- A type on simulations.
- Anything in the workbench.
