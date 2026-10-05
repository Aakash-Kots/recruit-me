# PR 2 — Suggest criteria and lint

Part of [README](README.md). The build plan for the second PR of the series, checked against `main` at `6d7e7ac`. The design is the Drafting half of [03](03-success-criteria.md). [PR 1](pr1-success-criteria.md) shipped criteria end to end; this PR helps a company write good ones.

`feat(assessments): suggest and lint success criteria`

PR 2 adds two things to the wizard's Criteria step:

- a **Suggest criteria** button that drafts criteria from the brief, the role and the company's context;
- a **lint** that flags weak criteria, in two tiers: an instant local check as the author types, and a model check that comes back with each Suggest.

Nothing about grading, the candidate view or the Outcomes card changes. Suggestions and flags are never stored: a suggestion only becomes a criterion when the author adds it, and it saves through PR 1's normal wizard save.

## Corrections to 03

Read these before building.

1. **No task type, reference or checks yet (03).**
   - 03 has Suggest read "the brief, the task type, the reference and company context" and return "priority and check". Task types and the reference arrive in PR 3, and checked criteria in PR 5.
   - A PR 2 suggestion is `{ text, priority }`, every criterion is judged, and the service input leaves room for PR 3 to add the type and reference without a reshape.
2. **No starter chips (03).**
   - `SUCCESS_CRITERIA_STARTERS` is keyed by `CodeTaskType`, which doesn't exist yet, and General has no starters anyway. They land with PR 3 or PR 4.
3. **The copilot needs no change (03).**
   - PR 1 already lets `propose_create_role_assessment` and `propose_update_role_assessment` carry `successCriteria`, and their describe texts already carry the "outcome, not a quality statement" rule.
4. **The lint has four kinds, not three (03).**
   - 03 names vague, quality statement and not checkable from code. This PR adds **not in brief**: a criterion asks for something the brief never mentions.
   - Every judged criterion is shown to the candidate, so the brief and the criteria disagreeing reads as a moving target, and a recruiter who later reads the brief can't see where the criterion came from.
5. **The lint has two tiers (03).**
   - 03 has only the suggestion service flag criteria. Waiting for a click to learn that "Code is clean" is a quality statement is too slow.
   - A deterministic local lint runs on every keystroke; the model lint comes back with Suggest and adds the cases a word list can't catch.
6. **Suggestion count is bounded by free slots (03).**
   - 03 says "up to six". It's `min(6, SUCCESS_CRITERIA_MAX − existing)`, so Add all can never overshoot the cap.
   - At the cap the button still runs and only lints; it reads **Check criteria** then.
7. **Using the model needs a migration.**
   - Every structured completion records usage under an `LlmCallStage`, and `llm_call_stage` is a `pgEnum` (`schema.ts:216-240`). A new stage means both declarations and a generated migration.

## Scope

### 1. Model

**Enum** (`src/lib/enums/success-criteria.ts`, TS only, nothing DB-backed):

- `SuccessCriterionLintKind`: `Vague = "vague"`, `QualityStatement = "quality_statement"`, `NotCheckableFromCode = "not_checkable_from_code"`, `NotInBrief = "not_in_brief"`.
  - The local lint can only produce `Vague` and `QualityStatement`. The model can produce all four.

**Constants** (`src/lib/constants/success-criteria.ts`):

- `SUCCESS_CRITERIA_SUGGESTIONS_MAX = 6`.
- `SUCCESS_CRITERION_LINT_MESSAGES: Record<SuccessCriterionLintKind, string>`, the hint shown when the local lint fires or the model sends no message of its own:
  - Vague: "Too vague to judge from the code. Say what a submission does."
  - Quality statement: "The Code score already grades quality. Say what the code should do instead."
  - Not checkable from code: "The reviewer only reads the code, so it can't judge this."
  - Not in brief: "The brief doesn't ask for this. Add it to the brief so it isn't a surprise."
- `SUCCESS_CRITERION_QUALITY_TERMS`: readable, clean, maintainable, well-structured, well-tested, idiomatic, elegant, best practices, high quality.
- `SUCCESS_CRITERION_VAGUE_TERMS`: works well, works correctly, properly, good, nice, robust, as expected.
- `SUCCESS_CRITERION_MIN_WORDS = 3`. Fewer words reads as Vague ("Login works").
- `SUCCESS_CRITERIA_SUGGESTION_CONTEXT_HITS = 5` and `SUCCESS_CRITERIA_SUGGESTION_CONTEXT_MAX_CHARS`, the company-context budget in the prompt.
- `SUCCESS_CRITERIA_SUGGESTION_TIMEOUT_MS = 45_000`. Tighter than the client ceiling, since the author is watching it run. Same reasoning as `RESUME_ANALYSIS_TIMEOUT_MS` (`constants/resume-revision.ts:58-59`).

