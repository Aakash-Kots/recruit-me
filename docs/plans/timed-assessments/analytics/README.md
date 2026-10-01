# Eval analytics: plan series

This series turns the eval runs from [06](../06-evals.md) into something a hiring team can read at a glance: one assessment, one brief's cohort, and one role's candidates. It is PR series A in [07](../07-mvp-pr-split.md).

Each PR has its own detailed doc in this folder: [A1](a1-answer-board-evals.md), [A2](a2-brief-cohort-insights.md), [A3](a3-role-comparison.md). This file fixes the scope, order and shared rules. Where a PR doc and the summaries below disagree, the PR doc wins.

## What shipped (rebased 2026-09-26)

These docs were first written before any eval existed. They were rebased on the code once R1–R3 and T1–T4 merged.

| PR | State | Squash |
|---|---|---|
| T1 timed format | Merged | b0b6d4b |
| T2 ready and Start | Merged | 6e5bc1e |
| T3 deadline and collect | Merged | f176c84 |
| T4 candidate countdown | Merged | 83c4816 |
| R1 pipeline + `code_quality` | Merged | a3d50ff |
| R3 `engineering_process` | Merged | 0235065 |
| R2 `ai_collaboration` | Merged | b523d38 |
| R4a / R4b `runnability` | **Removed 2026-10-01**, see [eval-chain/01](../../eval-chain/01-eval-catalog-changes.md) | — |
| A1 eval band and sheets | Merged | 60b8edf |
| A2 brief insights | Built, not merged | — |
| A3 | Not started | — |

What that means for this series:

- **Three evals are live, not four.** `ASSESSMENT_EVALS_AVAILABLE` (`src/lib/constants/assessment-evals.ts`) lists `code_quality`, `ai_collaboration` and `engineering_process`. Every mock in these docs shows three.
- **Nothing reads results yet.** The only reader of `assessment_eval_run` is `scripts/ops/run-evals.ts`. There is no loader, copilot tool or chart library. The only eval UI is the brief's on/off switches (`eval-toggles.tsx`).
- **Track T is done.** `format`, `collectionReason`, `startedAt` and `afterDeadlineCommitCount` all exist, so no analytics doc hedges on them.
- **09b prompt scoring is being removed.** A1 takes over every place a prompt score is shown today (see A1, "Replacing 09b prompt-score displays").

## Rules for every analytics PR

- **No aggregate model score, anywhere** (README constraint 4).
  - Every chart shows evals side by side, never summed or averaged across evals.
- **No advisory line.** The "Advisory · model-judged…" line was removed from every surface on 2026-09-26; no analytics PR brings it back.
- **Company only.** No candidate route or loader selects from `assessment_eval_run`.
- **Visible evals are `assessment.evals ∩ ASSESSMENT_EVALS_AVAILABLE`, in catalog order.**
  - `assessment.evals` defaults to all four evals (`schema.ts`, `assessment.evals`), so assessments issued today pin runnability. Without the intersection it would read "Not run" forever.
  - One pure helper, `listVisibleAssessmentEvals(pinned)` in `src/lib/helpers/assessment-evals/`, applies the rule. A1 adds it; A2 and A3 call it.
  - A pinned eval that isn't available, and an eval that isn't pinned, both render as "Off".
  - When R4b appends runnability to `ASSESSMENT_EVALS_AVAILABLE`, it appears on every surface with no UI change.
- **`not_assessable` and `skipped` are shown, not dropped.** For example, "AI collaboration: not assessable". The reason is the run's stored `summary`. Distributions count them in their own bucket, so a cohort chart never hides who was excluded.
- **No 09b prompt scores.** No surface reads the `assessment_prompt` score columns, `promptQualityMean` or `PromptQualityDimensions`. Prompt counts come from `prompt_submitted` events, through 09a `metrics.promptCount`.
- **Charts** use the shadcn `chart` component (Recharts). A1 installs it (`bunx shadcn@latest add chart`).
  - Colours come from the semantic chart tokens (`--chart-*`), never raw palette classes.
  - **Levels are encoded by position, in one hue** (`--chart-4` on a `--chart-1` track), never by a colour per level. Only four `--chart-*` steps pass contrast on both themes, so a five-colour level ramp would make level 1 invisible or merge two levels. A missing result uses `bg-muted`, so it never looks like a low level.
  - Existing hand-built visuals (`src/shared-components/score-bar-list.tsx`, `assessment-time-window-bar.tsx`) stay where they are. Don't port them unless a doc says why.
- **Level scale.** Levels 1–5 use one shared descriptor list (`src/lib/constants/assessment-evals.ts`), so a "3" reads the same on every surface.
- **Runnability lives in "When R4b lands".** Each PR doc ends with that section. Nothing runnability-only is built before R4b.

## A1 — Eval results on the answer board

`feat(assessments): eval results on the answer board`. Depends on R1–R3, all merged.

