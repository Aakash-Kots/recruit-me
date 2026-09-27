# A2 — Brief cohort insights

PR: `feat(assessments): brief cohort insights`

Series: [README.md](README.md) · [../07-mvp-pr-split.md](../07-mvp-pr-split.md) · [../06-evals.md](../06-evals.md)

## Context

A1 shows one assessment's evals. A2 answers the next question a hiring manager asks of a brief: how did everyone who took it do? It adds an **Insights** tab to the brief page with four views, all read-only:
- a **funnel** from issued to collected, with drop-offs;
- one **level distribution per visible eval**, as small multiples (three today: code quality, AI collaboration, engineering process);
- **time used against the limit**, for timed briefs;
- a sortable **candidate × eval table**, with the human rubric score in its own column.

Every view keeps the analytics README rules:
- evals sit side by side and are never summed or averaged;
- the human weighted score is the only single number, and it is fenced off;
- `not_assessable` and `skipped` get their own buckets;
- advisory copy sits in the filter row;
- it is company only.

## Depends on

- **A1 (hard, the only unbuilt dependency):** the shadcn `chart` install, the eval enums and constants, the level labels, the level meter, the run-status pill and the visible-evals rule. The full list is under "Needs from A1".
- **T3 (merged):** `assessment.collection_reason` (`submitted` | `time_expired`) and the collect path stamping `submittedAt`, so the time chart can tell time-up from early submission.
- **T1 (merged):** `assessment.format` and `time_limit_minutes`. A brief's format is pinned per assessment, so a brief can hold both formats across versions.
- **R1–R3 (merged):** the `assessment_eval_run` table, reached through A1's types.

### Needs from A1

1. **Enums** `AssessmentEval` and `AssessmentEvalRunStatus` (R1, `src/lib/enums/assessment-evals.ts`), and A1's `EvalMeterSegmentTone`.
2. **Constants** in `src/lib/constants/assessment-evals.ts`:
   - `ASSESSMENT_EVAL_CATALOG` (R1): the labels and the catalog order;
   - `ASSESSMENT_EVAL_LEVEL_LABELS` (A1): 1 "Little evidence" … 5 "Exemplary";
   - `ASSESSMENT_EVAL_RUN_STATUS_NOTES` and `ASSESSMENT_EVAL_ADVISORY_COPY` (A1).
3. **`src/shadcn-components/chart.tsx`** and `recharts`, installed by A1 (`ChartContainer`, `ChartConfig`, `ChartTooltip`, `ChartTooltipContent`).
4. **`EvalLevelMeter`** (`src/shared-components/eval-level-meter.tsx`), in the mini size A1 uses on the person page, together with `buildEvalMeterSegments`. Table cells reuse both.
5. **`toEvalRunPill`** and **`isEvalPromptStale`** (A1, `src/lib/helpers/assessment-evals/`) for non-completed and stale cells. A2 adds no status colours of its own.
6. **The eval sheet deep link.** A1 adds `AssessmentDetailSection.Evals`, `ASSESSMENT_EVAL_PARAM = "eval"` and `buildOrgAssessmentEvalRoute({ slug, assessmentId, eval })` in `build-org-route.ts`.
7. **The visible-evals rule.** `listVisibleAssessmentEvals(pinned)` (A1) returns `assessment.evals ∩ ASSESSMENT_EVALS_AVAILABLE` in catalog order. Every per-eval view in A2 iterates visible evals, never `assessment.evals` directly.
8. **Types and the tile rule** from `src/lib/types/assessment-evals.ts` and `listAssessmentEvalTiles`:
   - a visible eval with no row reads "Not run";
   - a run for an eval that isn't visible is ignored.
   `loadAssessmentEvals` is per assessment and resolves citations, which is too heavy for a cohort. So A2 adds a batch reader that returns light `EvalCellSummary` rows, using the same visible/not-run rule.

## Reconciliation with what shipped (read before coding)

Rebased 2026-09-26, after R1–R3 and T1–T4 merged and runnability was deferred:

- **Three evals, not four.** Every assessment issued so far pins all four evals (`assessment.evals` and `brief.enabledEvals` default to the full enum), but runnability has no pipeline. Iterating `assessment.evals` would give every cohort a runnability panel and column full of "Not run". A2 iterates visible evals only; runnability is under "When R4b lands".
- **One run row per eval per head.** The unique key `(assessment_id, eval, head_sha)` plus `headSha = submissionHeadSha` gives at most one row per eval per assessment, so the grouped count needs no "latest attempt" filter. A re-run overwrites the row in place.
- **AI collaboration sits in `running` for a while.** It waits for late telemetry after collection (about 15 minutes). A1 labels it "Waiting for late activity"; the cohort buckets it with Queued, like any other in-flight run.
- **Track T is merged.** `format`, `timeLimitMinutes`, `startedAt` and `collectionReason` are always selectable. Rows collected before T3 have a null `collectionReason`; the time chart bins them as early submissions by their measured time.

Found while writing the first draft:

- **The brief route is manager-gated.** `BriefEditorPanel` calls `requireWorkspaceRole(orgSlug, ORGANIZATION_MANAGER_ROLES, …)`. The Insights panel uses the same gate. Opening Insights to members is an open question.
- **There is no brief layout.** `briefs/[briefId]/page.tsx` renders the panel directly, and each role sub-route renders its own `PageHeader`. A2 follows that: both panels render the header, and tabs pass through `PageHeader`'s existing `tabs` prop via `SectionTabs`.
- **Invitation expiry is lazy.** An unaccepted invitation past `expiresAt` keeps `status = invited`. Only `resolveAssessmentClock` returns `AssessmentClockState.InvitationExpired`. So "lapsed" is bucketed in JS with `now`, not in SQL (07: clock comparisons stay in JS).
- **`Submitted → Cancelled` is a legal edge** (`resolve-assessment-transition.ts`). "Collected" therefore means `submittedAt` is set, whatever the status is now. Cancelled-after-collection rows count as collected, and their eval runs still count.
- **`started` exists only for timed.** For take-homes `startedAt` means "repository provisioned", which is not a candidate action. The funnel skips that stage for take-homes (README).
- **Minutes used can exceed the limit.** Submit is accepted up to `dueAt + ASSESSMENT_DEADLINE_GRACE_MS` (2 min). The time chart clamps minutes used to the limit.
- **`assessment` has no `brief_id` index.** Today's `listOrganizationAssessments({ briefId })` already filters by org and brief, using the `(organization_id, status)` index. See Schema changes.
- **The README's first draft said `count … group by eval, level`.** `status` must be in the `GROUP BY` too, or non-completed rows (`level` null) collapse into one bucket.
- **"Not run" and "Off" both look like a missing row.**
  - "Not run": the eval is visible for the assessment but has no row.
  - "Off": the eval isn't visible for the assessment, because it isn't in `assessment.evals` or isn't in `ASSESSMENT_EVALS_AVAILABLE`.
  - Neither has a run row. The funnel read therefore also selects `assessment.evals`, and visible counts come from `listVisibleAssessmentEvals` over it, not from the run table.
- **`citation_failed` carries no level** (R1 stores none). It gets its own "Citations incomplete" bucket, so a result that failed verification cannot move a distribution. The bucketing helper still rejects a level on it, as a guard.

## Layout

