# Eval analytics: plan series (stub)

This series turns the eval runs from [06](../06-evals.md) into something a hiring team can read at a glance: one assessment, one brief's cohort, and one role's candidates. It is PR series A in [07](../07-mvp-pr-split.md).

**Status: stub.** Each PR below gets its own detailed doc in this folder before it is built. This file fixes the scope and order and records what each one reuses.

## Rules for every analytics PR

- **No aggregate model score, anywhere** (README constraint 4).
  - Every chart shows evals side by side, never summed or averaged across evals.
  - The human rubric score is the only single number, and it stays visually separate.
- **Advisory copy** appears on every surface that shows eval levels.
- **Company only.** No candidate route or loader selects from `assessment_eval_run`.
- **`not_assessable` and `skipped` are shown, not dropped.** For example, "AI collaboration: not assessable (local environment)". Distributions count them in their own bucket, so a cohort chart never hides who was excluded.
- **Charts** use the shadcn `chart` component (Recharts). A1 installs it (`bunx shadcn@latest add chart`).
  - Colours come from the semantic chart tokens (`--chart-1…5`), never raw palette classes.
  - Existing hand-built visuals (`src/shared-components/score-bar-list.tsx`, `assessment-time-window-bar.tsx`) stay where they are. Don't port them unless a doc says why.
- **Level scale.** Levels 1–5 use one shared descriptor list (`src/lib/constants/assessment-evals.ts`), so a "3" reads the same on every surface.

## A1 — Eval results on the answer board

`feat(assessments): eval results on the answer board`. Depends on R1. Each later eval PR lights up here without UI changes.

- **Where:** `src/app/org/[orgSlug]/assessments/[assessmentId]/`.
- **Layout (to decide in A1's doc).** Adding a fifth section breaks today's 2×2 answer board (`list-assessment-detail-sections.ts`, `AssessmentDetailSection`). The recommendation is:
  - an **eval scorecard band** above the board, with one tile per pinned eval: its level, a one-line summary and a status chip;
  - each tile opens a `?section=evals&eval=<key>` sheet, reusing `assessment-section-sheet.tsx`.
- **The sheet shows:**
  - the summary and per-dimension levels with rationale;
  - strengths and concerns with citations:
    - code citations link to `{repo}/blob/{headSha}/{path}`;
    - telemetry keys resolve through the existing evidence path;
    - runnability log refs open the command log excerpt;
  - `wasTruncated` / `unreviewedPaths`;
  - the prompt version;
  - Re-run for `failed` / `citation_failed` (and for "prompt version updated").
- **Timed session timeline.** Extend `assessment-time-window-bar.tsx` with the Start mark, the limit, the collect mark, `collection_reason` and commits flagged `after_deadline`.
- **Person page strip.** Add eval level chips to `candidates/[candidateProfileId]/components/candidate-current-assessment.tsx`.
- **Copilot tool.** `get_eval_results` is a read tool next to the prompt-score and reasoning reads in `src/server/services/copilot/build-assessment-tools.ts`.
- **Loader:** `src/server/services/assessment-evals/load-assessment-evals.ts` loads the latest attempt per eval for the assessment's collected `headSha`.

## A2 — Brief cohort insights

`feat(assessments): brief cohort insights`. Depends on A1 (the chart install and level constants) and T3 (`collection_reason`, time used).

- **Where:** an **Insights** tab on `src/app/org/[orgSlug]/assessments/briefs/[briefId]/`.
- **Charts:**
  - **Funnel:** issued → accepted → started → collected, with expired and cancelled drop-offs. Timed briefs show "started"; take-homes skip it.
  - **Per-eval level distribution:** one small chart per eval, with levels 1–5 plus not assessable. The charts are not stacked into a total.
  - **Time used vs limit** (timed): a distribution of minutes used, marking who was collected at time-up and who submitted early.
  - **Candidate × eval table:** sortable by any eval, with the human weighted score in its own column. Each row links to the answer board.
- **Brief versions.** Assessments pin `briefVersion`, and the tab filters by version. Evals don't change with the brief, but the task does.
- **Service and helpers.**
  - Service: `src/server/services/assessment-briefs/load-brief-cohort-insights.ts`.
  - Pure bucketing helpers in `src/lib/helpers/assessment-evals/`, with tests.
  - The loader aggregates in SQL where it can (`count … group by eval, level`), never across evals.

## A3 — Candidate comparison by eval

`feat(roles): candidate comparison by eval`. Depends on A1.

- **Where:** a **Compare** view on `src/app/org/[orgSlug]/roles/[roleId]/`.
- **Heat-map:** candidate × eval, plus a separate human score column, filterable by stage.
  - Candidates on different briefs can be compared, because the evals are platform-standard.
  - The view shows each candidate's brief, because the task still differs.
  - The join is `assessment.leadId → lead.roleId`, using each lead's latest collected assessment.
- **Lead cards and list rows.** Add eval chips to `lead-card.tsx` and `role-lead-list.tsx` by extending `BoardLead` (`src/lib/types/leads.ts`) in `src/server/services/roles/load-role-board.ts`. Keep it small: at most one chip per eval, and nothing when there is no collected assessment.

## Not in this series

- Org-wide overview analytics (every brief and role).
- Exporting data.
- Eval calibration dashboards. Those are ops, and belong with `eval:assessment-evals` (06, open questions).