- **Where:** `src/app/org/[orgSlug]/assessments/[assessmentId]/`.
- **Layout.** An **eval scorecard band** above the unchanged 2×2 answer board, with one tile per visible eval: its level, a one-line summary and a status chip. Each tile opens a `?section=evals&eval=<key>` sheet, reusing `assessment-section-sheet.tsx`.
- **The sheet shows:**
  - the summary and per-dimension levels with rationale (a `citation_failed` run has neither: it shows its error and Re-run);
  - strengths and concerns with citations. The shipped evals cite code hunks, session events (`E:`), transcript messages (`M:`), commits (`C:`), pull requests (`P:`) and milestones (`T:`);
  - `wasTruncated` / `unreviewedPaths` for code quality, and a session coverage line for AI collaboration;
  - the attempt, model and prompt version;
  - Re-run for `failed` / `citation_failed` / stale-prompt `completed`, through R1's `rerunEvalRun`.
- **Timed session timeline.** T4 draws the Start → limit window. A1 adds the collect mark (labelled from `collectionReason`) and a tail for commits flagged `after_deadline`.
- **Replaces 09b displays:** the Working with AI pill and sheet blocks, the Signals tile, the Prompts-tab chips, the person-page "AI workflow" tile and prompt bars, and the prompt-score fields in copilot reads.
- **Person page strip.** Add eval level chips to `candidates/[candidateProfileId]/components/candidate-current-assessment.tsx`.
- **Copilot tool.** `get_eval_results` is a read tool next to the reasoning reads in `src/server/services/copilot/build-assessment-tools.ts`.
- **Loader:** `src/server/services/assessment-evals/load-assessment-evals.ts` loads the run per visible eval for the assessment's collected `headSha`.

## A2 — Brief cohort insights

`feat(assessments): brief cohort insights`. Depends on A1 (merged).

Scoped down on 2026-09-26 around one question, "is this brief working?". The A2 doc lists what was cut and why.

- **Where:** an **Insights** tab on the brief page, served by a new `briefs/[briefId]/insights/` route.
  - Members can read it; the editor stays manager-only and redirects members to Insights.
  - The editor's "Sent" list moves here.
- **Sections**, fading in top to bottom on load (`BlurFade`, with a reduced-motion opt-out):
  - **Tiles:** Sent, Collected, In progress, and Time used (timed: time-up share and median early finish) or Turnaround (take-home: median accepted → submitted).
  - **Didn't finish:** one line: declined, lapsed, expired, cancelled.
  - **Per-eval level distribution:** one small chart per visible eval, levels 1–5 only, plus a footnote of non-zero not-assessable / skipped / other counts. The charts are not stacked into a total.
  - **Assessment list:** Collected / In progress / Didn't finish segments. Collected rows carry one eval meter per visible eval, sortable by one eval at a time. Each row links to the answer board.
- **Brief versions.** Assessments pin `briefVersion`, and the tab filters by version. The filter appears only when there is more than one version. Evals don't change with the brief, but the task does.
- **Service and helpers.**
  - Service: `src/server/services/assessment-briefs/load-brief-cohort-insights.ts`.
  - Pure bucketing helpers in `src/lib/helpers/assessment-evals/` and `src/lib/helpers/assessments/`, with tests.
  - The loader aggregates in SQL where it can (`count … group by eval, status, level`), never across evals.

## A3 — Candidate comparison by eval

`feat(roles): candidate comparison by eval`. Depends on A1.

- **Where:** a **Compare** view on `src/app/org/[orgSlug]/roles/[roleId]/`, the third item beside List and Board in `RoleFilterBar`. It shares the board's filter state and data, so there is no separate loader: `BoardLead` carries an `evalSnapshot` for both the matrix and the chips.
- **Meter matrix:** candidate × visible eval, one level meter per cell (not a colour heat-map, per the position rule above), plus a separate human score column, filterable by stage.
  - Candidates on different briefs can be compared, because the evals are platform-standard.
  - The view shows each candidate's brief, because the task still differs.
  - The join is `assessment.leadId → lead.roleId`, using each lead's latest collected assessment.
- **Lead cards and list rows.** Add eval chips to `lead-card.tsx` and `role-lead-list.tsx` by extending `BoardLead` (`src/lib/types/leads.ts`) in `src/server/services/roles/load-role-board.ts`. Keep it small: at most one chip per visible eval, and nothing when there is no collected assessment.

## Not in this series

- Org-wide overview analytics (every brief and role).
- Exporting data.
- Eval calibration dashboards. Those are ops, and belong with `eval:assessment-evals` (06, open questions).

## Open questions

- **Timed `time_management` is unbuilt.** R3 ships only the untimed engineering-process schema (three dimensions) and left `time_management` to T3. T3 merged without it, so the comment above `untimedEngineeringProcessJudgeOutputSchema` in `src/lib/schemas.ts` is stale. This is eval work, not analytics: A1 renders whatever dimensions a run stores, so a fourth dimension lights up without a UI change.