**Model** (`src/lib/constants/models.ts`): `MODEL_SUCCESS_CRITERIA_SUGGESTION`. Start on `moonshotai/kimi-k3`, the same model as `MODEL_RESUME_ANALYSIS`. It's the same kind of job: an authoring critique someone waits on, one call per click, where quality matters more than a second of latency. Revisit after QA.

**Usage stage**:

- `LlmCallStage.SuccessCriteriaSuggestion = "success_criteria_suggestion"` (`enums/ai.ts:48-84`), with a one-line JSDoc.
- The same value appended to `llmCallStageEnum` (`schema.ts:216-240`).
- The user runs `db:generate` + `db:migrate`. The migration is generated, with no hand fix.

**Schemas** (`src/lib/schemas.ts`, beside `roleAssessmentSuccessCriterionSchema`, `:1463-1500`):

- `suggestSuccessCriteriaSchema`, the action input:
  - `organizationId`, `roleId`;
  - `title`, `body` (trimmed, `min(1)`, `max(ASSESSMENT_BRIEF_BODY_MAX_CHARACTERS)`), `stackTags`;
  - `criteria: roleAssessmentSuccessCriteriaSchema`, the list as it would save, with blank rows already dropped.
- `successCriteriaSuggestionOutputSchema`, the model's answer:
  - `suggestions: { text, priority }[]`;
  - `flags: { criterion: int ≥ 1, kind: z.enum(SuccessCriterionLintKind), message: string, rewrite: string | null }[]`. `criterion` is the 1-based number the prompt showed.
  - No length limits here. One over-long suggestion must not burn a structured-completion retry; the resolver drops it instead (below).
- Types derived with `z.infer`: `SuggestSuccessCriteriaInput`, `SuccessCriteriaSuggestionOutput`.

**Types** (`src/lib/types/assessments.ts`, beside `SuccessCriterionDraft`, `:1172`):

- `SuccessCriterionLintFlag = { index, kind, message, rewrite }`, with `index` 0-based into the list that was sent.
- `SuccessCriteriaSuggestions = { suggestions: RoleAssessmentSuccessCriterion[]; flags: SuccessCriterionLintFlag[] }`, what the action returns.
- `CriterionLintHint = { kind, message, rewrite }`, what a row renders.

### 2. Local lint

New helper `src/lib/helpers/assessments/lint-success-criterion.ts`: `lintSuccessCriterion(text) → SuccessCriterionLintKind | null`. Pattern: `assess-brief-readiness.ts`, which is pure, advisory and runs on the client.

- Whole-word, case-insensitive match against the term lists. Quality is checked before vague, so "Code is clean and works well" reads as a quality statement.
- Under `SUCCESS_CRITERION_MIN_WORDS` words → Vague.
- Blank text → `null`. A blank row is dropped on save and never linted.
- The term lists stay short and certain. False positives make authors ignore hints, and the model tier catches the subtler cases.

New helper `src/lib/helpers/assessments/pick-criterion-lint-hint.ts`, which decides what a row shows:

- Input: the row's current text, plus the model flag for that row (if any), stored with the text it was given for.
- A model flag shows only while the row's text is unchanged since Suggest. As soon as the author edits the row, the flag is stale and drops.
- Otherwise the local lint's kind shows, with its constant message and no rewrite.
- `null` when neither fires.

### 3. Suggest service and action

**Prompt** (new helper `src/lib/helpers/assessments/build-success-criteria-suggestion-messages.ts`). Pattern: `build-resume-analysis-messages.ts`.

- The system turn holds the rules:
  - Each suggestion is one outcome a reviewer can verify by reading the submitted code, in the present tense, at most `SUCCESS_CRITERION_TEXT_MAX_CHARS`.
  - It's never a quality statement. Readability, structure, error handling and tests are already graded by the Code score.
  - It must be stated or clearly implied by the brief. The candidate sees every criterion.
  - Priority follows the brief's own emphasis: the core ask is Must, stated extras are Should, and stretch goals are Nice to have.
  - Don't repeat or paraphrase an existing criterion.
  - Return exactly `count` suggestions, fewer if the brief doesn't support that many. With `count` 0, return none and only flag.
  - Flag an existing criterion only when it clearly has a problem, with at most one flag per criterion. Offer a rewrite when one exists; a rewrite obeys the same rules as a suggestion.
