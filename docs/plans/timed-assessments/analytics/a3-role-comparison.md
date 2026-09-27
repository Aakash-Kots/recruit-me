# A3 — Candidate comparison by eval

PR: `feat(roles): candidate comparison by eval`

Series: [README.md](README.md) · [../07-mvp-pr-split.md](../07-mvp-pr-split.md) · [../06-evals.md](../06-evals.md)

## Context

A role gathers candidates who may have taken different briefs. The evals are platform-standard (06 §1), so their levels can sit side by side even when the tasks differ. Three are live today (code quality, AI collaboration, engineering process); runnability is deferred. A3 adds two things to the role page:
- a **Compare** view: a candidate × visible eval matrix, with each lead's latest collected assessment, its brief, and a fenced human score column;
- **eval chips** on lead cards and list rows: at most one per visible eval, and nothing when the lead has no collected assessment.

Analytics README rules that apply here:
- There is no aggregate. No column sums, averages or ranks across evals, and there is no "overall" sort.
- The human rubric score stays in its own fenced column.
- `not_assessable` and `skipped` show as labelled cells, never blanks.
- Advisory copy sits above the matrix.
- It is company only. The role page is already org-member-gated.

## Depends on

- **A1:** the eval enums and constants, the level labels, the meter, the run-status pill, the visible-evals rule and `buildOrgAssessmentEvalRoute`. The full list is under "Needs from A1".
- **A2:**
  - the batch readers `readLatestEvalRunsByAssessmentId` and `readHumanWeightedMeans`;
  - the pure helpers `toEvalCellSummaries` and `computeHumanWeightedMean`;
  - the `EvalCellSummary` type and `ASSESSMENT_EVAL_STATUS_SORT_ORDER`.
  - 07 orders A2 before A3. If A3 is built first, it adds these itself and A2 reuses them.
- **T1 / T3 (merged):** `format` and `collectionReason` are always selectable. `collectionReason` is null only on rows collected before T3.

### Needs from A1

1. **Enums** `AssessmentEval` and `AssessmentEvalRunStatus` (R1, `src/lib/enums/assessment-evals.ts`).
2. **Constants** in `src/lib/constants/assessment-evals.ts`:
   - `ASSESSMENT_EVAL_CATALOG` (R1): labels and catalog order;
   - `ASSESSMENT_EVAL_LEVEL_LABELS` (A1): 1 "Little evidence" … 5 "Exemplary";
   - `ASSESSMENT_EVAL_ADVISORY_COPY` and `ASSESSMENT_EVAL_RUN_STATUS_NOTES` (A1).
3. **`EvalLevelMeter`** (`src/shared-components/eval-level-meter.tsx`) in the mini size A1 uses for `CandidateEvalChips`, plus `buildEvalMeterSegments`. The matrix cells reuse it unchanged.
4. **`toEvalRunPill`** and **`isEvalPromptStale`** (`src/lib/helpers/assessment-evals/`) for every non-completed or stale cell and chip.
5. **The eval sheet** (`AssessmentDetailSection.Evals`, `ASSESSMENT_EVAL_PARAM`) as the cell link target. The link is built with A1's `buildOrgAssessmentEvalRoute`.
6. **`listVisibleAssessmentEvals(pinned)`** (`src/lib/helpers/assessment-evals/`): `assessment.evals ∩ ASSESSMENT_EVALS_AVAILABLE` in catalog order. It decides the matrix columns and the chips.
7. **No chart install is needed.** A3 draws no Recharts; the matrix is a table of meters.

## Reconciliation with what shipped (read before coding)

Rebased 2026-09-26, after R1–R3 and T1–T4 merged and runnability was deferred:

- **Three columns, not four.** Every assessment issued so far pins all four evals, because `assessment.evals` defaults to the full enum. Rendering `assessment.evals` would add a Runnability column and a "Run" chip that reads "Not run" forever. The matrix columns are the evals visible on at least one row, and a row's chips are its own visible evals. Runnability is under "When R4b lands".
- **`ASSESSMENT_EVAL_SHORT_LABELS` stays a full `Record<AssessmentEval, string>`**, "Run" included, so adding runnability to `ASSESSMENT_EVALS_AVAILABLE` needs no constant change. Only visible evals render, so cards show at most three chips today.
- **AI collaboration waits for late activity.** Its run can sit in `running` for about 15 minutes after collection. The cell uses A1's pill ("Waiting for late activity"), and the sort buckets it with the other in-flight statuses.
- **One run row per eval per head.** The unique key `(assessment_id, eval, head_sha)` plus `headSha = submissionHeadSha` means there is nothing to de-duplicate. A re-run overwrites the row in place.

