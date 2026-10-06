# PR 1 — Success criteria and outcomes

Part of [README](README.md). The build plan for the first PR of the series, checked against `main` at `1283d5d`. The design is [03](03-success-criteria.md), the criteria half of [04](04-grading.md), and the minimum of [05](05-outcomes-report.md). This doc names the files and calls out where those docs no longer match the code.

`feat(assessments): success criteria and outcomes`

PR 1 ships success criteria end to end, **judged only**, on today's General grading:

- a company authors criteria;
- the candidate sees them;
- the code reviewer judges each one;
- an Outcomes card reports them.

Task types, profiles and the computed level come later (see Out of scope). None of them are needed to answer "did the submission do what we asked?".

## Corrections to 03, 04 and 05

Read these before building.

1. **A PR 1 criterion has no `check`, `command` or `visibility` (03).**
   - Every criterion is judged. Under 03's fairness rule a judged criterion is always shown to the candidate, so `visibility` has only one value and isn't stored.
   - The three fields are never added: [evals-v2](../evals-v2/README.md) drops checked and hidden criteria, and its Outcome eval QAs every criterion by running the submission.
2. **Templated repos never get the brief README (03).**
   - `write-brief-readme.ts:68` writes `` `# ${briefTitle}\n\n${briefBody}\n` ``, and `provision-repository.ts:81-89` skips it when `repository.wasTemplated`.
   - So for a templated repo the candidate page is the only place criteria show. That's fine: the page is where the candidate reads the brief anyway.
3. **The candidate brief reads the live body, but criteria come from the pin (03).**
   - `loadCandidateAssessment` (`load-assessment.ts:250-353`) reads `roleAssessment.body` live (`:262-271, :313`).
   - Criteria must come from the attempt's pinned `assessment.success_criteria`. Otherwise a company editing criteria after sending changes what an in-flight candidate is graded on.
4. **A missed criterion cites nothing (04).**
   - 04 says a `missed` verdict cites "where the code should be". The verifier rejects citations on unchanged lines (`UnchangedLines`), so such a citation can never verify.
   - `missed` and `not_applicable` cite nothing, and the rationale says what's absent or why it doesn't apply.
5. **The citation array can't be `min(1)` for criteria (04).**
   - The shared `citations` array in `buildEvalJudgeOutputSchema` (`schemas.ts:2425-2494`) is `min(1)`. Criteria get their own array with no minimum.
   - "met needs a citation" is a verifier result, not a schema refine, so one bad criterion never fails the parse. Same reasoning as the comment at `schemas.ts:2392`.
6. **The runner needs the pinned ids (04).**
   - The runner's `checkAnswer` can only demand "every criterion answered" if it knows which ids exist. The job gains `criterionIds`.
7. **The old reviewer template half-grades criteria (04).**
   - `clampCodeReviewAnswer` spreads the whole answer and the runner reports the clamped raw answer, so a runner built before this PR still passes `criteria` through.
   - But it never loads the files criteria cite, and never retries on criteria problems. Until the E2B template is rebuilt, `missed` and `not_applicable` store as answered and `met` / `partly_met` store `unverified` (unless a dimension happened to cite the same file). The rebuild is part of Done when.
8. **The eval-inspector chip can't render criteria citations (05).**
   - `eval-evidence-chip.tsx` is coupled to the `?eval=` / `?evidence=` search params, and its URL state strips `?section=`, so a click would close the Outcomes sheet. The sheet renders citations inline instead, from a component extracted out of `eval-evidence-content.tsx`.
9. **`detailSections` on the kind policy is never read (05).**
   - `ASSESSMENT_KIND_POLICIES[...].detailSections` (`assessment-kinds.ts:48-53`) is dead config. The real list is `list-assessment-detail-sections.ts:12-27`. Update both; only the second changes behaviour.
   - The answer board only renders for Code (`assessment-detail-panel.tsx:178`), so the list puts Outcomes first unconditionally; it needs no `isCode` input.
10. **One bad criterion must not fail the run (04).**
    - `to-code-review-verdict.ts:84-104` stores `CitationFailed` on any parse issue in the answer. Parsing `criteria` inside the same schema would let an agent-sent `unverified` fail the whole Code eval.
    - The server parses the base answer as today, then reads `criteria` item by item with `safeParse`, dropping bad items. Pinned ids left without a valid answer store `unverified`.
