# A1 — Eval results on the answer board

`feat(assessments): eval results on the answer board`

Series: [analytics README](README.md) · PR split: [07](../07-mvp-pr-split.md) · Eval design: [06](../06-evals.md)

## Context

R1–R3 store `assessment_eval_run` rows for `code_quality`, `engineering_process` and `ai_collaboration`, but nothing shows them: the only reader is `scripts/ops/run-evals.ts`. A1 is the first surface for eval results. It covers:

- the org assessment detail page (the answer board, `?section=` sheets and the evidence tabs below);
- a small strip on the person page;
- one copilot read tool;
- **replacing every 09b prompt-score display** with the `ai_collaboration` eval, because 09b scoring is being removed.

The level/summary/dimensions/citations shape is the same for every eval, so each eval shows up here without per-eval UI beyond a small extras block. Runnability is deferred with R4; everything it needs is collected under "When R4b lands".

What A1 must get right:

- **No aggregate.** Evals sit side by side. The human weighted mean in the Review card stays the only single number.
- **Advisory copy** on every surface that shows a level.
- **Every status is visible.** `pending`, `running`, `failed`, `citation_failed`, `skipped` and `not_assessable` are each shown, never dropped.
- **Company only.** No candidate loader reads `assessment_eval_run`.
- **One AI judgement.** After A1 no page shows a 09b prompt score next to the `ai_collaboration` level.

## Depends on

- **R1, R2, R3 (hard, all merged).** They provide:
  - `assessment_eval_run`, `assessment_ai_collaboration_digest` and `assessment.evals`;
  - the `AssessmentEval` / `AssessmentEvalRunStatus` enums;
  - the catalog in `src/lib/constants/assessment-evals.ts`: `ASSESSMENT_EVAL_CATALOG`, `ASSESSMENT_EVALS_AVAILABLE`, the per-eval `*_DIMENSIONS` definitions with anchored descriptors, the `*_PROMPT_VERSION` constants, `ASSESSMENT_EVAL_RERUNNABLE_STATUSES` and `ASSESSMENT_EVAL_SETTLE_SUMMARIES`;
  - `parseEvalEvidenceKey` and `listAssessmentEvalMilestones`;
  - `rerunEvalRun` (`src/server/services/assessment-evals/rerun-eval-run.ts`).
- **T1–T4 (merged).** `format`, `startedAt`, `collectionReason`, `assessment_commit.after_deadline` and T4's `afterDeadlineCommitCount` on `AssessmentBusinessDetail` all exist.

## Reconciliation with what shipped (2026-09-26)

Read before coding. These are the places the first draft of this doc was wrong about the code.

**The board**
- **The board is 2×2 because of four sections.** `listAssessmentDetailSections` returns Delivered, Approach?, WorkingWithAi? and Review?, and `assessment-detail-body.tsx` lays them out in `grid gap-4 lg:grid-cols-2`. A fifth card would leave an orphan cell, so evals get their own band (see Layout).
- **Sheets are keyed by section only.** `assessment-section-sheet.tsx` opens the panel whose `section` equals `?section=`. `use-assessment-detail-url-state.ts` knows `section` and `tab` and nothing else, so evals need a second key.
- **The Review card** shows `overallWeightedMean.toFixed(2)` out of `ASSESSMENT_HUMAN_REVIEW_MAX_SCORE`. A1 doesn't touch it.

**Which evals show**
- **Three evals are live.** `ASSESSMENT_EVALS_AVAILABLE` lists code quality, AI collaboration and engineering process. Runnability is in the catalog but has no pipeline.
- **`assessment.evals` defaults to all four** and is pinned from `brief.enabledEvals`, which also defaults to all four. So an assessment issued today pins runnability, and `create-eval-runs.ts` silently skips it. Showing `assessment.evals` as-is would put a "Not run" runnability tile on every board. A1 shows **`assessment.evals ∩ ASSESSMENT_EVALS_AVAILABLE`**, through a new pure helper `listVisibleAssessmentEvals(pinned)`.

**What a run row holds**
- **One row per eval per head.** The unique key is `(assessment_id, eval, head_sha)`. A re-run resets the same row and bumps `attempt`, so there is **no attempt history**: only the latest attempt exists.
- **Skip and not-assessable reasons are the `summary`.** R1 writes the fixed sentence from `ASSESSMENT_EVAL_SETTLE_SUMMARIES` into `summary`; the reason enum itself isn't stored. The sentence is what the UI shows, so nothing needs reverse-mapping. The seven reasons as built:

| Status | Reason | Evals |
|---|---|---|
| `skipped` | `empty_submission` (head equals the baseline) | all |
| `skipped` | `no_candidate_commits` | engineering process |
| `not_assessable` | `no_baseline` | code quality, engineering process |
| `not_assessable` | `compare_unavailable` (GitHub couldn't compare) | code quality, engineering process |
| `not_assessable` | `no_reviewable_files` (all generated, vendored or binary) | code quality |
| `not_assessable` | `local_environment` | AI collaboration |
| `not_assessable` | `no_captured_prompts` | AI collaboration |

- **`citation_failed`** stores `error` ("No citation verified against … for: dim1, dim2"), the prompt version, the model and `completedAt`. `summary`, `level` and `dimensions` are all null.
- **`failed`** stores the raw exception message in `error`. AI collaboration also ends `failed` when no session could be digested (`EvalNoSessionDigestsError`, non-retriable), not `not_assessable`.
- **`modelId` / `providerSlug`** are the model that actually served the call (R1 tries a union of models), not a configured constant.
- **Code quality** also stores `baseSha` (the merge base it diffed), `wasTruncated` and `unreviewedPaths`. A code-quality run that settles `not_assessable` after measuring its diff (`no_reviewable_files`) may still carry them. The ignored and name-only path lists are **not** stored.
- **Engineering process produces three dimensions**: incremental progress, commit hygiene and prioritisation. `time_management` exists in the enum but is never produced (see the README's open question). The catalog description still promises "time management", so A1 corrects that copy.
- **AI collaboration** persists digests in `assessment_ai_collaboration_digest` (one `session`-scope row per judged session, per attempt). Its turn features and agent edit retention are computed for the prompt and **not stored**. Engineering process's commit-time anomaly flags are also not stored. A1 shows only what is stored.
- **A `running` AI collaboration row can sit for 15+ minutes.** R2 claims the run, then waits for late telemetry to settle (up to ten one-minute polls) before digesting. R2 asks A1 to word this as waiting for late activity.
- **A `running` row whose function died without `onFailure` stays `running`** and can't be re-run (R1, open questions). A1 shows `startedAt` so a stuck run is visible; the fix is ops-side.

**Evidence and re-run**
- **Citations are plain key strings, except code.** Code quality stores `{ path, hunkHeader, quote }` objects. Engineering process cites `C:<sha>`, `P:<number>` and `T:<milestone>`; AI collaboration cites `E:<eventId>` and `M:<agentSessionId>#<ordinal>`. Every stored key was resolved against the database at judge time, and uncited findings were dropped. So an unresolved key on display only means the evidence was deleted later.
- **The evidence resolver lives in copilot and knows only E/M/C.** `resolveAssessmentEvidence` (`src/server/services/copilot/helpers.ts`) parses with `parseReasoningEvidenceKey`. `parseEvalEvidenceKey` (`src/lib/helpers/assessment-evals/to-eval-evidence-key.ts`) is its superset, adding `P:` and `T:`. A1 moves the resolver to a shared service and teaches it P and T (see Citations).
- **Re-run already exists as ops code.** `rerunEvalRun({ runId })` checks `ASSESSMENT_EVAL_RERUNNABLE_STATUSES` (`completed`, `citation_failed`, `failed`) and throws `EvalRunNotRerunnableError` otherwise. It resets the row, bumps `attempt` and sends the request event. It doesn't reset `promptVersion`, which the next store overwrites. A1 adds only the org policy on top.
- **Retries today are not optimistic.** `retry-provisioning-button.tsx` waits for the action and then calls `router.refresh()`. A1 follows the optimistic rule in `code-style.md` instead.

**Charts and timeline**
- **No chart component or `recharts` is installed.** `components.json` is New York + phosphor with rsc on.
- **The chart tokens are a green ramp** (light `#9be9a8` → `#0e4429`, dark `#0e4429` → `#aff5b4`). The palette validator (`--ordinal`) fails the light end in both modes: 1.40:1 on the light surface and 1.56:1 on the dark card. Only `chart-2..5` pass, so there are four usable steps for five levels. This drives the colour decision below.
- **T4 shipped the timed window but not the marks.** `build-assessment-time-window.ts` starts timed windows at `startedAt`, and `assessment-delivered-section.tsx` prints "N commits pushed after time-up" from `afterDeadlineCommitCount`. The bar itself has no collect mark or after-deadline tail. A1 adds both.

**09b prompt scores**
- 09b prompt scoring is being removed. Today its scores appear on seven surfaces (see "Replacing 09b prompt-score displays"). With `ai_collaboration` on the same page they would be a second, conflicting AI judgement. A1 removes them from display. The scoring job, the `assessment_prompt` score columns and `promptQualityMean` in the 09a rollup stay for the separate 09b rip-out.

## Layout

**Decision: an eval scorecard band above the unchanged 2×2 board.** It has one tile per visible eval, in catalog order. Clicking a tile opens `?section=evals&eval=<key>`.

```text
┌ Assessment header ───────────────────────────────────────────────────────────┐
├ EVALS  Advisory · model-judged, every claim cited · the human review decides ┤
│ ┌ Code quality ─────────┐ ┌ AI collaboration ─────┐ ┌ Engineering process ──┐ │
│ │ ▰▰▰▱▱  Level 3        │ │ Not assessable        │ │ ▰▰▰▰▱  Level 4        │ │
│ │ Competent             │ │ AI collaboration isn't│ │ Strong                │ │
│ │ Clear modules, …      │ │ captured when … local │ │ Small, well-told…     │ │
│ │ [Older prompt]        │ │                       │ │                       │ │
│ └───────────────────────┘ └───────────────────────┘ └───────────────────────┘ │
├──────────────────────────────────────┬───────────────────────────────────────┤
│ Delivered   (time window bar)        │ Approach                              │
├──────────────────────────────────────┼───────────────────────────────────────┤
│ Working with AI   14 prompts         │ Review   3.40 of 5  (human)           │
├──────────────────────────────────────┴───────────────────────────────────────┤
│ Evidence  [Transcripts | Prompts | Terminal | Brief | Signals]               │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Why a band.** Evals answer a different question from the four sections: "what a model judged" rather than "what happened". A row of equal tiles reads as side by side, not as parts of a whole, and the 2×2 stays intact.
- **Grid:** `grid gap-3 sm:grid-cols-2 lg:grid-cols-3`. With fewer visible evals the tiles keep the same width and the band leaves empty space; nothing is stretched to fill it. R4b adds `xl:grid-cols-4` when a fourth eval exists.
- **Visibility** depends on the assessment status and on the visible evals:

| Situation | Band |
|---|---|
| No visible evals (every toggle off, or issued before R1) | Not rendered. This is the **empty** state; the page matches today's. |
| Live (`accepted`, `ready`, `in_progress`) | One muted line: "Evals run when work is collected: Code quality · …" |
| `submitted` / `completed` | Tiles |
| `cancelled` / `expired` | Not rendered |

- **The Review card is not moved into the band.** The human number stays in its own card with its purple/amber pill, visually separate from model levels.
- **Loading.** The band streams inside the existing `Suspense`. The skeleton `AssessmentDetailBodySkeleton` gains a three-tile row above its card grid, so the page doesn't jump.

## Levels and colour

**Descriptors.** The band needs one short word per level that reads the same for every eval (README rule). A1 adds `ASSESSMENT_EVAL_LEVEL_LABELS` to the catalog file:

| Level | Label |
|---|---|
| 1 | Little evidence |
| 2 | Developing |
| 3 | Competent |
| 4 | Strong |
| 5 | Exemplary |

The anchored per-dimension descriptors in `CODE_QUALITY_DIMENSIONS`, `ENGINEERING_PROCESS_DIMENSIONS` and `AI_COLLABORATION_DIMENSIONS` stay the detailed text. They appear in the sheet's tooltips and in the dimension list. The tile shows "Level 3 · Competent", never a bare number.

**Colour: levels are not hue-coded.** Level is carried by position (a five-segment meter), the numeral and the label. Colour is fixed:

| Meter segment (`EvalMeterSegmentTone`) | Token | When |
|---|---|---|
| `Filled` | `bg-chart-4` | segment index ≤ level |
| `Track` | `bg-chart-1` | segment index > level |
| `Absent` | `bg-muted` (dashed outline) | no level: pending, running, failed, citation failed, skipped, not assessable |

Why:

- **A five-step ramp doesn't validate.** Only four steps pass on either surface. Colour-coding levels 1–5 would make level 1 invisible in light mode, or force two levels to share a colour.
- **The meter form needs only one colour.** The fill is one ramp step and the track is a lighter step of the same ramp.
- **Status colours are reserved.** Levels never use `StatusTone` red/amber/green. "Level 1 = red" would read as a run failure, and red/amber/green already mean run state on the same tile.
- **`Absent` is not `Track`.** A missing result must never look like a low level.

The mapping is a pure helper, `buildEvalMeterSegments(level: number | null) → EvalMeterSegmentTone[]`, and it is unit tested.

## Run status on tiles and sheets

`toEvalRunPill({ eval, status, promptVersion }) → AssessmentSectionPill | null` reuses the existing pill/`StatusLabel`, which always pairs an icon with a label:

| Status | Pill | Tile body | Sheet |
|---|---|---|---|
| `pending` | Gray, hourglass, "Queued" | Absent meter | "Queued. Results appear here when the run finishes." |
| `running` | Gray, hourglass, "Running" | Absent meter | Same, with `startedAt` |
| `running`, `ai_collaboration` | Gray, hourglass, "Waiting for late activity" | Absent meter | "Waiting for the last of the session activity to arrive before judging. This can take about 15 minutes after collection." With `startedAt` |
| `completed` | none | Meter, level label, summary (line-clamp 2) | Full result |
| `completed`, stale prompt | Amber, "Older prompt" | As completed | Full result, a stale note and Re-run |
| `citation_failed` | Amber, "Citations incomplete" | Absent meter, "No verified result" | `error` (which dimensions went uncited), a caution banner and Re-run. No level, dimensions, summary or claims exist for this status |
| `failed` | Red, "Failed" | Absent meter, "No result stored" | `error` (first line, muted) and Re-run |
| `skipped` | Gray, "Skipped" | The `summary` sentence | The `summary` sentence |
| `not_assessable` | Gray, "Not assessable" | The `summary` sentence, line-clamped | The `summary` sentence |
| no row yet | Gray, "Not run" | Absent meter | "This eval has not run for this submission." |

- **Stale prompt:** `isEvalPromptStale({ eval, promptVersion })` compares against `ASSESSMENT_EVAL_PROMPT_VERSIONS[eval]`, a new record in the catalog file built from the existing `*_PROMPT_VERSION` constants. It only applies to `completed` rows.
- **Waiting copy.** R2's run reads `running` from claim through the settle wait, and the row doesn't record which phase it's in. So the "Waiting for late activity" wording covers the whole `running` stretch for `ai_collaboration`. The other evals say "Running".
- **The reason** for `skipped` and `not_assessable` is the run's `summary`, which R1 always writes for these statuses. If it is null (a hand-edited row), the fallback is `ASSESSMENT_EVAL_RUN_STATUS_NOTES[status]`.
- **The tile is a single `<button>`** (`cursor-pointer`) with an accessible name like "Code quality, level 3 of 5, Competent. Open details". It never holds a nested action. Re-run lives in the sheet.

## Sheet content

Routing:

- `ASSESSMENT_EVAL_PARAM = "eval"` is added next to `ASSESSMENT_DETAIL_SECTION_PARAM`.
- `useAssessmentDetailUrlState` gains `openEval` and `showEval(eval)`. `showEval` pushes `section=evals&eval=<key>`, and `closeSection` removes both params.
- `AssessmentSectionSheet` panels become a discriminated union:
  - `{ section: <board section>, content }`;
  - `{ section: AssessmentDetailSection.Evals, eval: AssessmentEval, content }`.
  - An eval panel opens when both params match, and its title is the eval label.
- `AssessmentDetailSection.Evals = "evals"` is added with a label and a `Gauge` icon; the band header uses that icon too. `listAssessmentDetailSections` doesn't return it, because the band isn't a board card.

Every eval sheet uses the same `AssessmentEvalDetail` layout, built from `AssessmentDetailBlock`s:

1. **Header line:** "Advisory. A model judged this from the submission at `abc1234`; every claim below is cited. The human review decides." Below it, muted: the model (`modelId`, with `providerSlug` in the tooltip), prompt version, "Attempt N" when N > 1, and `completedAt`.
2. **Level:** the meter, "Level N · label", and the summary.
3. **Dimensions:** `EvalDimensionChart` above a list of the **stored** dimensions, in the order of the eval's `*_DIMENSIONS` definition. Each has its label, level, the anchored descriptor for that level, the rationale and citations. Dimensions come from the row, not the enum, so engineering process shows three today.
4. **Strengths** and **Concerns:** two lists. Each item shows its text followed by `EvalCitationList`. R1's verifier already dropped any claim left without a valid citation.
5. **Eval-specific block:**
   - **`code_quality`:**
     - a muted line: "Judged the diff `abc1234…def5678`" from `baseSha` and `headSha`;
     - if `wasTruncated`, a note: "The diff exceeded the review budget. These paths were not read:". Below it, `unreviewedPaths` sits inside `SectionDisclosure`, with each path linking to its blob.
     - A `not_assessable` code-quality sheet shows the same block when the fields are set.
   - **`ai_collaboration`:** a coverage line, "Judged N captured sessions", counted from `session`-scope `assessment_ai_collaboration_digest` rows for this run and its current `attempt`. Telemetry citations jump into the Prompts or Transcripts tab.
   - **`engineering_process`:** commit citations link to the commit, PR citations to the PR, milestone citations show their time. When the assessment is timed, a line such as "Collected at time-up · 2 commits after time-up not evaluated", from `collectionReason` and `afterDeadlineCommitCount`.
6. **Re-run** (managers only; see Re-run).

## Citations

`AssessmentEvalCitationView` is a discriminated union on `kind`. It is resolved on the server by the loader, so the sheet does no lookups.

| `kind` | Source | Cited by | Renders |
|---|---|---|---|
| `Code` | `{ path, hunkHeader, quote }` | code quality | Path linked to `buildEvalCodeCitationHref({ repositoryHtmlUrl, headSha, path })`, i.e. `{htmlUrl}/blob/{headSha}/{path}`, plus the hunk header and a `<pre>` quote |
| `Prompt` | `E:` key whose event is `prompt_submitted` | AI collaboration | Prompt excerpt plus `EvidenceLink` to Prompts, anchor `prompt-<eventId>` |
| `Event` | other `E:` keys | AI collaboration | Resolved summary ("`kind` event at time") |
| `Message` | `M:` keys | AI collaboration | Transcript snippet plus `EvidenceLink` to Transcripts (no per-message anchor exists) |
| `Commit` | `C:` keys | engineering process | "abc1234 · first line" linked to `{htmlUrl}/commit/<sha>` |
| `PullRequest` | `P:` keys | engineering process | "#12 · title" linked to the PR's stored `htmlUrl` |
| `Milestone` | `T:` keys | engineering process | The milestone label and its time, e.g. "Started · 14:02", from `listAssessmentEvalMilestones` |
| `Unresolved` | a key the resolver didn't find | any | Raw key, muted, "not found" |

- **Unresolved keys are shown, never dropped.** A reviewer can see a claim lost its evidence.
- **Links without a repository.** When `repository` is null, the code, commit and PR builders return null and the text renders plain.
- **Milestone labels** come from a new `ASSESSMENT_EVAL_MILESTONE_LABELS` record ("Invited", "Accepted", "Start by", "Started", "Time limit", "Submitted").

**Shared resolver.** `resolveAssessmentEvidence` moves from `src/server/services/copilot/helpers.ts` to `src/server/services/assessment-activity/resolve-assessment-evidence.ts`. Copilot's `resolve_evidence` tool and the eval loader both import it from there. Its changes:

- it parses with `parseEvalEvidenceKey` instead of `parseReasoningEvidenceKey`;
- it adds a pull-request lookup (number, title, `htmlUrl`, scoped through `assessment_repository`) and a milestone lookup (the assessment's timestamps through `listAssessmentEvalMilestones`), next to the existing event, commit and message lookups;
- each resolution gains `isPrompt`, so prompt events get the Prompts anchor;
- copilot's `resolve_evidence` therefore also learns `P:` and `T:`, which it can already see in `get_eval_results` output.

## Charts

**Install.** The implementer runs `bunx shadcn@latest add chart` in the PR. This adds `src/shadcn-components/chart.tsx` and the `recharts` dependency. Recharts renders on the client, so:

- every Recharts component is a `"use client"` leaf that receives plain serialisable props;
- the sheet, band and loader stay server-rendered;
- no chart imports `src/server/`.

| View | Form | Why |
|---|---|---|
| Tile | Hand-built `EvalLevelMeter` (5 segments, server-rendered, `role="meter"`, `aria-valuenow/min/max`) | A single value against a fixed scale is a meter, not a chart. Three tiles need no client JS. |
| Sheet dimensions | Recharts horizontal `BarChart` (`layout="vertical"`), X domain fixed `[0, 5]`, ticks 1–5, hairline integer gridlines, `Bar fill=var(--color-chart-4)`, `background` track `chart-1`, `radius={4}`, 2px bar gap, `accessibilityLayer` | Bars match `ScoreBarList` in the neighbouring Review sheet. The fixed domain keeps level 1 visible at 20%. The tooltip shows the anchored descriptor. The dimension list below is the table twin. |
| Timeline | Extend the hand-built `AssessmentTimeWindowBar` | Existing visual; the README says keep it. |

- **No radar chart**, across either dimensions or evals. A filled shape implies a total.
- **No chart plots more than one eval**, so nothing invites averaging.
- **Dark mode** reads the dark `--chart-*` steps, which the validator passed for chart-2..5.

## Timed session timeline

**Ownership.** T4 shipped the timed window: the start at `startedAt`, the "Started" / "Time limit" labels, the `describeDelivery` copy, and `afterDeadlineCommitCount` on `AssessmentBusinessDetail`. A1 adds two marks on top of T4's bar: the collect mark and the after-deadline tail.

A1 extends `buildAssessmentTimeWindow` and `AssessmentTimeWindowBar` in the Delivered card for `format = timed`:

```text
Started 14:02                                   Time limit 15:32 (90 min)
├████████████████████████████████████▌─────────┤▒▒▒
                                     ▲ Collected 15:18 · 14 min early
                                                   ▒ 2 commits after time-up · not evaluated
```

- **Window (T4's):** runs from the `startedAt` milestone to `dueAt`, labelled "Started" and "Time limit". A1 doesn't change it.
- **Collect mark:** at `submittedAt`, a `bg-foreground` tick; `AssessmentTimeWindowBar` builds its label from `collectionReason`.
- **Overflow tail:** a hatched `bg-muted` segment past the limit, with a count label. It is drawn only when `afterDeadlineCommitCount > 0`, and its width is fixed. It is positioned by flag, never by author timestamps.
- **Types:** `AssessmentTimeWindow` gains `collectedFraction: number | null`, `collectionReason: AssessmentCollectionReason | null` and `afterDeadlineCommitCount: number`. The count is read from T4's `AssessmentBusinessDetail.afterDeadlineCommitCount`, not queried again.

**Degradation.** The builder is pure and tests cover each row.

| Available | Renders |
|---|---|
| Take-home | Today's bar, unchanged |
| Timed, still working | T4's window, no marks |
| Timed, `collectionReason` null (rows from before T3) | T4's window and a neutral "Collected 15:18" mark. The reason is never inferred from timing. |
| Timed, collected | Collect label "Collected at time-up", or "Submitted · N min early" |
| Timed, collected, flagged commits | Plus the overflow tail with its count |

## Re-run

**Service:** `src/server/services/assessment-evals/request-eval-rerun.ts` exports `requestAssessmentEvalRerun({ organizationId, actorUserId, assessmentId, eval, database })`.

1. `assertOrganizationRole({ allowedRoles: ORGANIZATION_MANAGER_ROLES })`. Re-runs cost model spend, so members can read but can't re-run.
2. `findAssessmentForOrganization`. The service throws `AssessmentNotFoundError` for other orgs' ids.
3. Load the run for `(assessmentId, eval, submissionHeadSha)`. With no row, throw R1's `EvalRunNotFoundError`.
4. Call `rerunEvalRun({ runId, database })`. It enforces `ASSESSMENT_EVAL_RERUNNABLE_STATUSES` and throws `EvalRunNotRerunnableError` for pending, running, skipped and `not_assessable` runs, so A1 adds no second status list and no new error.
5. Return R1's `RerunEvalRun` result.

This is policy plus orchestration, not a wrapper: R1's service is org-agnostic ops code.

**Action:** `rerunWorkspaceAssessmentEval` in `src/app/org/[orgSlug]/actions.ts`, using `createAuthenticatedAction` with `rerunAssessmentEvalSchema = { organizationId, assessmentId, eval: z.enum(AssessmentEval) }` in `src/lib/schemas.ts`.

**UI:** `RerunEvalButton` (client) is rendered only when `isManager` and the status is in `ASSESSMENT_EVAL_RERUNNABLE_STATUSES`. The button's label says why: "Re-run" for failed and citation-failed, "Re-run with the current prompt" for a stale completed run. A fresh completed run shows no button, even though the service would accept it, so a manager doesn't burn spend on a result that is already current. It uses `ArrowClockwise` and `cursor-pointer`.

- **On click:** a `useOptimistic` override flips this eval's pill to "Queued" and its meter to Absent, in both the sheet and the tile. It then calls the action.
- **On error:** it rolls back and shows the error message inline under the button.
- **On success:** `router.refresh()` reconciles.

The tile and the sheet share the override through `EvalOptimisticRunProvider`, a small client context wrapping the band and sheet that is keyed by eval. With no provider, both render the server state. The page doesn't poll: a refresh or revisit shows the new result, and the sheet says "Refresh to see the new result".

## Replacing 09b prompt-score displays

09b prompt scoring is being removed, and the `ai_collaboration` eval is its successor on every company surface. A1 removes the score from display and, where the slot is worth keeping, puts the eval there.

| Surface | Today | After A1 |
|---|---|---|
| Working with AI card pill (`assessment-working-with-ai-section.tsx`) | `promptQualityMean` of `WORKBENCH_PROMPT_SCORE_MAX`, or "N prompts" before scoring | Always "N prompts", from 09a `metrics.promptCount` (counted from `prompt_submitted` events) |
| Working with AI sheet | "Prompt quality" block (`PromptDimensionBars`) and "Prompts at either end" (`PromptExtremeCard`) | Both removed. In their place one line: "AI collaboration eval: Level 3 · Competent" (or its status pill), linking to `?section=evals&eval=ai_collaboration`. The habits grid and capture facts stay |
| Signals tab (`src/shared-components/workbench-metrics-panel.tsx`) | "Prompt quality" tile | Removed |
| Prompts tab (`src/shared-components/workbench-prompt-timeline.tsx`) | `PromptScoreChip` per prompt, with a dimensions popover and rationale | Removed. The timeline is shared with the candidate's own progress page (`dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress.tsx`), which loses the chip too; that is intended |
| Person page "AI workflow" KPI tile (`candidate-person-kpi-strip.tsx`) | Prompt mean, "weakest: …" | "Level 3 · Competent" for a completed `ai_collaboration` run, detail "advisory · model-judged"; otherwise the run's pill label ("Not assessable", "Queued", …); "Not collected" before submission |
| Person page "How they worked" (`candidate-working-summary.tsx`) | `PromptDimensionBars` | Removed. The eval chips above carry the evals; the behavior line and reasoning narrative stay |
| Copilot `get_assessment_overview` and `list_prompts` (`build-assessment-tools.ts`) | `promptQualityMean` in `workbenchMetrics`; `qualityScore` and rationale on each prompt; "advisory quality score" in the tool description | The fields are stripped from the tool output types and the description is reworded. `get_eval_results` is the AI read |

- **Dead code.** After these removals, delete any display helper left with no caller: `PromptDimensionBars`, `computePromptDimensionMeans`, `describePromptDimensions`, `pickPromptExtremes`, `PromptExtremeCard`, `PromptScoreChip` and `PROMPT_QUALITY_DIMENSION_LABELS`. Grep each before deleting; anything the scoring job still imports stays.
- **Out of scope** (the 09b rip-out): `score-workbench-session-prompts.ts`, the `assessment_prompt` score columns, `promptQualityMean` in the 09a rollup and its disclosure plumbing, and `WORKBENCH_PROMPT_SCORE_MAX` if the rollup still uses it.
- **The KPI tile's data.** `CandidateAssessmentReads.evals` (below) already loads the eval board for submitted and completed assessments, so the tile reads the `ai_collaboration` entry from it. No extra query.

## Person page chips

`candidate-current-assessment.tsx` gains `CandidateEvalChips` under `DeliveryLine`. It shows one chip per visible eval, in catalog order:

- a completed eval: "Code quality · 3" beside a mini `EvalLevelMeter`;
- any other status: the status label.

Details:

- It adds the prefix "Advisory" and never sums or averages.
- `CandidateAssessmentReads` gains `evals: Promise<AssessmentEvalBoard> | null`. `readsFor` in `candidate-person-panel.tsx` sets it only for submitted or completed assessments.
- The chips link to the answer board with `?section=evals&eval=<key>`, through `buildOrgAssessmentEvalRoute({ slug, assessmentId, eval })`, added to `build-org-route.ts`.
- `ReviewBlock` (the human mean) stays below, unchanged.

## Copilot tool

- **Tool:** `CopilotToolName.GetEvalResults = "get_eval_results"`, registered in `buildAssessmentTools` next to `GetHumanReview` / `GetReasoningGraph`, through `defineTool` and `requireScope`.
- **Input:** `getEvalResultsInputSchema = copilotAssessmentInputSchema.extend({ eval: z.enum(AssessmentEval).nullable() })`. A null `eval` returns every visible eval.
- **Output:** `CopilotEvalResults { headSha, advisory: string, evals: CopilotEvalResult[] }`. Each `CopilotEvalResult` holds:
  - `eval`, `label`, `status`, `level`, `levelLabel`, `summary`, `promptVersion`, `isPromptStale`;
  - `dimensions: { key, label, level, rationale, citationKeys }[]`, `strengths`, `concerns`.
  - Code citations are flattened to `path:hunkHeader` strings; evidence keys pass through as-is, so the model uses `resolve_evidence` for detail.
  - The object types are named in `src/lib/types/assessment-evals.ts`.
  - If the assessment isn't collected, the tool returns `{ message }`, as `GetHumanReview` does.
- **Map entries:** `COPILOT_TOOL_LABELS` ("Reading eval results"), the effect map (`CopilotToolEffect.Read`) and `COPILOT_TOOL_ENTITY_ARG` (`CopilotEntityKind.Assessment`).
- **System prompt:** the advisory rule in `build-copilot-messages.ts` drops its prompt-score wording and adds: "Eval levels are advisory model outputs; quote them per eval and never combine them."

## Loader and types

`src/server/services/assessment-evals/load-assessment-evals.ts` exports `loadAssessmentEvals({ organizationId, actorUserId, assessmentId, database = dbRead })`:

1. `assertOrganizationMember`, then `findAssessmentForOrganization`. `load-assessment.ts` doesn't select `evals` today; the loader reads it itself.
2. Compute `visible = listVisibleAssessmentEvals(assessment.evals)`.
3. If the status isn't `submitted` or `completed`, or `submissionHeadSha` is null, return `{ headSha: null, evals: visible.map(notCollected) }`.
4. Select runs `where assessmentId and headSha = submissionHeadSha`. The unique key means at most one row per eval.
5. Merge in catalog order with `listAssessmentEvalTiles({ visible, runs })`, a pure helper that yields a view for every visible eval (a "not run" view when there is no row) and ignores runs for evals that aren't visible.
6. For a `completed` or `running` `ai_collaboration` run, count its `session`-scope digest rows at the run's `attempt`.
7. Resolve every citation in one pass: collect the keys, call `resolveAssessmentEvidence` once, and build code, commit and PR hrefs from `repository.htmlUrl`.

Types in `src/lib/types/assessment-evals.ts`:

- `LoadAssessmentEvalsInput`, `AssessmentEvalBoard { headSha, evals }`;
- `AssessmentEvalView`, discriminated on `status`. Only `completed` carries `level`, `dimensions`, `strengths` and `concerns`; `citation_failed` and `failed` carry `error`; `skipped` and `not_assessable` carry `reason`. Every view carries `attempt`, `modelId`, `promptVersion`, `startedAt` and `completedAt`, and the code-quality extras (`baseSha`, `wasTruncated`, `unreviewedPaths`) or the AI-collaboration `judgedSessionCount` where they apply;
- `AssessmentEvalDimensionView`, `AssessmentEvalClaimView`, `AssessmentEvalCitationView`;
- `CopilotEvalResults` and `CopilotEvalResult`.

`assessment-detail-panel.tsx` adds `loadAssessmentEvals(scope)` to the promises it passes to `AssessmentDetailBody`.

## Schema changes

None. A1 reads R1–R3's tables and T1–T4's columns, and writes only through R1's re-run service.

## Files added / changed

| File | Change |
|---|---|
| `src/shadcn-components/chart.tsx`, `package.json` | `bunx shadcn@latest add chart` (adds `recharts`) |
| `src/lib/enums/assessments.ts` | `AssessmentDetailSection.Evals` |
| `src/lib/enums/assessment-evals.ts` | `EvalMeterSegmentTone`, `EvalCitationKind` |
| `src/lib/enums/copilot.ts` | `CopilotToolName.GetEvalResults` |
| `src/lib/constants/assessments.ts` | `Evals` label, `ASSESSMENT_EVAL_PARAM`, timed window labels |
| `src/lib/constants/assessment-evals.ts` | `ASSESSMENT_EVAL_LEVEL_LABELS`, `ASSESSMENT_EVAL_RUN_STATUS_NOTES`, `ASSESSMENT_EVAL_ADVISORY_COPY`, `ASSESSMENT_EVAL_PROMPT_VERSIONS`, `ASSESSMENT_EVAL_MILESTONE_LABELS`; engineering-process catalog description without "time management" |
| `src/lib/constants/copilot.ts` | Label, effect, entity-arg entries |
| `src/lib/constants/workbench.ts` | Drop `PROMPT_QUALITY_DIMENSION_LABELS` if unused |
| `src/lib/schemas.ts` | `rerunAssessmentEvalSchema`, `getEvalResultsInputSchema` |
| `src/lib/types/assessment-evals.ts` | View, board, citation and copilot types |
| `src/lib/types/assessments.ts`, `src/lib/types/candidates.ts` | `AssessmentTimeWindow` fields; `CandidateAssessmentReads.evals` |
| `src/lib/types/copilot.ts` | Prompt-score fields out of the overview and prompt outputs |
| `src/lib/helpers/assessment-evals/list-visible-assessment-evals.ts` | New, pure |
| `src/lib/helpers/assessment-evals/build-eval-meter-segments.ts` | New, pure |
| `src/lib/helpers/assessment-evals/to-eval-run-pill.ts` | New, pure |
| `src/lib/helpers/assessment-evals/is-eval-prompt-stale.ts` | New, pure |
| `src/lib/helpers/assessment-evals/build-eval-code-citation-href.ts` | New, pure |
| `src/lib/helpers/assessment-evals/list-assessment-eval-tiles.ts` | New, pure |
| `src/lib/helpers/assessments/build-assessment-time-window.ts` | Collect mark and after-deadline tail on T4's timed branch |
| `src/lib/helpers/routes/build-org-route.ts` | `buildOrgAssessmentEvalRoute` |
| `src/lib/helpers/workbench/compute-prompt-dimension-means.ts`, `describe-prompt-dimensions.ts`, `pick-prompt-extremes.ts` | Deleted if no caller remains |
| `src/lib/helpers/copilot/build-copilot-messages.ts` | Advisory rule wording |
| `src/server/services/assessment-activity/resolve-assessment-evidence.ts` | Moved from copilot helpers; eval key parser, PR and milestone lookups, `isPrompt` |
| `src/server/services/assessment-evals/load-assessment-evals.ts`, `request-eval-rerun.ts` | New |
| `src/server/services/copilot/build-assessment-tools.ts`, `helpers.ts` | `get_eval_results`; import the moved resolver; strip prompt scores from outputs |
| `src/app/org/[orgSlug]/actions.ts` | `rerunWorkspaceAssessmentEval` |
| `src/hooks/use-assessment-detail-url-state.ts` | `openEval`, `showEval` |
| `…/assessments/[assessmentId]/components/assessment-eval-band.tsx` | `AssessmentEvalBand`, `EvalTile` |
| `…/components/assessment-eval-detail.tsx`, `eval-citation-list.tsx` | Sheet body (server) |
| `…/components/eval-dimension-chart.tsx`, `rerun-eval-button.tsx`, `eval-optimistic-run-provider.tsx` | Client leaves |
| `…/components/assessment-section-sheet.tsx`, `assessment-detail-body.tsx`, `assessment-detail-panel.tsx` | Union panels, band, loader promise, skeleton row |
| `…/components/assessment-working-with-ai-section.tsx` | "N prompts" pill; prompt-quality blocks out; eval cross-link line |
| `src/shared-components/eval-level-meter.tsx`, `assessment-time-window-bar.tsx` | New meter; timed marks |
| `src/shared-components/workbench-metrics-panel.tsx`, `workbench-prompt-timeline.tsx` | Prompt-quality tile and score chip out |
| `src/shared-components/prompt-dimension-bars.tsx` | Deleted if no caller remains |
| `…/candidates/[candidateProfileId]/components/candidate-eval-chips.tsx`, `candidate-current-assessment.tsx`, `candidate-person-panel.tsx` | Chips and read |
| `…/candidates/[candidateProfileId]/components/candidate-person-kpi-strip.tsx`, `candidate-working-summary.tsx` | AI workflow tile from the eval; prompt bars out |
| `tests/unit/assessment-evals/*.test.ts`, `tests/unit/assessments/build-assessment-time-window.test.ts` | New and extended |

## Verification

**Unit tests** (Vitest, pure helpers only):

- `list-visible-assessment-evals`: runnability pinned but unavailable is dropped; an unpinned available eval is dropped; catalog order; the input isn't mutated.
- `build-eval-meter-segments`: levels 1–5 give 1–5 `Filled` segments, null gives all `Absent`, and nothing maps to a status tone.
- `to-eval-run-pill`: every status; stale versus current prompt on `completed` only; "Waiting for late activity" for `running` `ai_collaboration` and "Running" for the others.
- `build-eval-code-citation-href`: encodes path segments, returns null without a repository, and uses `headSha`, not the branch.
- `list-assessment-eval-tiles`: catalog order, a visible eval with no run, a run for a non-visible eval ignored, a live assessment.
- `build-assessment-time-window`: each degradation row, and that the overflow count comes from `afterDeadlineCommitCount`.
- `is-eval-prompt-stale`.
- Existing copilot and workbench tests updated for the stripped prompt-score fields.

**Check:** `bun run check`.

**Manual QA**, done by the user on their own stack with runs seeded through `bun run ops:run-evals --assessment <id>`:

1. A submitted workbench or own-harness assessment with all three evals: the band shows three tiles, and no runnability tile, although `assessment.evals` pins it. Open each sheet and check every citation kind's link: code, prompt, event, message, commit, PR and milestone.
2. A truncated code-quality run shows the unreviewed paths.
3. A local-environment assessment: AI collaboration shows "Not assessable" with the local-environment sentence.
4. An empty submission: every tile shows "Skipped" with its sentence.
5. Straight after collection, AI collaboration reads "Waiting for late activity".
6. Force a `failed` run. As an admin, Re-run flips to Queued at once, and after a refresh the result shows. As a member, the button is absent, and calling the action directly returns FORBIDDEN.
7. **No prompt score anywhere.** Check the Working with AI card and sheet, the Signals tab, the Prompts tab, the person page KPI strip and "How they worked", and the candidate's own progress page. None shows a prompt-quality number. The person page's AI workflow tile shows the eval level.
8. The person page chips link to the right sheet.
9. A timed assessment collected at time-up with late pushes shows the collect mark and the tail.
10. Copilot: "How did they do on code quality?" returns quoted levels, labelled advisory, with no combined figure. "Show me their prompts" returns no scores.
11. Dark mode and keyboard: tiles are focusable, the meter is announced, and the chart tooltip isn't needed to read any value.

## Open questions

- **"Not run" rows.** A collected assessment with visible evals but no rows (collected before R1, a lost event, or an eval toggled on later) offers no button in A1, because `rerunEvalRun` needs a row. R1's `ops:run-evals` backfills missing runs. Should the manager action also create them?
- **Stuck `running`.** A row whose function died without `onFailure` stays `running`. A1 only shows `startedAt`. An ops `--force` reset (R1 open question) or a "running for over an hour" hint could follow.
- **Polling.** Queued and running runs update only on refresh. `RefreshAtInstant` (T4) doesn't fit, because there is no known instant. A light poll could follow if users ask; AI collaboration's settle wait makes this the likeliest complaint.

## When R4b lands

Runnability is deferred with R4a/R4b. None of this is built in A1. When R4b appends `runnability` to `ASSESSMENT_EVALS_AVAILABLE`, the fourth tile, chip and copilot entry appear on their own; these pieces follow in R4b or a small A1 follow-up:

- **Grid:** add `xl:grid-cols-4` to the band and a fourth skeleton tile.
- **Sheet block:** `EvalRunnabilitySteps`, a table of the steps in R4b's `report` (kind, command, outcome `StatusLabel`, duration with a hand-built inline bar on a shared scale), and a tests line, "41 passed · 2 failed · 3 skipped", with status icons. Hide the block when `report` is absent. A fixed note: "Candidate code ran in an isolated sandbox. This is what happened there, not proof."
- **Citation kind `Log`:** a runnability `logRef` renders its command, exit code and a truncated `<pre>` excerpt from `report.logExcerpts` (at most 40 entries of 2,000 characters, per R4b).
- **Types:** `AssessmentEvalRunnabilityView { steps, tests }` on the completed runnability view.
- **Dimensions:** `ASSESSMENT_EVAL_PROMPT_VERSIONS` and the dimension lookup gain runnability's entries.
- **Re-run policy:** sandbox spend joins model spend in the manager-only reason.