Found while writing the first draft:

- **Compare is a third view, not a new page.** `role-leads.tsx` already holds the board state, the filter (stage and language qualifiers plus free text) and URL sync via `replaceState`.
  - `RoleFilterBar` already has a List/Board `ToggleGroup`. Compare becomes its third item.
  - Filters therefore behave identically across all three views, with no forked filter code and no extra loader. This replaces a separate `load-role-eval-comparison.ts`.
- **`BoardLead` is the carrier.** README asks for chips via `BoardLead` in `loadRoleBoard`. The Compare view reads the same field, so one batched read serves both.
  - `BoardLead` gains `evalSnapshot: LeadEvalSnapshot | null`.
  - Optimistic stage moves copy the whole `BoardLead`, so snapshots travel with the card.
- **The copilot uses `loadRoleBoard`.** `GetRolePipeline` in `build-workspace-tools.ts` maps the board to its own `CopilotRolePipeline` shape, so its output does not change. It pays for four extra batched reads, which is acceptable.
  - Test fixtures that build `BoardLead` need `evalSnapshot: null`: `build-workspace-tools.test.ts`, `list-role-lead-rows.test.ts` and `filter-board-stages.test.ts`.
- **Only active leads are on the board.** Closed leads (the Closed sub-route) get no chips and no Compare. That is an open question.
- **"Latest collected assessment"** has no existing helper:
  - the lead's assessment (`assessment.leadId`) with `submittedAt` set and status `submitted` or `completed`;
  - the greatest `submittedAt` wins, with ties going to the greater `id`.
  - `Submitted → Cancelled` is legal, and a cancelled assessment is excluded here. On a pipeline surface it would present withdrawn work as current (A2 keeps it for cohort counts; the difference is deliberate).
- **Heat-map → meter matrix.** This answers A1's open question on "ordinal colour for A2/A3".
  - The README's first draft said "heat-map", but the validated `--chart-1..5` ramp fails light-end contrast: light `#9be9a8` is 1.40:1 on the surface, and dark `#0e4429` is 1.56:1. Only four steps are legible for five levels.
  - A1 therefore does not colour by level. Its `EvalMeterSegmentTone` is Filled `chart-4`, Track `chart-1`, and Absent `bg-muted`.
  - A colour-per-level heat-map would also make a "3" look different here from the answer board.
  - The matrix therefore uses A1's mini `EvalLevelMeter` plus the numeral. Length encodes level, the same way on every surface.
  - Columns still scan like a heat-map, because the filled length lines up down each column.
  - A single-token opacity ramp was rejected. Its lightest step fails for the same contrast reason, and it would be a second encoding of level that A1 doesn't use.

## The Compare view