11. **The no-criteria prompt must not change (04).**
    - `AGENT_OUTPUT_JSON_SCHEMA` is `z.toJSONSchema(codeEvalAgentOutputSchema)`. Extending that schema in place would put `criteria` into every prompt.
    - `codeEvalAgentOutputSchema` stays as it is; `codeEvalAgentOutputWithCriteriaSchema` extends it, and the prompt picks one per attempt.
    - The citation contract (`build-code-review-agent-prompt.ts:31-35`) says every item cites and an absence is cited at the code that lacks it. The criteria rules override this explicitly for `missed` and `not_applicable`.
12. **Copilot criteria are content, and two paths would drop them (03).**
    - `decide-copilot-action.ts` runs the content save only when `changesContent` is true (`:497-501`). Without criteria in that check, a criteria-only edit is approved and silently skipped.
    - `get_role_assessment` doesn't return criteria, so the model couldn't send back "the full new list". It gains them.

## Scope

### 1. Model and storage

**Enums** (`src/lib/enums/success-criteria.ts`, new, TS only, nothing DB-backed):

- `SuccessCriterionPriority`: `Must = "must"`, `Should = "should"`, `Nice = "nice"`.
- `CriterionVerdict`: `Met = "met"`, `PartlyMet = "partly_met"`, `Missed = "missed"`, `NotApplicable = "not_applicable"`, `Unverified = "unverified"`.
  - `Unverified` is ours, never the agent's: it means the reviewer claimed met or partly met and no citation verified, or it skipped the criterion.
  - No existing enum fits. The nearest are `ClaimVerdict` (`enums/claims.ts:36-47`) and `SimulationCallOutcome` (`enums/simulations.ts:131-137`); neither has these values.

**Constants** (`src/lib/constants/success-criteria.ts`, new):

- `SUCCESS_CRITERIA_MAX = 8`.
- `SUCCESS_CRITERION_TEXT_MAX_CHARS = 240`.
- `SUCCESS_CRITERION_PRIORITY_LABELS` ("Must", "Should", "Nice to have").
- `CRITERION_VERDICT_LABELS` and `CRITERION_VERDICT_TONES` (`StatusTone`, `enums/status.ts:8-14`): met green, partly met amber, missed red, not applicable and unverified gray.

**Schemas** (`src/lib/schemas.ts`):

- `roleAssessmentSuccessCriterionSchema = { text: trimmed 1..240, priority: z.enum(SuccessCriterionPriority) }`.
- `roleAssessmentSuccessCriteriaSchema = z.array(...).max(SUCCESS_CRITERIA_MAX)`.
- `successCriterionSnapshotSchema`: the pinned list, `{ id, text, priority }[]`. Ids are `C1…Cn` in authored order.
- `storedCriterionVerdictSchema = { id, verdict: z.enum(CriterionVerdict), rationale, citations: EvalCitation[] }`. No `source` field: every criterion is judged.
- Types derived with `z.infer`: `RoleAssessmentSuccessCriterion`, `SuccessCriterionSnapshot`, `StoredCriterionVerdict`.

Simulation must-dos stay as they are (`simulationMustDoSchema`, `schemas.ts:1462-1466`). They're `{ id, text }` with no priority or verdict, and folding them in is not this PR.

**Columns** (`src/server/db/schema.ts`):

- `role_assessment.success_criteria`: `jsonb.$type<RoleAssessmentSuccessCriterion[]>()`, not null, default `[]`. Beside `followUpQuestions` (`:1277-1280`).
- `assessment.success_criteria`: `jsonb.$type<SuccessCriterionSnapshot>()`, nullable. Beside the pinned `followUpQuestions` (`:1588-1590`). `null` means none were set, or a simulation.
- `assessment_eval_run.criteria`: `jsonb.$type<StoredCriterionVerdict[]>()`, nullable. Beside `dimensions` / `strengths` / `concerns` (`:2217-2219`). `null` for every eval other than Code, and for Code runs on attempts without criteria.

**Summary type**: `RoleAssessmentSummary` (`src/lib/types/roles.ts:52-70`) gains `successCriteria`. `toRoleAssessmentSummary` (`roles/helpers.ts:235-262`) maps it.

### 2. Authoring: content save and the wizard

Criteria are **content, not settings**. They travel like `exercises` in the content save, and editing them after the first send bumps the version, the same as editing the brief.

**Schemas** (`src/lib/schemas.ts`):