- The user turn, with company-authored text in tags so it reads as data:
  - `<role>`: name and description;
  - `<brief>`: title, stack and body;
  - `<company_context>`: the hits, each with its document title and heading path, cut to the char budget, and omitted when there are none;
  - `<criteria>`: the existing list as `[1] (must) …`;
  - `count`.

**Resolver** (new helper `src/lib/helpers/assessments/resolve-success-criteria-suggestions.ts`). Pattern: `resolve-analysis-suggestions.ts`. Input is the model output, the sent criteria and `count`.

- Suggestions:
  - keep only those that parse as `roleAssessmentSuccessCriterionSchema` (trimmed, non-blank, ≤ 240);
  - drop any the local lint flags, so we never suggest what we'd then flag;
  - drop duplicates of an existing criterion or of an earlier suggestion. Compare normalised text: lower case, collapsed whitespace, no trailing full stop;
  - slice to `count`.
- Flags:
  - map `criterion` to a 0-based `index`, and drop any outside the sent list;
  - keep the first flag per index;
  - drop a rewrite that fails the criterion schema or that the local lint flags. The flag itself survives.
  - A blank message falls back to `SUCCESS_CRITERION_LINT_MESSAGES[kind]`.

**Service** (new `src/server/services/success-criteria/suggest-success-criteria.ts`, the path 03 names). It's framework-agnostic and throws typed errors.

1. `assertOrganizationRole` with `ORGANIZATION_MANAGER_ROLES`, as `add-role-assessment.ts:63-68` does. Suggesting is an authoring act, so the same people who can save can suggest.
2. `findRoleForOrganization` (`roles/helpers.ts:126-137`). Throw `RoleNotFoundError` on `null`.
3. `searchCompanyContext` (`search-company-context.ts:151`): query from the title plus the start of the body, `documentTypes: null`, limit `SUCCESS_CRITERIA_SUGGESTION_CONTEXT_HITS`.
   - Best effort: a search failure logs and continues with no context. A Voyage outage must not break the button.
   - A workspace with no documents returns no hits and costs no rerank.
4. `count = min(SUCCESS_CRITERIA_SUGGESTIONS_MAX, SUCCESS_CRITERIA_MAX − criteria.length)`.
5. `createStructuredCompletion` (`structured-completion.ts:208`) with `MODEL_SUCCESS_CRITERIA_SUGGESTION`, `stage: LlmCallStage.SuccessCriteriaSuggestion`, `schemaName: "success_criteria_suggestion"`, `ReasoningEffort.Low`, and `timeoutMs`.
6. Return the resolved `SuccessCriteriaSuggestions`.

Input object: `{ organizationId, actorUserId, roleId, title, body, stackTags, criteria }`. PR 3 adds `codeTaskType` and `reference` here.

**Action** (`src/app/org/[orgSlug]/actions.ts`): `suggestSuccessCriteriaAction = createAuthenticatedAction({ schema: suggestSuccessCriteriaSchema, handler })`.

- No `refreshRouter`: nothing is written. Pattern: `checkTemplateRepository` (`:536-548`), a read the author fires deliberately.
- Structured-completion errors reach the client as `AppError` codes (`action-helpers.ts:66-67`). Their messages are written for logs, so the step shows its own copy on any failure (below).

### 4. Wizard UI

**Props**:

- `AssessmentSetupSectionProps` (`assessment-setup-section.tsx:48-80`) gains `roleId`.
- The wizard (`assessment-setup-wizard.tsx`, render `:796-826`) passes `props.roleId` in Create mode and `props.saved.roleAssessment.roleId` in Edit mode. `RoleAssessmentSummary` already carries it (`types/roles.ts:56-58`).
- The Criteria case of the step switch (`assessment-setup-section.tsx`, `~:310-317`) passes `organizationId`, `roleId`, `title`, `brief` and `successCriteria` (the list as it would save, already computed for the review).

**`assessment-criteria-step.tsx`**:

- **Suggest button** above the list: Phosphor `Sparkle`, ghost, `cursor-pointer`.
  - It reads **Check criteria** at the cap.
  - It's disabled while running, with a spinner and "Suggesting…".
  - It's disabled with the hint "Write the brief first" when the body is blank.
  - A click calls the action directly, as `template-repository-field.tsx:78-108` does, and stores `{ suggestions, flags }` in local state.
  - Flags are stored by draft `key`, mapped from `index` through the list that was sent, together with the text each row had when sent.
- **Suggestion tray**, below the composer, while there are suggestions:
  - one row per suggestion: its priority pill (read-only), its text, and a **+** that appends it as a draft via `createSuccessCriterionDraft({ text, priority })` and removes it from the tray;
  - **Add all**, which adds up to the free slots and leaves the rest;
  - **+** and Add all are disabled at the cap;
  - a dismiss **X** that clears the tray;
  - "No suggestions: the brief already reads as covered" when the model returned none and `count > 0`.
- **Row hint**: `CriterionRow` gains `hint: CriterionLintHint | null`, from `pickCriterionLintHint`.
  - It renders one muted line under the text with a `Warning` icon and the message.
  - When there's a rewrite, a **Use rewrite** link replaces the row's text and keeps its priority. The text then differs from what was sent, so the model flag drops.
  - Hints never block Continue or publish (03).
- **Failure**: the error message renders inline above the list: "Couldn't suggest criteria. Try again." It uses `WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE` when the call throws. Nothing is lost: the list is untouched.
- Tray and flags are local state. They clear when the author leaves the Brief chapter, which is acceptable for an ephemeral aid. A second Suggest replaces both.
- The composer isn't linted. The text isn't a criterion until it's added.
- No optimistic update: the action changes no state, and the draft only saves on the wizard's save.

## Tests

**Update:**

- Fixtures or snapshots that enumerate `LlmCallStage` values, if any break.

**Add** (`tests/unit/success-criteria/`):

- `lint-success-criterion.test.ts`:
  - quality terms → QualityStatement;
  - vague terms and short text → Vague;
  - quality wins over vague in one sentence;
  - whole-word only ("cleanup" isn't "clean");
  - real outcomes and blank text → `null`.
- `pick-criterion-lint-hint.test.ts`:
  - a model flag shows while the text matches and drops once it changes;
  - with the model flag dropped, the local lint shows;
  - neither → `null`.
- `resolve-success-criteria-suggestions.test.ts`:
  - drops over-long, blank and locally-flagged suggestions;
  - dedupes against existing criteria and against itself;
  - slices to `count`;
  - maps 1-based flags to 0-based indexes and drops out-of-range ones;
  - keeps the first flag per criterion;
  - drops a bad rewrite but keeps its flag;
  - fills a blank message from the constant.
- `build-success-criteria-suggestion-messages.test.ts`:
  - criteria are numbered from 1;
  - the context block is omitted with no hits and cut to the budget;
  - `count` 0 says flag only.
- `suggest-success-criteria.test.ts`, with the completion and search mocked:
  - `count` is `min(6, 8 − n)`;
  - a search failure still suggests;
  - a non-manager is refused;
  - a role from another workspace throws `RoleNotFoundError`;
  - usage is recorded under the new stage.

## Done when

- `bun run check` passes, and the user has run `db:generate` + `db:migrate` for the new `llm_call_stage` value.
- On a code assessment with a written brief, Suggest returns criteria that obey the rules: outcomes not quality, grounded in the brief, no duplicates, never past the cap. Each one adds with **+** or Add all.
- Typing "Code is clean and readable" shows the quality-statement hint at once, with no click.
- After Suggest, a criterion the brief never mentions shows the not-in-brief hint. Use rewrite replaces it, and editing the row by hand clears the model hint.
- At eight criteria the button reads Check criteria, returns no suggestions and still flags.
- A failed or timed-out call leaves the list untouched and shows the inline error.
- Each Suggest records a usage row under `success_criteria_suggestion`.
- The step reads right in light and dark mode, with the tray open, hints shown and the error state.

## Out of scope

| PR | What | Waits on |
| --- | --- | --- |
| 3 | Task types and the reference (01); Suggest gains `codeTaskType` and `reference` inputs | — |
| 3/4 | Starter chips per task type (03) | `CodeTaskType` |
| 5 | Suggesting checked and grader-only criteria; linting commands | the check runner (06) |

Also out:

- A model lint that runs without a click (debounced or on blur). One call per Suggest keeps cost predictable.
- Any change to the copilot, grading, the candidate view or the Outcomes card.
- Storing suggestions or flags.