```
┌ Brief title  [Active] v3                           [Back to draft] [Archive] ┐
│  Brief · Insights                                                            │
├──────────────────────────────────────────────────────────────────────────────┤
│ Version [All versions ▾]   Model evals are advisory. Read the evidence.      │
│ ⚠ Mixed versions: the task changed between v2 and v3.                        │
├───────────────────────────────┬──────────────────────────────────────────────┤
│ Funnel                        │ Time used vs limit (timed · 90 min)          │
│ Issued     ████████████ 24    │  ▁▃▅█▆▂  │ █                                 │
│ Accepted   █████████ 18  75%  │  0 … 90  │ At time-up                        │
│ Started    ████████ 16   67%  │ 7 of 12 collected at time-up ·               │
│ Collected  ███████ 12    50%  │ median early submission 71 of 90 min         │
│ Declined 3 · Lapsed 2 · Expired uncollected 1 · Cancelled 0                  │
│ In flight: 2 awaiting accept · 1 working                                     │
├──────────────────────────────────────────────────────────────────────────────┤
│ Eval levels (12 collected)                                                   │
│ Code quality          AI collaboration        Engineering process            │
│  ▂▅█▃▁ │ ▁ ·           ▁▃▅▂▁ │ ▃ ·             ▂▃▆▂▁ │ · ·                    │
│  1 2 3 4 5 │ Not scored  (shared y-axis; off for 0 / 1 / 0)                  │
├──────────────────────────────────────────────────────────────────────────────┤
│ Candidate        Ver  Code q. ▾   AI collab.       Eng. proc.  ┃ Human review  │
│ Ada Park         v3   ▰▰▰▰▱ 4     ▰▰▰▱▱ 3          ▰▰▰▰▱ 4     ┃ 3.80 of 5     │
│ Ben Ode  [Timed] v3   ▰▰▰▱▱ 3     Not assessable   Failed      ┃ Not scored    │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Route:** `src/app/org/[orgSlug]/assessments/briefs/[briefId]/insights/page.tsx`, a thin shell rendering `BriefInsightsPanel`.
- **Tabs:** "Brief" and "Insights", link tabs from `listBriefSectionTabs({ slug, briefId })`. `BriefEditorHeader` gains a `tabs` prop that it forwards to `PageHeader`. The Insights panel renders its own `PageHeader` with the same title, status pill and tabs, but no status actions.
- **Filter row:** one row above every chart (dataviz: filters in one row). It holds the version `Select` and the advisory line. It drives all four views.
- **Minimum cohort:** below `BRIEF_COHORT_MIN_COLLECTED_FOR_CHARTS` (5) collected assessments, the distribution and time views show "Too few collected to chart (3 so far)" in place of a chart. The funnel and table still render. A five-bar chart of two people reads as a pattern when it isn't one.

## Views: form, colour and accessibility

**Colour decision.** A1 left "ordinal colour for A2/A3" open. A2 answers it with position encoding, not a colour ramp.

- `--chart-1..5` is a single-hue green ramp. It passes the monotone-lightness and single-hue checks, but it **fails light-end contrast**: light `#9be9a8` is 1.40:1 on the surface, and dark `#0e4429` is 1.56:1. That leaves only four legible steps for five levels.
- So no A2 chart colours by level:
  - every data mark uses the single fill `--chart-4`;
  - the x position (columns 1…5) carries the level, and the axis tick carries the numeral;
  - `--chart-1` is only a track, never a data mark.
- This matches A1's `EvalMeterSegmentTone` (Filled `chart-4` / Track `chart-1` / Absent `bg-muted`), so a level reads the same on the answer board and here.
- Status tokens stay reserved for run status. Levels never use red/amber/green.
- Text wears text tokens, never the series colour.

### Funnel

- **Form:** a horizontal Recharts `BarChart` (`layout="vertical"`), one bar per stage, fill `--chart-4`, radius 4 on the data end, hairline x-axis. Stages are milestone-based and monotonic, so bars can only shrink.
  - **issued:** all rows;
  - **accepted:** `acceptedAt` set;
  - **started:** `startedAt` set, timed rows only. The stage is shown only when the version view contains timed rows;
  - **collected:** `submittedAt` set.
- **Labels:** direct labels at the end of each bar give the count and the percentage of issued, in `text-foreground`.
- **Drop-offs are text, not bars.** They are not a stage, and a bar would imply they belong on the same axis. The line reads "Declined 3 · Invitation lapsed 2 · Expired uncollected 1 · Cancelled before collection 0".
- **In flight:** a muted line ("2 awaiting accept · 1 working") so an unfinished cohort does not read as attrition.
- **Twin:** the collapsible table lists stage, count and % of issued, then each drop-off and in-flight bucket.

### Per-eval level distribution