- `updateRoleAssessmentContentSchema` (`~:1975-1990`) gains `successCriteria: roleAssessmentSuccessCriteriaSchema.optional()`. `saveRoleAssessmentSchema` extends it, so it inherits the field.
- `addRoleAssessmentSchema` (`:1747-1766`) gains `successCriteria: roleAssessmentSuccessCriteriaSchema.default([])`.
- `addRoleAssessmentSchema` and `saveRoleAssessmentSchema` (after its `.extend`) reject a non-empty `successCriteria` on a simulation. Criteria are code only in PR 1. The content schema has no `kind`, so the content service checks it inline instead.

**Services** (`src/server/services/roles/`):

- `update-role-assessment-content.ts`:
  - accepts `successCriteria?` like `exercises?`;
  - includes it in the `isUnchanged` comparison with `dequal`, so a change bumps the version when `firstIssuedAt !== null` (`nextVersion`, `~:131`), and an identical save doesn't;
  - rejects criteria on a simulation inline, mirroring the `exercises` check (`:107-112`).
- `save-role-assessment.ts`: passes it through.
- `add-role-assessment.ts`, `AppendRoleAssessmentInput` and `appendRoleAssessment` (`roles/helpers.ts:62-76, :359`): store it.
- `addWorkspaceRoleAssessment` and `saveWorkspaceRoleAssessment` in `src/app/org/[orgSlug]/actions.ts` name every field, so each passes `successCriteria` through.

**Pin at issue** (`src/server/services/assessments/issue-assessment.ts`):

- `PinnedAttemptColumns` (`:82-94`) gains `"successCriteria"`.
- The Code branch (`:113-127`) pins `toPinnedSuccessCriteria(hosted.successCriteria)`.
- The Simulation branch (`:128-157`) pins `null`.
- New helper `src/lib/helpers/assessments/to-pinned-success-criteria.ts`: returns `null` for an empty list, else mints `C1…Cn` in order.
  - Pattern: `to-pinned-follow-up.ts`. Follow-up questions get UUIDs; criteria get `C` + index because the ids appear in the prompt and the agent's answer, and short ids are cheaper and less error-prone there.

**Wizard step**:

- `AssessmentSetupStep.Criteria = "criteria"` (`src/lib/enums/assessments.ts:130-142`).
- Code policy `setupSteps` (`src/lib/constants/assessment-kinds.ts:36-47`): add it right after `Brief`. Simulations don't get it.
- `ASSESSMENT_SETUP_STEP_LABELS` (`constants/assessments.ts:236-248`): "Criteria".
- `ASSESSMENT_SETUP_STEP_CHAPTERS` (`:251-265`): Criteria maps to the Brief chapter.
- `ROLE_ASSESSMENT_SETTING_SETUP_STEPS` (`:174-189`) is keyed by settings keys, so criteria aren't in it. Criteria errors are routed in the wizard's `findStepError` (`assessment-setup-wizard.tsx` `~:513-525`), the same way the Scenario special case is.

**Wizard state** (`src/app/org/[orgSlug]/components/assessment-setup-wizard.tsx`):

- `SuccessCriterionDraft = { key, text, priority }` in `src/lib/types/assessments.ts`, beside `FollowUpQuestionDraft` (`:1096-1100`).
- `SetupFormValues` (`:95-100`) gains `criteria: readonly SuccessCriterionDraft[]`.
- Update:
  - `toSetupFormValues` (`:186-200`), from the summary;
  - `fingerprintSetupForm` (`:203-216`), so a criteria edit marks the form dirty;
  - `resetForm`;
  - `handleKindPick`, which resets criteria to `[]`;
  - `create` (`:603-640`, `addWorkspaceRoleAssessment`) and `save` (`:644-680`, `saveWorkspaceRoleAssessment`), which send the drafts without their `key`.

**Section** (`src/app/org/[orgSlug]/components/assessment-setup-section.tsx`):

- The step switch (`~:278-345`) gains a Criteria case rendering `<AssessmentCriteriaStep>`.
- Props gain `criteria` and `onCriteriaChange`.
- `describeSectionCopy` (`~:150-178`) gets Criteria copy: "What must be true of a good submission. The reviewer judges each one, and the candidate sees them."

**New component** `src/app/org/[orgSlug]/components/assessment-criteria-step.tsx`. Pattern: `follow-up-question-list.tsx` (Reorder, move menu, remove, add) with keys from a `create-success-criterion-draft.ts` like `create-follow-up-question-draft.ts`.

