# 06 — Answer board UI

Series: [README](README.md)

## Context

The recruiter sees `observed_workflow` in three places:
1. its tile in the eval band;
2. its eval sheet, which has the standard dimensions, strengths and concerns, plus two new sections, **Timeline** and **Agent decisions**;
3. the Recording sheet, which learns to open at a moment, so any `O:` citation or timeline row can **Jump** to the footage.

## Depends on

- **A1 eval UI** in `src/app/org/[orgSlug]/assessments/[assessmentId]/components/`:
  - `assessment-eval-band.tsx`, `assessment-eval-detail.tsx` (`listEvalScopeLines`);
  - `eval-citation-list.tsx`, `eval-dimension-chart.tsx`;
  - `assessment-section-sheet.tsx`, driven by the `section` search param, with `AssessmentDetailSection` in `src/lib/enums/assessments.ts`;
  - `assessment-detail-body.tsx`.
- **Data:**
  - `src/server/services/assessment-evals/load-assessment-evals.ts`;
  - `src/lib/helpers/assessment-evals/to-assessment-eval-run-view.ts`.
- **A6 recording UI:**
  - `assessment-recording-detail.tsx` and `src/shared-components/recording-player.tsx`;
  - `useRecordingSeek` (`src/hooks/use-recording-seek.ts`);
  - `src/lib/helpers/assessment-recordings/resolve-recording-seek.ts`.
- [04](04-rollup-and-metrics.md): metrics and the timeline. [05](05-observed-workflow-eval.md): `O:` keys and `EvalCitationKind.RecordingMoment`.

## Design

### Tile

This needs no new component. The catalog entry (05) gives the label and question, and the band renders the level and summary like the others.

Settled states show their summary sentence, e.g. "The screen recording covers too little of the session to judge." (`LowRecordingCoverage`).

### Eval sheet additions

`assessment-eval-detail.tsx` adds a case for `AssessmentEval.ObservedWorkflow`, with the new sections decomposed into named sub-components in their own files.

- **Scope lines** (`listEvalScopeLines`):
  - "Watched N of M minutes of screen recording (K gaps)";
  - "N agent decisions observed";
  - "Model: Gemini 3.8 Flash for video; judged by <judge model>".
- **Oversight row:** `ObservedWorkflowOversightRow` shows up to four stat tiles:
  - rubber-stamp rate;
  - median approval latency;
  - post-turn review rate;
  - verified-after-edit rate.

  Tiles are null-safe: "—" with a tooltip when there are too few decisions. Semantic tokens only.
- **Timeline:** `ObservedWorkflowTimeline` shows the phases as rows (time span · title · summary).
  - Expanding a row lists its steps: an app icon (Phosphor), the activity label, the description and a Jump button.
  - Gaps render as inline muted rows with the gap reason label from `RECORDING_GAP_REASON_LABELS`.
- **Agent decisions:** `ObservedWorkflowDecisionList` is a compact table: time · what (edit path / tool / post-turn) · latency · review depth pill · outcome · what was on screen · Jump.
  - It is filterable by review depth, defaulting to all.
  - Unhooked agent moments sit in a separate, collapsed group, labelled as seen on screen only.
- **Citations:** `eval-citation-list.tsx` renders `RecordingMoment` citations as `mm:ss · <label>` with Jump.

### Loading the extra data

- `load-assessment-evals.ts` loads, for an `observed_workflow` run's current attempt only:
  - the `timeline` row;
  - the window rows;
  - the metrics, recomputed with `summarize-observed-workflow` from the rows. This is cheap and pure, and it avoids storing a derived copy.
- It returns a `ObservedWorkflowRunDetail` on the run view.
- `O:` citations resolve against the same rows.

### Jump to a moment

- **Link:** Jump is a link to `?section=recording&at=<iso>`. It replaces the open eval sheet with the Recording sheet, a pattern already used between sections.
- **Seek:** `AssessmentRecordingDetail` reads `at` once on mount and seeks through `useRecordingSeek`, lead-in included. It uses `resolve-recording-seek.ts` (an instant in a gap snaps to the next segment) and `ASSESSMENT_RECORDING_GAP_JUMP_LEAD_MS`.
  - Inside the player it goes through the existing seek context, the same path the gap list's Jump uses.
- **After purge** (`footageDeletedAt` set): the timeline and decisions stay, because they're text. Jump buttons are disabled, and their tooltip reuses the `FootageDeletedNotice` wording.

### Candidate-facing

Nothing. The candidate never sees this eval, consistent with the other evals.

## Schema changes

None.

## Files added / changed

| File | Change |
|---|---|
| `…/components/assessment-eval-detail.tsx` | `ObservedWorkflow` case and scope lines |
| `…/components/observed-workflow-oversight-row.tsx` | New |
| `…/components/observed-workflow-timeline.tsx` | New |
| `…/components/observed-workflow-decision-list.tsx` | New |
| `…/components/eval-citation-list.tsx` | `RecordingMoment` rendering and Jump |
| `…/components/assessment-recording-detail.tsx` | Read `at`, seek on mount |
| `src/server/services/assessment-evals/load-assessment-evals.ts` | Load observation rows for the run |
| `src/lib/helpers/assessment-evals/to-assessment-eval-run-view.ts` | Attach `ObservedWorkflowRunDetail` |
| `src/lib/constants/recording-observations.ts` | `OBSERVED_ACTIVITY_LABELS`, `REVIEW_DEPTH_LABELS`, `OBSERVED_APP_ICONS` |

## Verification

- `bun run check`.
- Unit: the run-view mapping for `observed_workflow` (timeline, decisions, citation resolution); the `at` param parse (invalid → ignored).
- Manual QA (the user runs the stack):
  - tile renders;
  - the sheet shows the timeline and decisions;
  - Jump opens the Recording sheet at the right moment, including one inside a gap;
  - a purged assessment shows text with Jump disabled;
  - check both light and dark themes.
- Every page already has its `loading.tsx`, and no new route is added.