- **Form:** small multiples. There is one Recharts `BarChart` per eval that is visible on at least one assessment in the view, in catalog order, sharing a y domain (the largest bucket across all panels), so heights compare across panels. Nothing is stacked or totalled. Three panels today.
- **Columns:** `1 2 3 4 5`, then a gap and a "Not scored" group.
  - The Not-scored buckets are:
    - Not assessable;
    - Skipped;
    - Citations incomplete;
    - Failed;
    - Queued (pending + running, including AI collaboration's late-activity wait);
    - Not run (visible, no row).
  - Their labels match `toEvalRunPill`, so a bucket and a board pill say the same word.
  - Level columns use `--chart-4`.
  - Not-scored columns use `--muted-foreground` at reduced opacity, so they are present but recessive.
- **Off:** the panel foot reads "Off for 2" (collected minus the assessments where this eval is visible), so the denominator is never silent.
- **Tooltip:** "Level 3 · Competent · 5 candidates", from `ASSESSMENT_EVAL_LEVEL_LABELS`. Tooltips enhance; the twin carries every number.
- **Twin:** one table, with evals as rows and buckets as columns.

### Time used vs limit (timed only)

- **Form:** a histogram, Recharts `BarChart`, `BRIEF_COHORT_TIME_BIN_COUNT` (6) equal bins over `0…limit` minutes, then one trailing **"At time-up"** column after a gap. Early submitters are binned by `min(submittedAt − startedAt, limit)`. `time_expired` rows go in the trailing column, told apart by position and label, not by colour. All bars use `--chart-4`.
- **Headline line:** above the chart. "7 of 12 collected at time-up · median early submission 71 of 90 min".
- **Guards.** Take-home-only views hide the card. A view that mixes versions with different limits shows "Pick one version: the time limit changed between versions" instead of a chart, because the bins would not share an axis.
- **Twin:** bin range and count.

### Candidate × eval table

- **Form:** a shadcn `Table`, not a chart. Rows are collected assessments, capped at `BRIEF_COHORT_TABLE_ROW_LIMIT` (200) and newest collected first. When the cap bites, a foot note gives the total.
  - **Columns:** candidate (avatar, name), version, collected (relative date plus a format badge), one column per eval with a distribution panel, in catalog order, a vertical divider, then **Human review (rubric)**.
- **Eval cells:**
  - **completed:** the mini `EvalLevelMeter` plus the numeral, with `ASSESSMENT_EVAL_LEVEL_LABELS` in the tooltip and sr text. A stale prompt adds A1's "Older prompt" pill.
  - **anything else:** the `toEvalRunPill` label, including `citation_failed`.
  - **"Not run"** reads as such. **"Off"** is a muted dash.
  - A cell links to `buildOrgAssessmentEvalRoute(...)`, and the name links to the answer board.
- **Human column** shows `x.xx of 5` or "Not scored". It is fenced by the divider and a header label. It never gets a ramp colour. It sorts on its own header, never combined with an eval.
- **Sorting:** header buttons with `aria-sort` and `cursor-pointer`, via `sortCohortRows`:
  - levels descending, then statuses in `ASSESSMENT_EVAL_STATUS_SORT_ORDER`, then off;
  - ties broken by collected date descending.
  - The sort key is kept in `?sort=` via `window.history.replaceState` (the role-leads pattern), so it survives reloads without a server round trip.

### Accessibility, shared by all three charts

- Each chart sits in `CohortChartFigure`, which provides:
  - a `<figure>` with a `<figcaption>` title;
  - an sr-only one-sentence summary written from the helper's output, e.g. "Code quality: most candidates at level 3; 1 not assessable";
  - a `Collapsible` "Show as table" twin.
- Recharts `accessibilityLayer` is on, so arrow keys walk the bars.
- The version `Select` and sort buttons are keyboard reachable. Nothing is gated behind hover.

## Service

`src/server/services/assessment-briefs/load-brief-cohort-insights.ts`

- **Signature:** `loadBriefCohortInsights({ organizationId, actorUserId, briefId, briefVersion, now, database = dbRead }): Promise<BriefCohortInsights>`. `briefVersion` is `number | null`, where null means all versions.
- **Steps:**
  1. Assert membership, then `findBriefForOrganization` (throws the existing not-found error).
  2. Run four reads in parallel, all org- and brief-scoped:
     1. **Funnel rows:** light columns (`id, status, format, timeLimitMinutes, evals, collectionReason, acceptedAt, startedAt, submittedAt, briefVersion`) left-joined to `assessment_invitation.expiresAt`, bucketed in JS by `bucketCohortFunnel`.
     2. **Distribution counts:** `count(*)` from `assessment_eval_run` joined to `assessment` on `assessmentId` and `headSha = assessment.submissionHeadSha`, where `submittedAt` is set, grouped by `eval, status, level`. This runs over the whole cohort, even past the table cap, which is why it is separate from read 3. `bucketEvalDistributions` folds it together with the per-eval visible counts from read 1 (`listVisibleAssessmentEvals` over each row's `evals`), which is where Not run and Off come from. Runs for evals that aren't visible are dropped in the fold.
     3. **Table rows:** collected assessments, newest first, limited to the cap, with candidate name and avatar, then:
        - eval runs for those ids through `readLatestEvalRunsByAssessmentId`;
        - human means through `readHumanWeightedMeans`.
     4. **Versions:** distinct `briefVersion` with a count, for the `Select`.
  3. Fold into `BriefCohortInsights`, with `timeUsed` from `binTimeUsed` (null when there are no timed rows or the limits are mixed).
- **Batch readers** (added to `src/server/services/assessments/helpers.ts`):
  - `readHumanWeightedMeans({ assessmentIds, database })` returns a `Map<assessmentId, number | null>`. It reads the review rows and the criteria per `(briefId, briefVersion)` through `listCriteriaAtVersion`, then applies `computeHumanWeightedMean`.
  - `readLatestEvalRunsByAssessmentId` lives in `src/server/services/assessment-evals/helpers.ts`. It selects light columns (`eval, status, level, summary, promptVersion`) where `headSha = submissionHeadSha`. The unique key plus R1's latest-attempt rule gives at most one row per eval.
  - The pure `toEvalCellSummaries({ visible, runs })` turns those rows into `EvalCellSummary[]` in catalog order, using `listAssessmentEvalTiles`'s visible and not-run rule. If A1 makes that helper generic over the run shape, A2 calls it instead.
- **Refactor:** `load-human-review.ts` keeps its reviewer list. Its `overallWeightedMean` now calls `computeHumanWeightedMean`, so the two numbers can never disagree.
- The query count is fixed, not one per row. Drizzle query builder only.

## Types, enums, constants, helpers

- **Enums** (`src/lib/enums/assessment-evals.ts`, TS-only):
  - `EvalDistributionBucket`: `Level1…Level5`, `NotAssessable`, `Skipped`, `CitationsIncomplete`, `Failed`, `Queued`, `NotRun`;
  - `BriefCohortSortKey`: `Collected`, `Name`, `Human`, `Eval`. The `BriefCohortSort` type is a discriminated union: `Eval` carries an `AssessmentEval`, the others carry nothing. In the URL, `?sort=` holds either a `BriefCohortSortKey` value or an `AssessmentEval` value; `readBriefCohortSort` parses it, and anything unknown falls back to `Collected`.
- **Enums** (`src/lib/enums/assessments.ts`):
  - `BriefFunnelStage`: `Issued`, `Accepted`, `Started`, `Collected`;
  - `BriefFunnelOutcome`: `Declined`, `InvitationLapsed`, `ExpiredUncollected`, `CancelledBeforeCollection`, `AwaitingAccept`, `AwaitingStart`, `Working`, `Collected`;
  - `BriefView`: `Insights = "insights"`.
- **Types** (`src/lib/types/assessment-evals.ts`): `BriefCohortInsights`, `BriefCohortFunnel`, `BriefEvalDistribution`, `BriefTimeUsedHistogram`, `BriefCohortRow`, `EvalCellSummary`, `BriefVersionOption`, `BriefCohortSort`.
- **Constants:**
  - `src/lib/constants/assessment-evals.ts`: `BRIEF_COHORT_MIN_COLLECTED_FOR_CHARTS = 5`, `BRIEF_COHORT_TABLE_ROW_LIMIT = 200`, `BRIEF_COHORT_TIME_BIN_COUNT = 6`, `ASSESSMENT_EVAL_STATUS_SORT_ORDER` (shared with A3), `EVAL_DISTRIBUTION_BUCKET_LABELS`;
  - `src/lib/constants/assessments.ts`: `BRIEF_FUNNEL_STAGE_LABELS`, `BRIEF_FUNNEL_OUTCOME_LABELS`, `BRIEF_COHORT_VERSION_PARAM = "version"`, `BRIEF_COHORT_SORT_PARAM = "sort"`.
- **Pure helpers:**
  - `src/lib/helpers/assessment-evals/`: `to-eval-distribution-bucket.ts`, `bucket-eval-distributions.ts`, `to-eval-cell-summaries.ts`, `bin-time-used.ts`, `sort-cohort-rows.ts`;
  - `src/lib/helpers/assessments/`: `bucket-cohort-funnel.ts` (takes `now`, uses `resolveAssessmentClock`), `compute-human-weighted-mean.ts`, `list-brief-section-tabs.ts`, `read-brief-cohort-version.ts` (parses `?version=`; unknown → all), `read-brief-cohort-sort.ts`.
- **Routes** (`build-org-route.ts`): `buildOrgBriefRoute` gains optional `view?: BriefView`; new `buildOrgAssessmentEvalRoute({ slug, assessmentId, eval })`.

## Files added / changed

| File | Change |
|---|---|
| `src/app/org/[orgSlug]/assessments/briefs/[briefId]/insights/page.tsx` | **new**: thin shell, reads `?version=` |
| `…/briefs/[briefId]/insights/components/brief-insights-panel.tsx` | **new**: gate, load, header with tabs, composes views |
| `…/insights/components/brief-cohort-filter-row.tsx` | **new** (client): version `Select`, advisory copy, mixed-version banner |
| `…/insights/components/cohort-chart-figure.tsx` | **new**: figure, caption, sr summary, table twin |
| `…/insights/components/brief-cohort-funnel.tsx` | **new** (client, Recharts) |
| `…/insights/components/brief-eval-distributions.tsx` | **new** (client, Recharts small multiples) |
| `…/insights/components/brief-time-used-chart.tsx` | **new** (client, Recharts) |
| `…/insights/components/brief-cohort-table.tsx` | **new** (client): sortable table, `?sort=` |
| `…/briefs/[briefId]/components/brief-editor-header.tsx`, `brief-editor-panel.tsx` | forward `tabs` |
| `src/server/services/assessment-briefs/load-brief-cohort-insights.ts` | **new** |
| `src/server/services/assessments/helpers.ts` | `readHumanWeightedMeans` |
| `src/server/services/assessment-evals/helpers.ts` | **new**: `readLatestEvalRunsByAssessmentId` |
| `src/server/services/assessments/load-human-review.ts` | use `computeHumanWeightedMean` |
| `src/lib/helpers/assessment-evals/*` (5 files), `src/lib/helpers/assessments/*` (5 files) | **new** pure helpers |
| `src/lib/helpers/routes/build-org-route.ts` | `buildOrgBriefRoute` `view`; `buildOrgAssessmentEvalRoute` |
| `src/lib/enums/assessment-evals.ts`, `src/lib/enums/assessments.ts` | enums above |
| `src/lib/types/assessment-evals.ts`, `src/lib/constants/assessment-evals.ts`, `src/lib/constants/assessments.ts` | types and constants above |
| `tests/unit/assessment-evals/*.test.ts`, `tests/unit/assessments/*.test.ts` | **new** tests |

## Schema changes

None.

- No new columns: everything derives from `assessment`, `assessment_invitation`, `assessment_eval_run`, `assessment_human_review` and the rubric criteria.
- **Index note.** `assessment` has no `brief_id` index. The reads are bounded by `organization_id` (indexed with status), and the brief editor already runs the same filter. An `(brief_id, brief_version)` index is deferred until a cohort is large enough to show in query plans. If it is added later, it is a `schema.ts` edit plus `db:generate`, run by the user.
- `assessment_eval_run`'s `(assessmentId)` index and its unique `(assessmentId, eval, headSha)` cover the join.

## Verification

1. **`bun run check`** passes: lint, typecheck, tests, build.
2. **Vitest**, all pure:
   - `tests/unit/assessments/bucket-cohort-funnel.test.ts`:
     - monotonic stages;
     - take-home rows never counted as started;
     - lapsed invitation via `now` while status stays `invited`;
     - `Submitted → Cancelled` still counted as collected;
     - `expired` with no `submittedAt` → expired uncollected (T3 time-up rows are collected, not expired);
     - in-flight buckets.
   - `tests/unit/assessment-evals/to-eval-distribution-bucket.test.ts`: every `AssessmentEvalRunStatus`; `citation_failed` → Citations incomplete, and a level on it is ignored; `pending` and `running` → Queued; a completed run with a null level is rejected.
   - `tests/unit/assessment-evals/bucket-eval-distributions.test.ts`:
     - grouped counts fold per eval, never across evals;
     - Not run equals visible minus rows, and Off equals collected minus visible;
     - a runnability run or pin never produces a panel or a count while runnability is unavailable;
     - a shared y max.
   - `tests/unit/assessment-evals/bin-time-used.test.ts`:
     - clamps grace-window overruns to the limit;
     - `time_expired` goes to the trailing column;
     - mixed limits → null;
     - the median ignores time-up rows.
   - `tests/unit/assessment-evals/to-eval-cell-summaries.test.ts`: catalog order; a visible eval with no row → Not run; a run for an eval that isn't visible is ignored.
   - `tests/unit/assessment-evals/sort-cohort-rows.test.ts`: level descending; then status order; then off last; ties by collected date; stable.
   - `tests/unit/assessments/compute-human-weighted-mean.test.ts`:
     - partial sheets excluded;
     - no complete sheets → null;
     - equals the old `load-human-review` result on a fixture.
   - `tests/unit/assessments/read-brief-cohort-version.test.ts`, `read-brief-cohort-sort.test.ts` and `list-brief-section-tabs.test.ts`.
3. **Manual QA, performed by the user** on their own stack, with a brief seeded with at least 6 collected assessments across two versions:
   - a mix of `completed`, `not_assessable`, `skipped` and `failed` runs;
   - one eval switched off on some assessments;
   - timed rows with both collection reasons;
   - one declined and one lapsed invitation.
   Then check:
   1. Brief → Insights tab renders; the Brief tab still edits.
   2. Funnel counts match the seed; drop-offs and in-flight sum with collected to issued.
   3. Each eval panel shows its Not assessable, Skipped, Citations incomplete, Failed, Queued and Not run buckets, and its "Off for N" line. No panel shows a total across evals, and bucket words match the answer board pills.
   4. The time chart shows the time-up column; switching to "All versions" with differing limits shows the pick-a-version message.
   5. Sort by each eval, then reload: the sort persists; the human column stays fenced and unsorted by eval.
   6. An eval cell opens A1's sheet on that eval; the name opens the answer board.
   7. Under 5 collected: the charts show the message, while the funnel and table remain.
   8. Dark mode, keyboard-only pass, and "Show as table" on each chart.
   9. A member (non-manager) cannot reach the tab.
   10. Every seeded assessment pins runnability (the default), yet no Runnability panel, column or "Off" count appears.

## Open questions

- Should Insights open to members while the editor stays manager-only?
- Should the `(brief_id, brief_version)` index be added now, rather than on evidence?

## When R4b lands

Nothing here changes code. Once runnability is appended to `ASSESSMENT_EVALS_AVAILABLE`:

- `listVisibleAssessmentEvals` returns it for every assessment that pinned it, which is all of them to date;
- a fourth distribution panel and a fourth table column ("Runnab.") appear, in catalog order;
- its runs fold into the same buckets. Runnability's `not_assessable` reasons are the R4b sandbox reasons, read from the stored `summary` like the others.

The only check owed then is layout: the panel row wraps to two lines at `md` with four panels, so confirm the shared y-axis still reads.