- One row per criterion: a text field, a priority `SegmentedControl` (`src/shared-components/segmented-control.tsx`; Must / Should / Nice to have), move up/down and remove.
- "Add criterion" is disabled at `SUCCESS_CRITERIA_MAX`.
- The hint says a criterion is an outcome, not a quality statement: "Adds rate limiting to the login route", not "Code is clean".
- Empty is allowed. The step never blocks Continue: blank rows are dropped from the payload, and only over-length text routes an error to the step.

**Step summary and review**:

- `describe-assessment-setup-step.ts` (`:33-100`) adds a Criteria case: "3 criteria · 2 must", or "None" when empty. Its input gains `criteria`.
- `assessment-review-step.tsx` (`:86, :115, :154`) lists the criteria with their priority. With none, it shows the nudge "No success criteria: the Outcomes card will be empty" and a link back to the Brief chapter (`onEdit` takes a chapter).
- The recruiter's brief preview (`roles/[roleId]/assessments/[roleAssessmentId]/components/brief-preview.tsx`) shows "What we'll check" as the candidate will.

### 3. Copilot

The copilot can already write briefs and role assessments, so it has to be able to write criteria, or it silently drops them on update.

**Schemas** (`src/lib/schemas.ts`):

- The add-role-assessment tool input (near `followUpQuestions`, `~:6055`) gains `successCriteria: roleAssessmentSuccessCriteriaSchema.nullable()`.
- The update tool input (`~:6170`) gains `successCriteria` nullable. Describe text: "The full new list. Null keeps the current criteria. A change makes a new version once the assessment has been sent."
- Both describe texts carry the "an outcome, not a quality statement" rule, and say criteria are for code assessments only.
- The stored action inputs and previews (Add and Update in both unions, `~:6289-6313`, `~:6412-6450`) gain the field with `.default([])` / `.optional()`, so pending rows written before this PR still parse.

**Tools** (`src/server/services/copilot/build-action-tools.ts`). Criteria are content, not settings:

- Add: into the `content` object (`~:818-824`) that feeds the action input and the preview, defaulting `null` to `[]`.
- Update: `RoleAssessmentContentEdit` (`:163-168`) and `resolveContentEdit` (`:265-307`) carry it, keeping the current list when `null`; it counts in `changesContent`, the inline `changes` list ("Success criteria changed") and `bumpsVersion`.
- Mention it in both tool descriptions and the add summary ("3 success criteria").
- `get_role_assessment` (`build-workspace-tools.ts:412-440`, `CopilotRoleAssessmentDetail`) returns the criteria.

**Elsewhere**:

- `decide-copilot-action.ts`: passes `successCriteria` through on add; on update, criteria count toward `changesContent` (correction 12) and `assertRoleAssessmentUnchanged` checks them for staleness.
- `copilot-action-card.tsx`: a criteria row on the Add card and in `RoleAssessmentEditFields`.
- `describeRoleAssessmentEdit` (`build-copilot-action-retry-prompt.ts:55-72`) names the criteria change. `describe-role-assessment-changes.ts` is settings-only and doesn't change.

### 4. Candidate view

**Projection**:

- New helper `src/lib/helpers/assessments/to-candidate-success-criteria.ts`: maps the pinned snapshot to `{ id, text }[]`, built field by field so `priority` can never leak. Pattern: `to-candidate-simulation-exercise.ts:12-36`.
  - Priority is hidden on purpose: a candidate who knows which criteria are "nice" skips them.
- `CodeCandidateAssessmentFields` (`types/assessments.ts:419-424`) gains `successCriteria: CandidateSuccessCriterion[]`. Criteria are code-only, so they sit with the other code fields.
- `toCandidateKindFields` (`load-assessment.ts:84-120`) fills it from the attempt row it already has (correction 3). No new query.

**Render** a "What we'll check" list under the brief:

- On the invitation brief step: `candidate-assessment-screen.tsx:119-122` → `InvitationBriefStep` in `assessment-acceptance.tsx:452-470`.
- In the work screen's `BriefPane` (`assessment-work-screen.tsx:71-80`, used at `:196`). It returns early on an empty brief; criteria still render then.
- Nothing renders when the list is empty.

**README** (blank repos only, correction 2):

