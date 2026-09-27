# A2 — Brief cohort insights

PR: `feat(assessments): brief cohort insights`

Series: [README.md](README.md) · [../07-mvp-pr-split.md](../07-mvp-pr-split.md) · [../06-evals.md](../06-evals.md)

## Context

A1 shows one assessment's evals. A2 answers the questions a hiring team asks of a brief:
- **Is this brief working?** Is it too hard, too long, or does it leave an eval nothing to judge?
- **Where do people drop off?**
- **Who took it, and how did they do?**

It adds an **Insights** tab to the brief page, read-only, with four pieces:
1. a **tile row**: sent, collected, in progress, and time used (timed) or turnaround (take-home);
2. a **"Didn't finish"** line with the drop-off reasons;
3. one **level distribution per visible eval**, as small multiples (three today);
4. the brief's **assessment list**, moved here from the editor, with eval columns on collected rows.

The page fades in section by section when it loads (see "Entrance animation").

Every view keeps the analytics README rules:
- evals sit side by side and are never summed or averaged;
- `not_assessable` and `skipped` are shown, never dropped;
- no candidate route reads it. Workspace members can read the tab; the editor stays manager-only.

## Depends on

- **A1 (merged, PR #120).** Everything A2 needs from it exists; the list is under "Needs from A1".
- **T3 (merged):** `assessment.collection_reason` (`submitted` | `time_expired`) and the collect path stamping `submittedAt`, so the time tile can tell time-up from early submission.
- **T1 (merged):** `assessment.format` and `time_limit_minutes`. A brief's format is pinned per assessment, so a brief can hold both formats across versions.
- **R1–R3 (merged):** the `assessment_eval_run` table.

### Needs from A1

All of these are on `main`:

1. **Enums** `AssessmentEval`, `AssessmentEvalRunStatus`, `EvalMeterSegmentTone` and `EvalLevelMeterSize` (`src/lib/enums/assessment-evals.ts`).
2. **Constants** in `src/lib/constants/assessment-evals.ts`: `ASSESSMENT_EVAL_CATALOG`, `ASSESSMENT_EVALS_AVAILABLE`, `ASSESSMENT_EVAL_LEVEL_LABELS` (1 "Little evidence" … 5 "Exemplary").
3. **`src/shadcn-components/chart.tsx`** and `recharts` 3.8.0 (`ChartContainer`, `ChartConfig`, `ChartTooltip`, `ChartTooltipContent`). `eval-dimension-chart.tsx` is the house example.
4. **`EvalLevelMeter`** (`src/shared-components/eval-level-meter.tsx`) at `EvalLevelMeterSize.Compact`, with `buildEvalMeterSegments`. List cells reuse both.
5. **`toEvalRunPill`** and **`isEvalPromptStale`** (`src/lib/helpers/assessment-evals/`) for non-completed and stale cells, and for the bucket words. A2 adds no status colours of its own.
6. **`buildOrgAssessmentEvalRoute({ slug, assessmentId, eval })`** (`build-org-route.ts`), the eval sheet deep link.
7. **`listVisibleAssessmentEvals(pinned)`**: `assessment.evals ∩ ASSESSMENT_EVALS_AVAILABLE` in catalog order. Every per-eval view in A2 iterates visible evals, never `assessment.evals` directly.
8. **`listAssessmentEvalTiles({ visible, runsByEval })`**: a visible eval with no row reads "Not run", and a run for an eval that isn't visible is ignored. `loadAssessmentEvals` is per assessment and resolves citations, which is too heavy for a cohort, so A2 adds a batch reader that returns light `EvalCellSummary` rows under the same rule.

## Reconciliation with what shipped (read before coding)

### Scope cut, 2026-09-26

The first draft had four chart views. Most answered nothing a count or a sentence couldn't, so they were cut:

| Dropped | Replaced by | Why |
|---|---|---|
| Funnel bar chart, its "Started" stage and its table twin | Three tiles, plus the "Didn't finish" line | Four monotonic numbers don't need a chart |
| Six "Not scored" columns per eval panel | Bars for levels 1–5, plus a footnote of the non-zero not-scored counts | Still shown, never dropped. Failed, queued and citations-incomplete are pipeline states, not cohort shape |
| "Off for N" footer on every panel | Shown only when N > 0 | Almost always 0 |
| Time-used histogram, its bins and the mixed-limit guard | A **Time used** tile: time-up share plus the median early finish | Twelve people in six bins is noise. The tile answers "is the limit right?" directly |
| Mixed-version banner | A version `Select` and a version column, both rendered only when there is more than one version | Most briefs have one version |
| A new cohort table beside the editor's "Sent" list | "Sent" moves to Insights and becomes a three-segment list | Two lists of the same assessments on sibling tabs would drift |
| `CohortChartFigure`, shared by three charts | Inlined into the one chart component left | One caller |

### Rebased after R1–R3 and T1–T4 merged

- **Three evals, not four.** Every assessment issued so far pins all four evals (`assessment.evals` and `brief.enabledEvals` default to the full enum), but runnability has no pipeline. Iterating `assessment.evals` would give every cohort a runnability panel and column full of "Not run". A2 iterates visible evals only; runnability is under "When R4b lands".
- **One run row per eval per head.** The unique key `(assessment_id, eval, head_sha)` plus `headSha = submissionHeadSha` gives at most one row per eval per assessment, so the grouped count needs no "latest attempt" filter. A re-run overwrites the row in place.
- **AI collaboration sits in `running` for a while.** It waits for late telemetry after collection (about 15 minutes). A1 labels it "Waiting for late activity"; the distribution footnote counts it as Queued, like any other in-flight run.
- **Track T is merged.** `format`, `timeLimitMinutes`, `startedAt` and `collectionReason` are always selectable. Rows collected before T3 have a null `collectionReason`; the time tile treats them as early submissions by their measured time.
- **A1 turns Recharts animation off** (`isAnimationActive={false}` in `eval-dimension-chart.tsx`). A2 does the same, so the section fade is the page's only motion.

### Found while writing

- **Members can read Insights; the editor stays manager-only.** `BriefEditorPanel` calls `requireWorkspaceRole(orgSlug, ORGANIZATION_MANAGER_ROLES, briefsRoute)`. The Insights panel uses `requireWorkspace` (any member). The editor's `deniedHref` changes from the brief list to the Insights route, so every existing brief link (`brief-list.tsx`, `assessment-detail-header.tsx`) lands a member on Insights with no caller changes. This is a "for now" decision; see Open questions.
- **There is no brief layout.** `briefs/[briefId]/page.tsx` renders the panel directly. A2 follows that: both panels render their own `PageHeader`, and tabs pass through its existing `tabs` prop via `SectionTabs`. There is no `list*SectionTabs` helper anywhere; tab lists are built inline, as in `assessments/(index)/layout.tsx` and `settings/layout.tsx`.
- **`AssessmentSummary` has no `briefVersion`.** It exists only on `AssessmentBusinessDetail`. A2 adds it to `AssessmentSummary` through `readAssessmentSummaries`, and adds an optional `briefVersion` filter to `listOrganizationAssessments`.
- **Invitation expiry is lazy.** An unaccepted invitation past `expiresAt` keeps `status = invited`. Only `resolveAssessmentClock` returns `AssessmentClockState.InvitationExpired`. So "lapsed" is bucketed in JS with `now`, not in SQL (07: clock comparisons stay in JS).
- **`Submitted → Cancelled` is a legal edge** (`resolve-assessment-transition.ts`). "Collected" therefore means `submittedAt` is set, whatever the status is now. Cancelled-after-collection rows count as collected, and their eval runs still count.
- **Minutes used can exceed the limit.** Submit is accepted up to `dueAt + ASSESSMENT_DEADLINE_GRACE_MS` (2 min). The time tile clamps minutes used to the limit.
- **`assessment` has no `brief_id` index.** `listOrganizationAssessments({ briefId })` already filters by org and brief, using the `(organization_id, status)` index. See Schema changes.
- **`status` must be in the distribution's `GROUP BY`**, alongside `eval` and `level`, or non-completed rows (`level` null) collapse into one bucket.
- **"Not run" and "Off" both look like a missing row.**
  - "Not run": the eval is visible for the assessment but has no row.
  - "Off": the eval isn't visible for the assessment, because it isn't in `assessment.evals` or isn't in `ASSESSMENT_EVALS_AVAILABLE`.
  - The funnel read therefore also selects `assessment.evals`, and visible counts come from `listVisibleAssessmentEvals` over it, not from the run table.
- **`citation_failed` carries no level** (R1 stores none). It is its own "Citations incomplete" bucket, so a result that failed verification cannot move a distribution. The bucketing helper still rejects a level on it, as a guard.

### Changed while building, 2026-09-26

The sections below describe what was built. Where the build departed from the first plan:

- **One row read, not four.** The loader selects the brief's assessment rows once (all versions), derives the version options from them, then filters by version in JS. The same rows feed the funnel, the time tile, the visible counts and `readAssessmentSummaries`. `listOrganizationAssessments` is unchanged and gains no `briefVersion` filter. An unknown `?version=` falls back to all versions.
- **The editor's count is its own service.** `countBriefAssessments` in `src/server/services/assessment-briefs/count-brief-assessments.ts` feeds the Insights tab badge, rather than widening `loadBrief` with `AssessmentBriefIssueCounts`.
- **Tabs are a component, not inline.** Both panels need the same two tabs, so `BriefSectionTabs` (`…/briefs/[briefId]/components/brief-section-tabs.tsx`) builds them.
- **One header for both tabs.** Insights reuses `BriefEditorHeader`, which gains `canChangeStatus` and `tabs`. Managers keep the status actions on both tabs; members get neither actions nor a tab strip.
- **One URL state, not three readers.** `readBriefInsightsUrlState` and `buildBriefInsightsSearchParams` read and write version, segment and sort together, keyed by the `BriefInsightsSearchParam` enum instead of three `*_PARAM` constants. The builder leaves defaults out.
- **A completed run with no whole level 1–5 reads as Failed**, in both the chart bucket and the table cell, so it can never pass as a low level.
- **`toEvalCellSummaries` takes `columns`** as well as `visible` and `runs`. The columns are the evals with a distribution panel, so every row lines up with the table header.
- **`toEvalRunPill` takes `ToEvalRunPillInput`** (`{ eval, run }`), not the full `AssessmentEvalView`, so a cohort cell can call it without a summary.
- **Two components moved to `src/shared-components/`**, now that two routes use them: `EvalRunPillLabel` and `SectionDisclosure` (the "Show as table" twin).
- **The list is split and slotted.** `BriefCohortTable` (the sortable eval table) is its own file. `AssessmentListRow` is a server component, so the panel renders the In progress and Didn't finish lists on the server and passes them into the client `BriefCohortList` as slots. The list is keyed by version so a version change remounts it with fresh URL state.
- **`RefreshAtInstant` sits on the panel**, over the In progress and Didn't finish rows.
- **Two small helpers were added:** `computeMedian` (`src/lib/helpers/common/`) and `formatCohortTurnaround` (`src/lib/helpers/assessments/`).
- **The advisory line is gone.** `ASSESSMENT_EVAL_ADVISORY_COPY` was deleted on 2026-09-26, along with its lines on the A1 eval band and eval sheet, which settles the old open question about "the human review decides".

## Layout

```
┌ Payments API take-home   [Active] v3                                                  ┐
│  Brief · Insights 24                                                                  │
├───────────────────────────────────────────────────────────────────────────────────────┤
│ Version [All versions ▾]                                                              │
├──────────────────┬──────────────────┬──────────────────┬──────────────────────────────┤
│ Sent             │ Collected        │ In progress      │ Time used · 90 min limit     │
│ 24               │ 12               │ 3                │ 7 of 12 hit time-up          │
│                  │ 50% of sent      │ 2 not accepted · │ median early finish 71 min   │
│                  │                  │ 1 working        │                              │
├──────────────────┴──────────────────┴──────────────────┴──────────────────────────────┤
│ Didn't finish 9 · Declined 3 · Invitation lapsed 2 · Expired 1 · Cancelled 3          │
├───────────────────────────────────────────────────────────────────────────────────────┤
│ How the cohort scored · 12 collected                                                  │
│                                                                                       │
│  Code quality            AI collaboration          Engineering process                │
│        █                       █                          █                           │
│      ▅ █ ▃                   ▃ █ ▂                      ▃ █ ▂                         │
│    ▂ █ █ █ ▁               ▁ █ █ █ ▁                  ▂ █ █ █ ▁                       │
│    1 2 3 4 5               1 2 3 4 5                  1 2 3 4 5                       │
│    1 not assessable        3 not assessable · 1 queued                                │
│                                                                   [Show as table]     │
├───────────────────────────────────────────────────────────────────────────────────────┤
│ [Collected 12] [In progress 3] [Didn't finish 9]                                      │
│                                                                                       │
│ Candidate        Collected          Code quality ▾   AI collab.        Eng. process   │
│ Ada Park         2d ago             ▰▰▰▰▱ 4          ▰▰▰▱▱ 3           ▰▰▰▰▱ 4        │
│ Ben Ode          3d · Time-up       ▰▰▰▱▱ 3          Not assessable    Failed         │
│ Cy Ruiz          5d                 ▰▰▱▱▱ 2          Queued            ▰▰▰▱▱ 3        │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

- **Route:** `src/app/org/[orgSlug]/assessments/briefs/[briefId]/insights/page.tsx`, a thin shell that reads `?version=`, `?segment=` and `?sort=` and renders `BriefInsightsPanel`.
- **Header:** both tabs render `BriefEditorHeader`, with the brief title, status pill and version. It gains `canChangeStatus` (status actions for managers only) and `tabs`, which it forwards to `PageHeader`.
- **Tabs:** `BriefSectionTabs`:
  - "Brief" (`count: null`) → `buildOrgBriefRoute({ slug, briefId })`;
  - "Insights" (`count`: every assessment sent, at any version) → `buildOrgBriefRoute({ slug, briefId, view: BriefView.Insights })`.
  - Managers see both. Members get Insights only, so the header gets no tab strip (the settings-layout pattern).
- **Brief tab:** loses `BriefIssuedList` and its `listOrganizationAssessments` call. The Insights tab's count badge takes its place, fed by `countBriefAssessments`.
- **Filter row:** one row above everything it drives (dataviz: filters in one row). It holds only the version `Select`, and the row renders nothing when the brief has one issued version. The version drives every section below it.
- **Empty (nothing sent):** one `EmptyState` for the whole tab, reusing the editor list's "Not sent yet" copy.
- **Minimum cohort:** below `BRIEF_COHORT_MIN_COLLECTED_FOR_CHARTS` (5) collected, the distribution block becomes one muted line: "Charts appear once 5 candidates are collected (3 so far)". The tiles and the list still render. A five-bar chart of two people reads as a pattern when it isn't one.
- **Narrow screens:** `MetricTileGrid columns={4}` wraps to two columns, and the distribution panels stack.

## Views

### Tiles

`MetricTile`s in a `MetricTileGrid columns={4}` inside a `ListBox`, the `overview-stats.tsx` pattern. The inputs are funnel read 1, bucketed by `bucketCohortFunnel`.

| Tile | Value | Detail |
|---|---|---|
| **Sent** | all rows in the view | none |
| **Collected** | `submittedAt` set | "50% of sent" |
| **In progress** | awaiting accept + awaiting start + working | "2 not accepted · 1 working", non-zero parts only |
| **Time used** (the view has timed rows) | "7 of 12 hit time-up" | "median early finish 71 min" |
| **Turnaround** (take-home rows only) | median `submittedAt − acceptedAt`, e.g. "2.4 days" | "median, accepted to submitted" |

- **Time used**, from `summarizeCohortTime`:
  - time-up rows are `collectionReason = time_expired`;
  - early finishes are `min(submittedAt − startedAt, limit)`. The median ignores time-up rows;
  - when every timed row in the view shares one limit, the detail reads in minutes ("71 of 90 min" in the twin). When limits differ across versions, it reads as a share of the limit ("median early finish at 79% of limit"). There is no error state.
  - A view with both formats shows Time used, with the turnaround as a second detail sentence.
- **Turnaround** uses hours below 48 and days above, one decimal.
- Any tile with nothing to measure shows "—", as `assessment-metric-tiles.tsx` does.
- Tiles are plain numbers, not filters. The list's segment control does the filtering.

### Didn't finish

- One muted text line under the tiles: "Didn't finish 9 · Declined 3 · Invitation lapsed 2 · Expired 1 · Cancelled before collection 3".
- Zero buckets stay in the line, so Sent = Collected + In progress + Didn't finish always holds on screen.
- Labels come from `BRIEF_FUNNEL_OUTCOME_LABELS`.

### Per-eval level distribution

- **Form:** small multiples. One Recharts `BarChart` per eval visible on at least one assessment in the view, in catalog order, sharing a y domain (the largest level bucket across all panels), so heights compare across panels. Nothing is stacked or totalled. Three panels today.
- **Columns:** levels `1 2 3 4 5` only, fill `--chart-4`, `isAnimationActive={false}`. The x position carries the level; the axis tick carries the numeral.
- **Footnote:** one muted line under each panel listing the **non-zero** not-scored buckets, in `toEvalRunPill` words so a count and a board pill say the same thing:
  - Not assessable;
  - Skipped;
  - Citations incomplete;
  - Failed;
  - Queued (pending + running, including AI collaboration's late-activity wait);
  - Not run (visible, no row);
  - Off (collected minus visible for this eval), only when non-zero.
  A panel with none of these shows no footnote.
- **Tooltip:** "Level 3 · Competent · 5 candidates", from `ASSESSMENT_EVAL_LEVEL_LABELS`.
- **Accessibility:**
  - the block is a `<figure>` with a `<figcaption>` ("How the cohort scored · 12 collected");
  - each panel has an sr-only one-sentence summary written from the helper's output, e.g. "Code quality: most candidates at level 3; 1 not assessable";
  - a "Show as table" twin in `SectionDisclosure`: evals as rows, every bucket (levels and not-scored) as columns;
  - Recharts `accessibilityLayer` is on, so arrow keys walk the bars.

**Colour.** Position encoding, one hue, as A1 and the README fix it:
- `--chart-1..5` fails light-end contrast (light `#9be9a8` is 1.40:1 on the surface, dark `#0e4429` 1.56:1), so no chart colours by level.
- Every data mark uses `--chart-4`. Status tokens stay reserved for run status, and levels never use red/amber/green.
- Text wears text tokens, never the series colour.

### Assessment list

`BriefCohortList`, a client component, keyed by version. A segmented control (`ToggleGroup`) with counts switches three segments, and the choice is kept in `?segment=` via `window.history.replaceState` (the role-leads pattern). The default is Collected, or In progress when nothing is collected yet.

- **Collected:** a shadcn `Table` of collected assessments.
  - **Columns:** candidate name, collected (a relative date, plus a "Time-up" badge for `time_expired`), version (only when there is more than one version), then one column per visible eval in catalog order.
  - **Eval cells:**
    - **completed:** a compact `EvalLevelMeter` plus the numeral, with the level label in the tooltip and sr text. A stale prompt adds A1's "Older prompt" pill.
    - **anything else:** the `toEvalRunPill` label, including "Not run".
    - **Off:** a muted dash.
    - A cell links to `buildOrgAssessmentEvalRoute(...)`; the name links to the answer board.
  - **Sorting:** header buttons with `aria-sort` and `cursor-pointer`, via `sortCohortRows`, one eval at a time. There is no overall sort.
    - levels descending, then statuses in `ASSESSMENT_EVAL_STATUS_SORT_ORDER`, then off;
    - ties broken by collected date, newest first;
    - the default is collected date, newest first;
    - the key is kept in `?sort=` via `replaceState`.
  - **Cap:** `BRIEF_COHORT_TABLE_ROW_LIMIT` (200) rows, newest collected first. When the cap bites, a foot note gives the total.
  - The table itself is `BriefCohortTable`.
- **In progress** and **Didn't finish:** a `ListBox` of the existing `AssessmentListRow` with `hasBriefTitle={false}`, unchanged. These are the rows the editor's "Sent" list showed, split by outcome. The panel renders them on the server and passes them in as slots. `RefreshAtInstant` moves to the panel, so the page refreshes when a deadline passes, as the editor did.

## Entrance animation

The page fades in once on load, top to bottom, with the library the app already uses: `motion` (`motion/react`) through the shadcn/Magic UI `BlurFade` (`src/shadcn-components/blur-fade.tsx`).

- **Wrapper:** `…/insights/components/brief-insights-reveal.tsx`, a client component `BriefInsightsReveal({ position, children })`. It copies `assessment-answer-card-reveal.tsx`:
  - it calls `useReducedMotion()` and returns the children unwrapped when reduced motion is on. `BlurFade` animates opacity and blur, which `MotionConfig`'s reduced-motion handling leaves alone, so the opt-out has to branch here (carry the same comment over);
  - otherwise it renders `<BlurFade direction="up" offset={8} delay={position * BRIEF_INSIGHTS_ENTRANCE_STEP_SECONDS}>`.
- **Order:**

  | Position | Section |
  |---|---|
  | none | header, tabs, filter row: static, so switching tabs never flickers |
  | 0–3 | the four tiles, one step apart |
  | 4 | the "Didn't finish" line |
  | 5 | the distribution block, as one unit, so the panels sharing a y-axis arrive together |
  | 6 | the list block, as one unit |

- **Timing:** `BRIEF_INSIGHTS_ENTRANCE_STEP_SECONDS = 0.06` in `src/lib/constants/assessments.ts`, beside `ASSESSMENT_ANSWER_CARD_ENTRANCE_STEP_SECONDS`. `BlurFade`'s default 0.4 s duration is kept. The last section starts at about 0.4 s and settles by about 0.8 s.
- **What does not animate:**
  - rows inside the list, so a long list never cascades;
  - segment and sort changes, which re-render the table in place;
  - version changes: the server page re-renders, but the wrappers keep their positions and don't remount, so nothing replays. Next's layout router keys segments without search params, so a `?version=` navigation keeps the tree mounted;
  - chart bars (`isAnimationActive={false}`), so the section fade is the only motion.
- **Server/client split:** `BriefInsightsPanel` stays a server component. It wraps server-rendered sections in the client wrapper, so no data fetching moves to the client.

## Service

`src/server/services/assessment-briefs/load-brief-cohort-insights.ts`

- **Signature:** `loadBriefCohortInsights({ organizationId, actorUserId, briefId, briefVersion, now, database = dbRead }): Promise<BriefCohortInsights>`. `briefVersion` is `number | null`, where null means all versions.
- **Steps:**
  1. `assertOrganizationMember`, then `findBriefForOrganization` (throws the existing not-found error).
  2. **Brief rows:** one org- and brief-scoped select of every assessment row, all versions, newest activity first.
     - **Versions:** grouped by `briefVersion` with a count, oldest first, for the `Select`. The requested version is used only if it exists; otherwise the view is all versions.
     - The rows are then filtered to the version in view. The collected ones give the per-eval visible counts (`listVisibleAssessmentEvals` over each row's `evals`) and the `summarizeCohortTime` input.
  3. In parallel:
     1. **Summaries:** `readAssessmentSummaries` over the rows (it joins the invitation expiry), which now carries `briefVersion` on `AssessmentSummary`. `bucketCohortFunnel` buckets them in JS and splits them into the list's segments.
     2. **Distribution counts:** `count(*)` from `assessment_eval_run` joined to `assessment` on `assessmentId` and `headSha = assessment.submissionHeadSha`, where `submittedAt` is set, grouped by `eval, status, level`. This covers the whole cohort, even past the list cap. `bucketEvalDistributions` folds it together with the visible counts, which is where Not run and Off come from. Runs for evals that aren't visible are dropped in the fold.
  4. **Eval cells:** `readLatestEvalRunsByAssessmentId` for the newest 200 collected ids, then `toEvalCellSummaries` per row, with the panels' evals as columns.
- **Batch reader:** `readLatestEvalRunsByAssessmentId` in `src/server/services/assessment-evals/helpers.ts` returns a `Map` of assessment id to `EvalRunLevelRecord[]` (`eval, status, level, promptVersion`) where `headSha = submissionHeadSha`. The unique key gives at most one row per eval. A3 reuses it.
- **Pure fold:** `toEvalCellSummaries({ columns, visible, runs })` turns those rows into one `EvalCellSummary` per column, under `listAssessmentEvalTiles`'s visible and not-run rule. A3 reuses it.
- The query count is fixed, not one per row. Drizzle query builder only.

## Types, enums, constants, helpers

- **Enums** (`src/lib/enums/assessment-evals.ts`, TS-only):
  - `EvalDistributionBucket`: `Level1…Level5`, `NotAssessable`, `Skipped`, `CitationsIncomplete`, `Failed`, `Queued`, `NotRun`;
  - `BriefCohortSortKey`: `Collected`, `Name`, `Eval`. The `BriefCohortSort` type is a discriminated union: `Eval` carries an `AssessmentEval`, the others carry nothing. In the URL, `?sort=` holds either `name` or an `AssessmentEval` value; `readBriefInsightsUrlState` parses it, and anything unknown falls back to `Collected`.
- **Enums** (`src/lib/enums/assessments.ts`):
  - `BriefFunnelOutcome`: `Declined`, `InvitationLapsed`, `ExpiredUncollected`, `CancelledBeforeCollection`, `AwaitingAccept`, `AwaitingStart`, `Working`, `Collected`;
  - `BriefCohortSegment`: `Collected`, `InProgress`, `DidNotFinish`;
  - `BriefView`: `Insights = "insights"`;
  - `BriefInsightsSearchParam`: `Version`, `Segment`, `Sort`.
- **Types** (`src/lib/types/assessment-evals.ts`): `EvalRunLevelRecord`, `EvalRunState`, `EvalCellSummary`, `EvalRunCount`, `BriefEvalDistribution`, `BriefEvalDistributions`, `BriefCohortRow`, `BriefCohortSort`, `ToEvalRunPillInput`, plus the helper input types.
- **Types** (`src/lib/types/assessments.ts`): `BriefCohortInsights`, `BriefCohortFunnel`, `BriefCohortTimeSummary`, `TimedCohortTimeSummary`, `CohortTimeRow`, `BriefVersionOption`, `BriefInsightsRawSearchParams`, `BriefInsightsUrlState`; `AssessmentSummary` gains `briefVersion: number`.
- **Constants:**
  - `src/lib/constants/assessment-evals.ts`: `BRIEF_COHORT_MIN_COLLECTED_FOR_CHARTS = 5`, `BRIEF_COHORT_TABLE_ROW_LIMIT = 200`, `ASSESSMENT_EVAL_STATUS_SORT_ORDER` (shared with A3), `EVAL_DISTRIBUTION_LEVEL_BUCKETS`, `EVAL_DISTRIBUTION_UNSCORED_BUCKETS`, `EVAL_DISTRIBUTION_BUCKET_LABELS`, `EVAL_DISTRIBUTION_OFF_LABEL`; `ASSESSMENT_EVAL_ADVISORY_COPY` deleted;
  - `src/lib/constants/assessments.ts`: `BRIEF_FUNNEL_OUTCOME_LABELS`, `BRIEF_FUNNEL_OUTCOME_SEGMENTS`, `BRIEF_COHORT_SEGMENT_LABELS`, `BRIEF_INSIGHTS_ENTRANCE_STEP_SECONDS = 0.06`.
- **Pure helpers:**
  - `src/lib/helpers/assessment-evals/`: `to-eval-distribution-bucket.ts`, `bucket-eval-distributions.ts`, `to-eval-cell-summaries.ts`, `sort-cohort-rows.ts`;
  - `src/lib/helpers/assessments/`: `bucket-cohort-funnel.ts` (takes `now`, uses `resolveAssessmentClock`), `summarize-cohort-time.ts`, `format-cohort-turnaround.ts`, `read-brief-insights-url-state.ts` (unknown values fall back), `build-brief-insights-search-params.ts`;
  - `src/lib/helpers/common/compute-median.ts`.
- **Routes** (`build-org-route.ts`): `buildOrgBriefRoute` gains optional `view?: BriefView`, which appends `/insights`.

## Files added / changed

| File | Change |
|---|---|
| `src/app/org/[orgSlug]/assessments/briefs/[briefId]/insights/page.tsx` | **new**: thin shell, reads `?version=`, `?segment=`, `?sort=` |
| `…/briefs/[briefId]/insights/loading.tsx` | **new**: header, a four-tile skeleton row, a chart block, `SkeletonRows` |
| `…/insights/components/brief-insights-panel.tsx` | **new**: member gate, load, header with tabs, composes sections in reveal wrappers, server-renders the list slots |
| `…/insights/components/brief-insights-reveal.tsx` | **new** (client): `BlurFade` with the reduced-motion opt-out |
| `…/insights/components/brief-cohort-filter-row.tsx` | **new** (client): version `Select` |
| `…/insights/components/brief-cohort-tiles.tsx` | **new**: four `MetricTile`s and the "Didn't finish" line |
| `…/insights/components/brief-eval-distributions.tsx` | **new** (client, Recharts): small multiples, footnotes, figure and table twin |
| `…/insights/components/brief-cohort-list.tsx` | **new** (client): segment control, URL state, slots for the other segments |
| `…/insights/components/brief-cohort-table.tsx` | **new** (client): the sortable eval table |
| `…/briefs/[briefId]/components/brief-section-tabs.tsx` | **new**: the Brief · Insights tab strip |
| `…/briefs/[briefId]/components/brief-editor-panel.tsx` | drop the list and its read; count via `countBriefAssessments`; add tabs; `deniedHref` → Insights |
| `…/briefs/[briefId]/components/brief-editor-header.tsx` | `canChangeStatus`; forward `tabs` to `PageHeader` |
| `…/briefs/[briefId]/components/brief-issued-list.tsx` | **deleted**: its rows move to the Insights list |
| `…/briefs/[briefId]/loading.tsx` | drop the list skeleton |
| `src/server/services/assessment-briefs/load-brief-cohort-insights.ts`, `count-brief-assessments.ts` | **new** |
| `src/server/services/assessment-evals/helpers.ts` | **new**: `readLatestEvalRunsByAssessmentId` |
| `src/server/services/assessments/helpers.ts` | `briefVersion` on summaries |
| `src/lib/helpers/assessment-evals/*` (4 files), `src/lib/helpers/assessments/*` (5 files), `src/lib/helpers/common/compute-median.ts` | **new** pure helpers |
| `src/lib/helpers/assessment-evals/to-eval-run-pill.ts` | takes `ToEvalRunPillInput` |
| `src/shared-components/eval-run-pill-label.tsx`, `section-disclosure.tsx` | **moved** from `assessments/[assessmentId]/components/` |
| `src/lib/helpers/routes/build-org-route.ts` | `buildOrgBriefRoute` `view` |
| `src/lib/enums/assessment-evals.ts`, `src/lib/enums/assessments.ts` | enums above |
| `src/lib/types/assessment-evals.ts`, `src/lib/types/assessments.ts` | types above |
| `src/lib/constants/assessment-evals.ts`, `src/lib/constants/assessments.ts` | constants above |
| `tests/unit/assessment-evals/*.test.ts`, `tests/unit/assessments/*.test.ts`, `tests/unit/common/compute-median.test.ts` | **new** tests; fixtures that build `AssessmentSummary` gain `briefVersion` |

## Schema changes

None.

- No new columns: everything derives from `assessment`, `assessment_invitation` and `assessment_eval_run`.
- **Index note.** `assessment` has no `brief_id` index. The reads are bounded by `organization_id` (indexed with status), and the brief editor already runs the same filter. A `(brief_id, brief_version)` index is deferred until a cohort is large enough to show in query plans. If it is added later, it is a `schema.ts` edit plus `db:generate`, run by the user.
- `assessment_eval_run`'s `(assessmentId)` index and its unique `(assessmentId, eval, headSha)` cover the join.

## Verification

1. **`bun run check`** passes: lint, typecheck, tests, build.
2. **Vitest**, all pure:
   - `tests/unit/assessments/bucket-cohort-funnel.test.ts`:
     - Sent = Collected + In progress + Didn't finish;
     - take-home rows never count as awaiting start;
     - a lapsed invitation is found via `now` while status stays `invited`;
     - `Submitted → Cancelled` still counts as collected;
     - `expired` with no `submittedAt` → expired uncollected (T3 time-up rows are collected, not expired);
     - the in-progress buckets.
   - `tests/unit/assessments/summarize-cohort-time.test.ts`:
     - clamps grace-window overruns to the limit;
     - time-up rows are counted but kept out of the median;
     - a null `collectionReason` is treated as an early finish;
     - mixed limits → a share of limit, not minutes;
     - take-home turnaround median; the hours/days switch;
     - nothing measurable → null.
   - `tests/unit/assessment-evals/to-eval-distribution-bucket.test.ts`: every `AssessmentEvalRunStatus`; `citation_failed` → Citations incomplete, with any level on it ignored; `pending` and `running` → Queued; a completed run with a null level is rejected.
   - `tests/unit/assessment-evals/bucket-eval-distributions.test.ts`:
     - grouped counts fold per eval, never across evals;
     - Not run equals visible minus rows, and Off equals collected minus visible;
     - a runnability run or pin never produces a panel or a count while runnability is unavailable;
     - a shared y max over level buckets only.
   - `tests/unit/assessment-evals/to-eval-cell-summaries.test.ts`: catalog order; a visible eval with no row → Not run; a run for an eval that isn't visible is ignored.
   - `tests/unit/assessment-evals/sort-cohort-rows.test.ts`: level descending; then status order; then off last; ties by collected date; stable.
   - `tests/unit/assessments/brief-insights-url-state.test.ts`: defaults are left out of the URL; state round-trips; unknown values and non-positive or fractional versions fall back.
   - `tests/unit/assessments/format-cohort-turnaround.test.ts` and `tests/unit/common/compute-median.test.ts`.
3. **Manual QA, performed by the user** on their own stack, with a brief seeded with at least 6 collected assessments across two versions:
   - a mix of `completed`, `not_assessable`, `skipped` and `failed` runs;
   - one eval switched off on some assessments;
   - timed rows with both collection reasons, and one take-home version;
   - one declined and one lapsed invitation.
   Then check:
   1. Brief → Insights renders. The Brief tab still edits and no longer shows the "Sent" list. The Insights tab badge shows the sent count.
   2. Tile counts match the seed, and Sent = Collected + In progress + Didn't finish.
   3. The Time used tile shows the time-up share. Switching to "All versions", with differing limits, shows the median as a share of the limit. A take-home-only version shows Turnaround.
   4. Each eval panel shows levels 1–5 only, and its footnote lists exactly the non-zero not-scored buckets. The words match the answer board pills. No panel shows a total across evals.
   5. Each segment lists the right rows. Sort by each eval, then reload: the sort and segment persist.
   6. An eval cell opens A1's sheet on that eval; the name opens the answer board.
   7. Under 5 collected: the distribution line shows, while the tiles and list remain.
   8. **Animation:** on load, tiles, the line, the charts and the list fade up in that order and settle within about a second. Changing segment, sort or version does not replay it. With the OS "Reduce motion" setting on, nothing animates.
   9. Dark mode, a keyboard-only pass, and "Show as table".
   10. **As a member:** Insights renders with no tab strip and no status actions. Opening the editor URL, or a brief from the brief list, lands on Insights.
   11. Every seeded assessment pins runnability (the default), yet no Runnability panel, column or "Off" count appears.

## Open questions

- **Member access is "for now".** Revisit if workspaces want brief-level results limited to managers. It would be a one-line gate change plus reverting the editor's `deniedHref`.
- Should the `(brief_id, brief_version)` index be added now, rather than on evidence?

## When R4b lands

Nothing here changes code. Once runnability is appended to `ASSESSMENT_EVALS_AVAILABLE`:

- `listVisibleAssessmentEvals` returns it for every assessment that pinned it, which is all of them to date;
- a fourth distribution panel and a fourth list column ("Runnab.") appear, in catalog order;
- its runs fold into the same buckets. Runnability's `not_assessable` reasons are the R4b sandbox reasons, read from the stored `summary` like the others.

The only check owed then is layout: the panel row wraps to two lines at `md` with four panels, so confirm the shared y-axis still reads.