```
┌ Role name                                                         [Settings] ┐
│ [Search leads…                           ]            [List|Board|Compare]   │
│ Model evals are advisory. Read the evidence. Different briefs: tasks differ. │
├──────────────────────────────────────────────────────────────────────────────┤
│ Active 9 | Closed          Stage ▾   Language ▾                              │
├──────────────────────────────────────────────────────────────────────────────┤
│ Candidate            Brief            Code quality▾ AI collab       Eng process ┃ Human review │
│ Ada Park  · Screen   API take-home v3 ■■■■□ 4       ■■■□□ 3         ■■■■□ 4     ┃ 3.80 of 5    │
│ Ben Ode   · Onsite   Timed CLI v1 [T] ■■■□□ 3       Not assessable  ■■□□□ 2     ┃ Not scored   │
│ Chi Lu    · Screen   API take-home v2 Failed        ■■■■□ 4         ■■■□□ 3     ┃ 4.10 of 5    │
│ ▸ 3 leads without a collected assessment                                     │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Toggle:** `RoleLeadsView.Compare = "compare"`, a third `ToggleGroupItem` with the Phosphor `GridFour` icon and the label "Compare" in `ROLE_LEADS_VIEW_LABELS`.
  - The `SortMenu` is hidden in Compare, as it is in Board. Sorting is by column header.
- **Rows** come from `listRoleCompareRows({ stages: visibleStages, compareBy })`, so the stage, language and text filters apply unchanged.
- **Row content.** Each row shows:
  - the candidate (avatar and name, linking to the lead);
  - the stage name;
  - the brief title with `v{briefVersion}` and a Timed badge for timed assessments;
  - a relative collected date in sr text and the tooltip.
- **Eval cells, one column per eval visible on at least one row, in catalog order:**
  - **completed:** compact `EvalLevelMeter` (`--chart-4` fill on a `--chart-1` track, rounded 4px data end), with the digit in `text-foreground`. The tooltip gives "Level 4 · Strong", from `ASSESSMENT_EVAL_LEVEL_LABELS`. A stale prompt adds `toEvalRunPill`'s "Older prompt" pill.
  - **not_assessable / skipped / citation_failed / failed / pending / running / not run:** the `toEvalRunPill` pill ("Not assessable", "Skipped", "Citations incomplete", "Failed", "Queued", "Running" or "Waiting for late activity", "Not run"), unchanged from the answer board.
    - `citation_failed` never has a level (R1 stores none), so it always shows its pill.
    - The tooltip shows the reason: the run's `summary`, or else `ASSESSMENT_EVAL_RUN_STATUS_NOTES`.
  - **not visible for this row** (unpinned, or pinned but unavailable): a muted "Off" dash.
  - Every cell links to `buildOrgAssessmentEvalRoute(...)` with `cursor-pointer`.
- **Human column.** It is separated by a vertical divider and headed "Human review (rubric)". It shows `x.xx of 5` or "Not scored". It is not ramp-coloured, not meter-drawn, and not sortable, so it never becomes a leaderboard beside the evals.
- **No-snapshot leads.** These are leads with no collected assessment. They go in a `Collapsible` group at the bottom, "N leads without a collected assessment", collapsed by default. They are excluded rather than shown as empty rows, and counted rather than hidden.
- **Sorting.** Each eval header is a button with `aria-sort` and `cursor-pointer`.
  - `compareBy` is an `AssessmentEval | null` held in `?by=` (`RoleLeadsSearchParam.CompareBy`).
  - Order: level descending, then statuses in `ASSESSMENT_EVAL_STATUS_SORT_ORDER` (A2), then off. Ties go to the more recently collected, then to the name.
  - With `compareBy = null`, rows follow stage order, then name.
  - There is never a sort across evals.
- **Cross-brief caveat.** When the visible rows span more than one `briefId`, the advisory line adds "Different briefs: the evals ask the same questions, but the tasks differ." This comes from `hasMixedBriefs`.
- **Empty state.** When no visible lead has a snapshot, the view shows the existing `EmptyState` in the box: "No collected assessments on these leads yet."
- **Accessibility:**
  - This is a real `<table>` with `<th scope="col">`, and the matrix is its own table twin.
  - Meters carry sr text ("Code quality level 4 of 5, Strong").
  - Tooltips enhance and never gate: the digit is always visible.
- **Width.** The table scrolls sideways inside the `ListBox` (`overflow-x-auto`), like the board, and the candidate column is sticky.

## Chips on cards and rows

- **Component:** `LeadEvalChips`, in `roles/[roleId]/components/lead-eval-chips.tsx`. Both of its callers are on this route, so it is colocated. Props are `{ snapshot: LeadEvalSnapshot }`, and it renders one chip per entry in `snapshot.evals` (the visible evals) in catalog order.
  - **completed:** "CQ 4": `ASSESSMENT_EVAL_SHORT_LABELS` plus the numeral, in `text-foreground`, with a hairline `border-border`. There is no meter, because a card has no room for three.
  - **anything else:** the short label plus a muted dash. The `toEvalRunPill` label is in the tooltip ("AI · Not assessable").
  - **not visible:** omitted.
- **Why not A1's `CandidateEvalChips`.** That component takes `AssessmentEvalView`s (citations resolved) and renders "Code quality · 3" with a mini meter: too wide and too heavy for a card.
  - The two share their words and pills through `toEvalRunPill` and `ASSESSMENT_EVAL_LEVEL_LABELS`, so there is no duplicated mapping.
  - If a later PR wants one component, it can take `EvalCellSummary` with a density variant.
  - No level colours and no `StatusTone` on level chips, so they cannot read as good or bad statuses.
- **`lead-card.tsx`:** a chip row under the language labels, only when `lead.evalSnapshot !== null`.
- **`role-lead-list.tsx`:** a chips column hidden below `lg`, placed before the `StageIndicator`. Empty when there is no snapshot.
- **Tooltip** on the chip row: "Latest collected: {brief} v{n}, {date}. Model evals are advisory."

## Data

### `readLeadEvalSnapshots`

Lives in `src/server/services/assessment-evals/helpers.ts`, beside A2's `readLatestEvalRunsByAssessmentId`.

- **Signature:** `readLeadEvalSnapshots({ organizationId, leadIds, database }): Promise<Map<string, LeadEvalSnapshot>>`.
- It is called from `loadRoleBoard` after `assertOrganizationMember` and the role lookup, and in the existing `Promise.all` beside `readLeadCandidateSummaries`.
- **Queries**, a fixed count whatever the number of leads:
  1. `selectDistinctOn([assessment.leadId])` over `assessment` joined to `assessment_brief` (title):
     - where `organizationId` matches, `leadId` is in the list, status is `submitted` or `completed`, and `submittedAt` is not null;
     - ordered by `leadId`, `desc(submittedAt)`, `desc(id)`.
     - It selects `id`, `leadId`, `briefId`, `briefVersion`, `evals` (pinned), `submissionHeadSha`, `submittedAt`, `format` and `collectionReason`.
     - The pattern already exists in `list-workspace-candidates.ts`.
  2. In parallel:
     - `readLatestEvalRunsByAssessmentId` (A2), where `headSha = submissionHeadSha`, folded with `toEvalCellSummaries({ visible: listVisibleAssessmentEvals(evals), runs })`;
     - `readHumanWeightedMeans` (A2), which also reads criteria per `(briefId, briefVersion)`.
- It returns early with an empty map when `leadIds` is empty.
- **Types.**
  - `LeadEvalSnapshot` (in `src/lib/types/assessment-evals.ts`):
    - `assessmentId`, `briefId`, `briefTitle`, `briefVersion`;
    - `format: AssessmentFormat`, `collectedAt: Date`, `collectionReason: AssessmentCollectionReason | null`;
    - `evals: EvalCellSummary[]` (catalog order; one entry per visible eval);
    - `humanWeightedMean: number | null`.
  - `BoardLead` (in `src/lib/types/leads.ts`) gains `evalSnapshot: LeadEvalSnapshot | null`.

### Enums, types, constants, helpers

- **`src/lib/enums/roles.ts`:**
  - `RoleLeadsView.Compare = "compare"`;
  - `RoleLeadsSearchParam.CompareBy = "by"`.
- **`src/lib/types/roles.ts`:**
  - `RoleLeadsUrlState` gains `compareBy: AssessmentEval | null`;
  - `RoleLeadsRawSearchParams` gains `by`;
  - new `RoleCompareRow` (`lead`, `stage`, `snapshot`);
  - new `ListRoleCompareRowsInput`;
  - new `RoleCompareRows` (`rows`, `withoutSnapshot: BoardLead[]`).
- **`src/lib/constants/roles.ts`:**
  - the `ROLE_LEADS_VIEW_LABELS` Compare entry;
- **`src/lib/constants/assessment-evals.ts`:** `ASSESSMENT_EVAL_SHORT_LABELS` ("CQ", "AI", "EP", "Run"; A1 has none). It is a full record so R4b needs no constant change; "Run" renders only once runnability is available. The status sort reuses A2's `ASSESSMENT_EVAL_STATUS_SORT_ORDER`.
- **Pure helpers:**
  - `src/lib/helpers/roles/list-role-compare-rows.ts`: flatten the stages, split off the no-snapshot leads, and sort by `compareBy`;
  - `src/lib/helpers/roles/has-mixed-briefs.ts`;
  - `read-role-leads-url-state.ts` and `build-role-leads-search-params.ts` gain `by` (unknown values → null; null is omitted from the URL).

## Files added / changed

| File | Change |
|---|---|
| `src/app/org/[orgSlug]/roles/[roleId]/page.tsx` | pass `by` through in `searchParams` |
| `…/roles/[roleId]/components/role-leads.tsx` | Compare branch in `renderBody`; no `SortMenu` in Compare |
| `…/roles/[roleId]/components/role-filter-bar.tsx` | third toggle item |
| `…/roles/[roleId]/components/role-compare-table.tsx` | **new** (client): matrix, header sort, no-snapshot group, caveat |
| `…/roles/[roleId]/components/lead-card.tsx`, `role-lead-list.tsx` | `LeadEvalChips` |
| `…/roles/[roleId]/components/lead-eval-chips.tsx` | **new** |
| `src/server/services/roles/load-role-board.ts` | call `readLeadEvalSnapshots`; set `evalSnapshot` |
| `src/server/services/assessment-evals/helpers.ts` | `readLeadEvalSnapshots` |
| `src/lib/types/leads.ts`, `src/lib/types/roles.ts`, `src/lib/types/assessment-evals.ts` | types above |
| `src/lib/enums/roles.ts`, `src/lib/constants/roles.ts`, `src/lib/constants/assessment-evals.ts` | enum members and constants above |
| `src/lib/helpers/roles/list-role-compare-rows.ts`, `has-mixed-briefs.ts` | **new** |
| `src/lib/helpers/roles/read-role-leads-url-state.ts`, `build-role-leads-search-params.ts` | `by` param |
| `tests/unit/roles/*.test.ts`, `tests/unit/copilot/build-workspace-tools.test.ts` | new tests; `evalSnapshot: null` in fixtures |

## Schema changes

None.

- The snapshot read uses `assessment_lead_idx` (on `assessment.lead_id`).
- `assessment_eval_run` is covered by its `(assessment_id)` index and the unique `(assessment_id, eval, head_sha)`.
- Human review rows are covered by their unique `(assessment_id, reviewer_user_id, criterion_id)`.
- A role holds tens of active leads, not thousands. No new index is justified.

## Verification

1. **`bun run check`** passes: lint, typecheck, tests, build.
2. **Vitest:**
   - `tests/unit/roles/list-role-compare-rows.test.ts`:
     - no-snapshot leads split out and counted;
     - `compareBy = null` gives stage order, then name;
     - sorting by an eval gives level descending, then status order, then off last;
     - a pinned-but-unavailable eval (runnability today) sorts and renders as off;
     - ties go to the latest collected, then the name;
     - stable;
     - the input is not mutated.
   - `tests/unit/roles/has-mixed-briefs.test.ts`: one brief with two versions is not mixed; two briefs are mixed; rows without a snapshot are ignored.
   - `tests/unit/roles/read-role-leads-url-state.test.ts`: `view=compare` is read; `by` accepts each `AssessmentEval`; an unknown `by` gives null.
   - `tests/unit/roles/build-role-leads-search-params.test.ts`: Compare and `by` round-trip; a null `by` is omitted.
   - Existing `filter-board-stages`, `list-role-lead-rows` and copilot `build-workspace-tools` tests: fixtures gain `evalSnapshot: null` and pass unchanged.
3. **Manual QA, performed by the user** on their own stack, on a role seeded with:
   - 6+ active leads across 3 stages;
   - two different briefs, one of them timed;
   - one lead with two collected assessments;
   - one whose latest was cancelled after submission;
   - two with nothing collected;
   - runs covering every status, including an AI collaboration run still waiting for late activity, and one eval off.

   Then:
   1. Toggle List → Board → Compare. The stage and language filters and the search box narrow all three alike, and the URL keeps `view=compare`.
   2. The lead with two assessments shows the later one. The cancelled-after-submit lead shows its earlier collected one, or falls into the no-snapshot group.
   3. Not assessable, Skipped, Citations incomplete, Failed, Queued, Not run and Off each render as labelled cells, never blanks. Each uses the same words as the answer-board pill, and a `citation_failed` run shows its pill, not a meter.
   4. Sort by each eval header, then reload; the sort persists. The human column cannot be sorted.
   5. The caveat appears with two briefs, and disappears when a stage filter leaves only one brief.
   6. A cell opens A1's eval sheet on the right eval.
   7. The cards and list rows show at most three chips (one per visible eval), and none on leads without a snapshot. Moving a lead keeps its chips.
   8. No Runnability column or "Run" chip appears, although every seeded assessment pins runnability.
   9. The copilot "show me the pipeline for <role>" answer is unchanged.
   10. Check in dark mode and with a keyboard-only pass.

## Open questions

- Should the Closed sub-route get Compare too? (Its loader is separate and has no `BoardLead`.)
- Should the human column become sortable once rubric calibration is trusted?
- If product wants a true colour heat-map, it needs a ramp whose light end passes 3:1. That is a theme change, not an A3 change.

## When R4b lands

Nothing here changes code. Once runnability is appended to `ASSESSMENT_EVALS_AVAILABLE`:

- a fourth matrix column ("Runnability") and a fourth chip ("Run") appear for every assessment that pinned it, which is all of them to date;
- assessments collected before R4b have no runnability row, so they read "Not run" until someone backfills them, one assessment at a time, with `bun run ops:run-evals --assessment <id> --eval runnability`.

The only check owed then is card width: four chips must still fit under the language labels on `lead-card.tsx` without wrapping at the board's column width.