- `AssessmentProvisioningContext` (`types/assessments.ts:543-569`) gains `successCriteria`.
- `load-provisioning-context.ts:41-112` reads it from the **assessment** row, not `roleAssessment` (`:55-63`), and maps it beside the brief (`:103-104`).
- `write-brief-readme.ts:68` appends a `## What we'll check` section with one bullet per criterion, text only.

### 5. Grading

The Code eval judges each criterion in the same OpenCode session that grades the dimensions. Criteria never change a dimension level or the overall level.

**Prompt** (`src/lib/helpers/assessment-evals/build-code-review-agent-prompt.ts`):

- `BuildCodeReviewAgentPromptInput` (`types/assessment-evals.ts:309-315`) gains `successCriteria: SuccessCriterionSnapshot | null`.
- The system turn today (`:100-116`) is `buildEvalSystemTurn(...)` → `CODE_REVIEW_CALIBRATION` (`:46-53`) → `CODE_REVIEW_ANSWER_FORMAT` (`:63-71`). `buildEvalSystemTurn` (`build-eval-system-turn.ts:57-78`) itself orders instructions → Dimensions → Rules → Citations → `<brief>` → the untrusted line.
- **Only when criteria exist**, insert between `buildEvalSystemTurn` and the calibration:
  - a `<success_criteria>` block, one line per criterion: `[C1] (must) Adds rate limiting to the login route`;
  - the criteria rules (below);
  - and use a second answer JSON schema that adds `criteria` alongside the current `AGENT_OUTPUT_JSON_SCHEMA` (`:55-58`).
- With no criteria the system turn differs from today only in the version number.
- Bump `CODE_EVAL_PROMPT_VERSION` 4 → 5 (`constants/assessment-evals.ts:170`). Existing Code runs will show `isPromptStale`, which is correct: they were graded without criteria.
- The user turn (`render-code-review-assessment-context.ts`) doesn't change.

**Criteria rules**, in the prompt:

- Judge every criterion exactly once, by id: `met`, `partly_met`, `missed` or `not_applicable`.
- `met` and `partly_met` cite the code under the existing citation contract (changed lines, HEAD line numbers).
- `missed` and `not_applicable` cite nothing. The rationale says what's absent, or why the criterion doesn't apply.
- A README, comment or commit message claiming the work is done is not evidence.
- Criteria never change a dimension level or the overall level. Scope left unbuilt is a missed criterion, never a lower level. This keeps the existing calibration rule ("never mark down scope left unbuilt") true.

**Answer schema** (`src/lib/schemas.ts`):

- `codeCriterionAnswerSchema = { id, verdict: z.enum([Met, PartlyMet, Missed, NotApplicable]), rationale: max CODE_REVIEW_OUTPUT_LIMITS.rationaleMaxChars, citations: z.array(codeLineCitationSchema).max(4) }`. No `min` on citations (correction 5), and no `Unverified` in the agent's enum.
- `codeEvalAgentOutputSchema` (`:2497-2501`) stays unchanged (correction 11). New `codeEvalAgentOutputWithCriteriaSchema = codeEvalAgentOutputSchema.safeExtend({ criteria: z.array(codeCriterionAnswerSchema).max(SUCCESS_CRITERIA_MAX) })` is used only for the prompt's JSON schema. `.safeExtend` keeps the base schema's `superRefine` typed through the extension (plain `.extend` would also work here, since it only throws when overwriting a key of a refined object).
- The server and runner read criteria with `codeCriterionAnswerSchema` item by item (correction 10).
- `codeReviewJobSchema` (`~:2507-2517`) gains `criterionIds: z.array(z.string()).max(SUCCESS_CRITERIA_MAX).default([])` (correction 6).

**Runner** (`reviewer-runner/`, which bundles `@/lib`):

- `checkAnswer` (`opencode/run-review-session.ts:287-346`) takes `criterionIds` from `runReviewSession`'s job, and accepts only when there are no uncited dimensions **and** no criteria problems:
  - an id in `criterionIds` with no answer;
  - an unknown or duplicate id;
  - a `met` / `partly_met` with no citation that verifies.
- The retry loop (`:390-407`, `ASSESSMENT_EVAL_CITATION_ATTEMPTS = 2`) is unchanged. On the last attempt it returns whatever it has, and the server decides what stores.
- `CodeReviewRetryFeedback` (`types/assessment-evals.ts:285-289`) gains `uncitedCriteria` and `missingCriteria`. `build-code-review-retry-prompt.ts:28-58` renders them: "Cite the code for C2 or mark it missed", "Answer C4".

