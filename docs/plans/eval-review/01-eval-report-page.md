# 01 — Eval report page

Series: 01 eval report page · 02 ready for review · 03 judge headline, severity and probe

## Context

A reviewer opens an eval from the assessment page's band. Today it opens in a `max-w-2xl` side sheet (`assessment-eval-detail.tsx`) with these parts, in order:
- a run meta line;
- "Level 3 · Competent" above an 800-character summary;
- a bar chart, then every dimension's rationale stacked with indented citation lists;
- bare strengths and concerns paragraphs;
- the scope, at the very bottom.

Every block has the same small grey heading. The reviewer can't tell what the eval concluded, how much of the work it saw, or what to go and check.

This PR keeps the assessment page an overview and opens each eval as a report in an inspector. It changes presentation only, so every stored run renders with no new judge output. PR 03 adds judge fields that sharpen it.

## Route

- The page is an overview: an eval tile grid, then the answer board ("The attempt": Delivered, Working with AI, Recording, Follow-up). It fits on one screen, so a reviewer sees the scores and what happened together.
- `?eval=<eval>` opens the **eval inspector** on that eval. No param means the inspector is closed.
- `buildOrgAssessmentEvalRoute` builds `/assessments/<id>?eval=<eval>`, so every existing caller (the cohort table's `EvalCellValue`, the copilot, MCP) lands with the inspector open.
- The old `?section=evals&eval=X` links redirect from `(detail)/page.tsx`, so shared links keep working.
- While the candidate works, the tiles collapse to one line naming the evals that run once the work is collected; there is no inspector.
- Removed: the eval band, the eval sheet, and the evidence table (prompts, transcript, terminal, metrics tabs).
- Prompt and message citations show their quote in the evidence pane, with no link out.

## Layout

```
Jane Doe · Take-home v3                              [Complete] [⋯]

Evals                                    3 of 4 complete · 1 running
┌ Code quality ─┬ AI collab ────┬ Process ──────┬ Observed ──────┐
│ ▮▮▮▯▯ Comp…   │ ▮▮▮▮▯ Strong  │ ▮▮▯▯▯ Dev…    │ ◌ Running      │
│ lead sentence │ lead sentence │ lead sentence │                │
│ ⚠ 3 concerns →│ ⚠ 1 concern → │ ⚠ 4 concerns →│                │
└───────────────┴───────────────┴───────────────┴────────────────┘
The attempt
┌ Delivered ────────────────┐ ┌ Recording ────────────────┐
└───────────────────────────┘ └───────────────────────────┘
┆ Working with AI · No agent activity was captured. [Not captured] ┆
```

- **Eval tiles** (`eval-tile-grid.tsx`): label, level meter, "Competent · 3 of 5", the summary's lead sentence clamped to two lines, and the concern count. Runs without a level show their state pill and note. The whole tile is one button that opens the inspector. While any run is queued or judging, the grid refreshes the page every `EVAL_REPORT_LIVE_REFRESH_MS`.
- **Answer board:** full cards sit in a two-column grid; cards with nothing to show yet (pending) drop out of it into slim one-line rows below, so they never stretch to a full card's height.

## Eval inspector

```
┌ [Code quality ▮▮▮▯▯] [AI collab ▮▮▮▮▯] [Process] [Observed]   J K to switch  ✕ ┐
│ reading column ────────────────────────────┬ evidence pane (lg, sticky) ────── │
│ Verdict + coverage callout                 │ selected citation, full           │
│ Dimension scorecard                        │                                   │
│ Concerns, then strengths                   │                                   │
│ [observed workflow sections]               │                                   │
│ About this run (collapsed)                 │                                   │
└────────────────────────────────────────────┴───────────────────────────────────┘
```

- `eval-inspector.tsx`: one near-full-screen dialog (92vw × 90dvh at `lg`, full-screen below). Its content swaps between evals, so switching never replays the open animation.
- Every eval's report is rendered on the server up front, each behind its own Suspense boundary, so opening and switching are instant.
- **Tabs** across the top, one per eval with a compact meter. J/K or ←/→ step through them, except while focus is in a field or the recording player.
- **History:** opening pushes, so Back closes the inspector; switching evals and picking evidence replace. Opening the inspector closes any answer-card sheet, and opening a sheet closes the inspector.
- **Evidence pane:** pinned beside the report inside the inspector's scroll at `lg` and wider. Narrower than that, selecting evidence opens it in a bottom sheet over the inspector. `useIsWideLayout` picks the form; its server snapshot is wide, so the sheet never flashes open during hydration.

## Reading column

1. **Verdict**
   - The catalog question as an eyebrow, then a large meter with "Competent · 3 of 5".
   - The summary's first sentence in bold, then the rest in muted text.
   - The stale-prompt note, if there is one.
   - `splitLeadSentence` uses `Intl.Segmenter`, so abbreviations don't cut a sentence short.
2. **Coverage**
   - The scope lines, moved to `describe-eval-scope.ts`, sit directly under the verdict.
   - The callout turns amber when the review was truncated, left files unread, or watched less than `EVAL_REPORT_LOW_RECORDING_COVERAGE` of the recording. A reader must see a narrow view before trusting a low level.
3. **Dimension scorecard**
   - One collapsible row per dimension, in rubric order: label, meter, level label, and the rationale's first sentence (`rationale.lead`) as a takeaway.
   - Opening a row shows the rest of the rationale (`rationale.rest`), what the level means, and the evidence chips.
   - The scorecard replaces `EvalDimensionChart` and the stacked list.
4. **Findings**
   - Concerns come first: amber-tinted cards with a warning icon. Strengths follow.
   - `rankEvalConcerns` orders concerns by the lowest level among the dimensions that cite the same evidence, and `rankEvalStrengths` orders strengths by the highest. Ties keep the judge's order.
   - Evidence identity: a code citation's path, or any other citation's evidence key.
5. **Evidence chips** replace the indented citation lists. Each chip is a pill with a kind icon and a short label from `describeCitationChip`:
   - `users.ts:42–58` for code;
   - `a1b2c3d add retry` for commits;
   - `Prompt · 14:32` for prompts;
   - `12:04 approved edit` for recording moments.

   Clicking a chip shows that evidence in the pane.
6. **Observed workflow:** the oversight, timeline and agent decision sections render unchanged.
7. **About this run:** a collapsed disclosure with the model, prompt version, attempt and completion time. A manager's "Re-run with the current prompt" lives here, offered only when the run is stale. The whole report sits inside `EvalRerunProvider` and `QueueableEval`, so a re-run flips it to the queued card at once.
8. **Runs without a result:**
   - One card per status, reusing `ASSESSMENT_EVAL_RUN_STATUS_NOTES`, with the error detail and a manager's re-run for failed runs.
   - Queued and running runs show the report's skeleton; the tile grid keeps the page refreshing until the run settles.

## Evidence pane

- **Selection lives in the URL,** so deep links open with the evidence already showing. `use-eval-report-url-state.ts` keeps it, alongside the open eval:
  - `?evidence=<id>` for a cited item;
  - `?at=<iso>` for a timeline moment.

  The ids are positional (`d.<dimension>.<n>`, `c.<concern>.<n>`, `s.<strength>.<n>`) and built by `buildEvalReport`. PR 02 reuses them for its deep links.
- **Nothing selected:** the pane shows the top concern's first citation.
- **Per-kind content, rendered on the server:**
  - **Code:** the full quote, Shiki-highlighted and unclamped, plus a GitHub link.
  - **Prompts and transcript lines:** a quote card, with no link out.
  - **Commits and PRs:** the subject or title, plus a link.
  - **Recording moments:** the recording player, seeking a few seconds before the moment.
    - The player stays mounted across moments.
    - `RecordingMomentJumpButton` now reads a `RecordingMomentJumpContext`, so the timeline and decision list's Jump buttons feed this pane instead of the assessment page's Recording sheet.

## Tests

`tests/unit/assessment-evals/eval-report.test.ts` covers:
- `splitLeadSentence`;
- `rankEvalConcerns` / `rankEvalStrengths`;
- `describeCitationChip`;
- `buildEvalReport`: ids, reading order and the rationale split;
- `describeEvalScope`'s narrow flag.

The new `buildOrgAssessmentEvalRoute` is covered in `eval-display-helpers.test.ts`.

## Removed

`assessment-eval-detail.tsx`, `eval-dimension-chart.tsx` and `eval-citation-list.tsx`: the inspector's report replaces all three. `assessment-eval-band.tsx` becomes `eval-tile-grid.tsx`.