**Shared helpers** (`src/lib/helpers/`, used by both runner and server):

- `code-review/clamp-code-review-answer.ts:110-132`: add `criteria`, sliced to the max, each rationale clamped with `clampProse` and its quotes with `clampCitations`.
- `code-review/list-cited-code-paths.ts:8-15`: include criteria citations. Otherwise their files are never loaded and every criteria citation fails with `UnknownPath`.
- `assessment-evals/verify-code-line-citations.ts` (`checkCitation` `:59-93`, main `:102-164`): walk criteria too, drop citations that fail, and return `uncitedCriteria` (ids answered met / partly met whose citations all failed). `CodeLineCitationVerification` (`types/assessment-evals.ts:275-280`) gains it.

**Server**:

- `start-code-review-slot.ts`:
  - selects `assessment.successCriteria` (`:110-133`);
  - passes it to the prompt (`:201-218`);
  - sets `criterionIds` on the job (`:219-230`).
- `to-code-review-verdict.ts:49-136`:
  - Uncited **dimensions** still fail the run with `CitationFailed` (`:111-121`). Criteria never fail it.
  - On Completed (`:123-135`), map every pinned id to a stored verdict:
    - answered with a verified citation (or `missed` / `not_applicable`) → its verdict, with the verified citations;
    - `met` / `partly_met` with no verified citation → `unverified`;
    - pinned but not answered → `unverified`;
    - unknown ids → dropped; duplicates → first wins.
  - Its input (`ToCodeReviewVerdictInput`) gains the pinned snapshot. `collect-code-review-batch.ts:52` already reads per-run provenance with `readEvalRunProvenance` (`read-eval-run-provenance.ts`); that read joins `assessment` for its `success_criteria` and `EvalRunProvenance` widens, so the verdict doesn't depend on the runner reporting them back.
  - Output order follows the pinned order, not the agent's.
- `CompletedEvalJudgement` (`types/assessment-evals.ts:199-209`) gains optional `criteria?: StoredCriterionVerdict[] | null`; `run-evidence-key-judge.ts` builds the same type and leaves it out.
- `store-eval-run-result.ts:42-50` always writes `criteria: judgement.criteria ?? null`, so a reclaimed run never keeps stale verdicts. `rerun-eval-run.ts:67` clears it beside `dimensions: null`.
- `load-assessment-evals.ts:120-138` selects the whole row, so `criteria` flows through. `StoredEvalRunRecord` (`:1186-1205`) and `CompletedEvalRunView` (`:1039-1049`, built by `to-assessment-eval-run-view.ts`) gain it; criteria citations reuse `toCitationView`.

### 6. Outcomes UI

A new answer-board card, first on the board for code assessments, with a sheet. Paths below are under `src/app/org/[orgSlug]/assessments/[assessmentId]/components/` unless given in full.

**Section plumbing**:

- `AssessmentDetailSection.Outcomes = "outcomes"` (`src/lib/enums/assessments.ts:295-302`).
- `ASSESSMENT_DETAIL_SECTION_LABELS` (`constants/assessments.ts:896-905`): "Outcomes".
- `SECTION_ICONS` (`assessment-answer-card.tsx:54-60`): `Target` from Phosphor.
- Code policy `detailSections` (`assessment-kinds.ts:48-53`): add it first (correction 9).
- `list-assessment-detail-sections.ts:12-27` lists Outcomes first (correction 9). The card shows for every code attempt, criteria or not, so a company that set none sees the empty state and learns the feature exists.

**Data**:

- `AssessmentBusinessDetail` (`types/assessments.ts:204`) gains `successCriteria: SuccessCriterionSnapshot | null`, filled in `loadBusinessAssessment` (`load-assessment.ts:135-244`).
- The Code run's `criteria` comes from `loadAssessmentEvals`, which `assessment-detail-panel.tsx:71-77` already loads. No new query, but the panel never passes `board` to `AssessmentDetailBody`, so the body gains a `codeRun: AssessmentEvalRunView | null` prop.

**Reading helper** `src/lib/helpers/assessments/describe-outcomes.ts` (pure; pattern `describe-follow-up.ts:27`). Returns the card's variant, answer line and pills:

- **No criteria**: "No success criteria were set for this assessment."
- **Pending** (Code run Pending or Running, or not collected yet while the attempt is live): "Ready when the code review finishes".
- **Not run** (no Code run on a settled attempt, e.g. expired or cancelled): "No code review was run".
- **Review failed** (CitationFailed or Failed): the run view's `error`, which already falls back to `ASSESSMENT_EVAL_RUN_STATUS_NOTES`.
- **Not assessable** (Skipped or NotAssessable): the run view's `reason`.
- **Graded**:
  - answer: "4 of 5 must-haves met", or "All must-haves met", or "3 of 4 criteria met" when there are no musts;
  - pills per priority: "must 4/5 · 1 partly", "should 2/3", "nice 0/1";
  - `not_applicable` is left out of every denominator;
  - a trailing "1 couldn't be verified" when any are `unverified`.
- Pills use `AssessmentSectionPill` (`types/assessments.ts:389-392`) with `StatusLabel` / `StatusTone`.

**Card and board**:

- `assessment-detail-body.tsx`: a `buildOutcomesEntry`, first in the entries (`:258-326`), shaped like `buildFollowUpEntry` (`:141-182`) and rendered in the `AssessmentAnswerCard` shell (`assessment-answer-card.tsx:94-148`). Pending entries drop to the slim row below the grid, so Outcomes leads the board only once it has content.
- The sheet mounts through `AssessmentSectionSheet` (`assessment-section-sheet.tsx:36-62`) like every other section.

**Sheet** `assessment-outcomes-sheet.tsx` (new):

- Grouped by priority (Must, Should, Nice to have), authored order inside each group, built from `AssessmentDetailBlock` (`assessment-detail-block.tsx:17-27`).
- Each row: the criterion text, a verdict pill, the rationale, and its citations.
- Citations render inline with a new `code-line-evidence.tsx` exporting `CodeEvidence` and `GitHubLink`, moved out of `eval-evidence-content.tsx:62-98` (module-private today; an async server component using `highlightCode`). `eval-evidence-content.tsx` imports them back, so the inspector is unchanged (correction 8).
- `unverified` rows say why: "The reviewer said this was met but no citation checked out against the code."

**Skeleton**: sheet content is server rendered and has no skeleton of its own. The board skeleton (`assessment-detail-body-skeleton.tsx:8-27`, used by `(detail)/loading.tsx:76-85`) gains one more card so the board doesn't jump when Outcomes lands; its `last:lg:col-span-2` goes, since an even last card doesn't stretch on the real board.

## Migration

Generated, no hand fix:

- `role_assessment.success_criteria jsonb NOT NULL DEFAULT '[]'`;
- `assessment.success_criteria jsonb` (nullable);
- `assessment_eval_run.criteria jsonb` (nullable).

The agent edits `schema.ts` only. You run `db:generate` then `db:migrate`.

Existing role assessments get `[]`, existing attempts and runs get `null`, and nothing changes for them: no criteria, no prompt block, the Outcomes empty state.

## Template rebuild

The reviewer runner bundles `@/lib` (the schema, clamp, verifier and retry prompt all change), so rebuild the E2B template after merging:

```bash
cd reviewer-runner && bun run build:template
```

Until it's rebuilt, runs still complete, but every criterion stores `unverified` (correction 7).

## Tests

**Update:**

- `tests/unit/assessments/issue-assessment.test.ts`: a code attempt pins `C1…Cn` with text and priority; an empty list pins `null`; a simulation pins `null`.
- `tests/unit/assessment-evals/build-code-review-agent-prompt.test.ts`:
  - with criteria: the `<success_criteria>` block with ids and priorities, the criteria rules, and `criteria` in the answer schema;
  - without: no block, no criteria rules, no `criteria` in the schema, and the version is 5.
- `tests/unit/assessment-evals/eval-judge-output-schema.test.ts`: `criteria` defaults to `[]`; a `missed` with no citations parses; `unverified` from the agent is rejected; more than the max is rejected; the dimension `min(1)` still holds.
- `verify-code-line-citations.test.ts`: criteria citations are verified and dropped like dimension ones; `uncitedCriteria` lists met / partly met ids left with none; `missed` with no citations isn't listed.
- `build-code-review-retry-prompt.test.ts`: uncited and missing criteria render.
- `clamp-code-review-answer.test.ts`: criteria rationales and quotes clamp, the list slices to the max, and an answer without `criteria` comes back without it.
- `to-code-review-verdict.test.ts`:
  - each mapping case (verified, met-uncited → `unverified`, missing → `unverified`, unknown dropped, duplicate first-wins);
  - output in pinned order;
  - a run with uncited criteria but cited dimensions still completes;
  - no pinned criteria stores `null`.
- `tests/unit/code-review/store-code-review-verdict.test.ts`: `criteria` is written.
- `start-code-review-slot.test.ts`: the mock row (`:96-118`) gains `successCriteria`; the job carries `criterionIds`.
- `to-assessment-eval-run-view` test: `criteria` passes through.
- `tests/unit/copilot/build-action-tools.test.ts`: add with criteria; update with a new list; update with `null` keeps the list; criteria on a simulation are refused.
- `describe-role-assessment-changes.test.ts`: the criteria line.
- `describe-assessment-setup-step.test.ts`: the Criteria summary, including "None".
- `tests/unit/assessments/list-assessment-detail-sections.test.ts`: Outcomes first.
- `list-assessment-setup-chapters.test.ts`: the code Brief chapter is `[Brief, Criteria]`.
- `decide-copilot-action.test.ts`: a criteria-only update runs the content save.
- `collect-code-review-batch.test.ts`: the provenance mock carries the pinned criteria.
- Fixtures typed as `RoleAssessment` rows or `RoleAssessmentSummary` (`_build-role-assessment-row.ts`, `_build-role-fixtures.ts`, the copilot and roles tests) gain `successCriteria: []`.

**Add:**

- `to-pinned-success-criteria.test.ts`: `null` for empty; ids `C1…Cn` in order.
- `list-cited-code-paths.test.ts`: criteria citation paths are included.
- Role-assessment content save, extending `update-role-assessment-content-simulation.test.ts` and its siblings: a criteria change bumps the version after the first send; the same list doesn't; criteria on a simulation throw.
- `to-candidate-success-criteria.test.ts`: the serialized projection contains no `priority` key. Pattern: `tests/unit/simulations/to-candidate-simulation-exercise.test.ts:9-43` (the `PRIVATE_KEYS` check).
- `write-brief-readme` test: the section appears with criteria, and the README is unchanged without them.
- `describe-outcomes.test.ts`: every variant; "All must-haves met"; no musts; `not_applicable` out of the denominator; the unverified line.
- Schemas: text length, max count, and the simulation refine on add and content save.

## Done when

- `bun run check` passes.
- The template is rebuilt.
- In the wizard, a code assessment can add, reorder, reprioritise and remove up to 8 criteria; the review step lists them, or nudges when there are none. A simulation has no Criteria step.
- Editing criteria on a sent assessment bumps its version; an in-flight attempt keeps the criteria it was issued with.
- The copilot can propose criteria on add and update, and the approval card says so.
- A candidate sees "What we'll check" on the invitation and in the work screen, with no priorities. A blank repo's README has the section.
- On a dev assessment with three criteria, a seeded submission that builds one, half-builds another and only **claims** the third in its README stores `met`, `partly_met` and `missed`, and the dimension levels match a run without criteria.
- The Outcomes card and sheet read right in light and dark mode, in all four states.

## Out of scope

| PR | What | Waits on |
| --- | --- | --- |
| 2 | Suggest criteria from the brief, and the "quality statement" lint (03) | — |
| 3 | Task types and the reference (01); the wizard is locked to General | — |
| 4 | Eval profiles, the computed level, profile starters (02) | coordinating with the code-quality overhaul on `aakashqqnr6`, which rewrites `build-code-review-agent-prompt.ts` and `codeEvalAgentOutputSchema` |
| — | The check runner, checked and hidden criteria, `visibility`, "Test checks" | Replaced by evals-v2 [Outcome](../evals-v2/README.md#outcome--did-they-get-it-working) |
| — | Role-level Outcomes column, the Insights hint, the person-page line, the copilot's `get_assessment_outcomes` | Replaced by evals-v2 [Ranking](../evals-v2/README.md#ranking) and the [Candidate report](../evals-v2/README.md#candidate-report) |
| — | A missed must-have raised as an eval-chain issue | Replaced by Outcome-fed Steering incidents (evals-v2) |
| — | Fixtures and per-type availability | evals-v2 [Validation](../evals-v2/README.md#validation) |

Also out:

- Criteria on simulations. Must-dos keep their own shape.
- Any change to how dimensions or the overall level are graded.
