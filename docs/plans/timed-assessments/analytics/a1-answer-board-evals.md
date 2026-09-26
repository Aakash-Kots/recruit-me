# A1 — Eval results on the answer board

`feat(assessments): eval results on the answer board`

Series: [analytics README](README.md) · PR split: [07](../07-mvp-pr-split.md) · Eval design: [06](../06-evals.md)

## Context

R1 stores `assessment_eval_run` rows, but nothing shows them: 07 says "nothing is visible in the UI until A1". A1 is the first surface for eval results. It covers:

- the org assessment detail page (the answer board, `?section=` sheets and the evidence tabs below);
- a small strip on the person page;
- one copilot read tool.

The level/summary/dimensions/citations shape is the same for every eval, so R2, R3 and R4b show up here without further UI work. The only exception is runnability's step report, which A1 draws from R4b's documented shape.

What A1 must get right:

- **No aggregate.** Evals sit side by side. The human weighted mean in the Review card stays the only single number.
- **Advisory copy** on every surface that shows a level.
- **Every status is visible.** `pending`, `running`, `failed`, `citation_failed`, `skipped` and `not_assessable` are each shown, never dropped.
- **Company only.** No candidate loader reads `assessment_eval_run`.

## Depends on

- **R1 (hard).** It provides `assessment_eval_run`, the `AssessmentEval` / `AssessmentEvalRunStatus` enums, `assessment.evals`, the catalog in `src/lib/constants/assessment-evals.ts` (labels, dimensions, anchored descriptors, `*_PROMPT_VERSION`) and the re-run lifecycle service.
- **T4 (soft, timeline only).** T4 draws the timed window and loads `afterDeadlineCommitCount`, on top of T1–T3's fields (`format`, `startedAt`, `collection_reason`, `assessment_commit.after_deadline`). A1 adds two marks to that bar. If T4 hasn't merged, the timeline section waits for a follow-up; nothing else in A1 blocks on track T.
- **R3 (soft).** It defines milestone evidence keys. Until R3 lands, those keys render as raw text (see Citations).
- **R4b (soft).** It fills `report`. The runnability sheet renders `report` when present and hides the steps block when it isn't.

## Reconciliation with what shipped (read before coding)

- **The board is 2×2 because of four sections.** `listAssessmentDetailSections` returns Delivered, Approach?, WorkingWithAi? and Review?, and `assessment-detail-body.tsx` lays them out in `grid gap-4 lg:grid-cols-2`. A fifth card would leave an orphan cell, so evals get their own band instead (see Layout).
- **Sheets are keyed by section only.** `assessment-section-sheet.tsx` opens the panel whose `section` equals `?section=`. `use-assessment-detail-url-state.ts` knows `section` and `tab` and nothing else, so evals need a second key.
- **The evidence resolver lives in copilot.** `resolveAssessmentEvidence` (`src/server/services/copilot/helpers.ts`) turns `E:`, `M:` and `C:` keys into summaries. The eval loader needs the same resolution, so A1 moves it to a shared service instead of copying it.
- **No chart component or `recharts` is installed.** `components.json` is New York + phosphor with rsc on.
- **The chart tokens are a green ramp** (light `#9be9a8` → `#0e4429`, dark `#0e4429` → `#aff5b4`). The palette validator (`--ordinal`) fails the light end in both modes: 1.40:1 on the light surface and 1.56:1 on the dark card. Only `chart-2..5` pass, so there are four usable steps for five levels. This drives the colour decision below.
- **The Review card** shows `overallWeightedMean.toFixed(2)` out of `ASSESSMENT_HUMAN_REVIEW_MAX_SCORE`. A1 doesn't touch it.
- **Retries today are not optimistic.** `retry-provisioning-button.tsx` waits for the action and then calls `router.refresh()`. A1 follows the optimistic rule in `code-style.md` instead.

## Layout

**Decision: an eval scorecard band above the unchanged 2×2 board.** It has one tile per pinned eval, in catalog order. Clicking a tile opens `?section=evals&eval=<key>`.

```text
┌ Assessment header ───────────────────────────────────────────────────────────┐
├ EVALS  Advisory · model-judged, every claim cited · the human review decides ┤
│ ┌ Code quality ─────┐ ┌ AI collaboration ─┐ ┌ Eng. process ─────┐ ┌ Runs? ───┐ │
│ │ ▰▰▰▱▱  Level 3    │ │ Not assessable    │ │ ▰▰▰▰▱  Level 4    │ │ ⧗ Queued │ │
│ │ Competent         │ │ Local environment │ │ Strong            │ │          │ │
│ │ Clear modules, …  │ │                   │ │ Small, well-told… │ │          │ │
│ │ [Older prompt]    │ │                   │ │                   │ │          │ │
│ └───────────────────┘ └───────────────────┘ └───────────────────┘ └──────────┘ │
├──────────────────────────────────────┬───────────────────────────────────────┤
│ Delivered   (time window bar)        │ Approach                              │
├──────────────────────────────────────┼───────────────────────────────────────┤
│ Working with AI                      │ Review   3.40 of 5  (human)           │
├──────────────────────────────────────┴───────────────────────────────────────┤
│ Evidence  [Transcripts | Prompts | Terminal | Brief | Signals]               │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Why a band.** Evals answer a different question from the four sections: "what a model judged" rather than "what happened". A row of equal tiles reads as side by side, not as parts of a whole, and the 2×2 stays intact.
- **Grid:** `grid gap-3 sm:grid-cols-2 xl:grid-cols-4`. With one to three pinned evals the tiles keep the same width and the band leaves empty space; nothing is stretched to fill it.
- **Visibility** depends on the assessment status and on `assessment.evals`:

| Situation | Band |
|---|---|
| `assessment.evals` is empty (every toggle off, or issued before R1) | Not rendered. This is the **empty** state; the page matches today's. |
| Live (`accepted`, `ready`, `in_progress`) | One muted line: "Evals run when work is collected: Code quality · …" |
| `submitted` / `completed` | Tiles |
| `cancelled` / `expired` | Not rendered |

- **The Review card is not moved into the band.** The human number stays in its own card with its purple/amber pill, visually separate from model levels.
- **Loading.** The band streams inside the existing `Suspense`. The skeleton `AssessmentDetailBodySkeleton` gains a four-tile row above its card grid, so the page doesn't jump.

## Levels and colour

**Descriptors.** The band needs one short word per level that reads the same for every eval (README rule). A1 adds `ASSESSMENT_EVAL_LEVEL_LABELS` to R1's catalog file:

| Level | Label |
|---|---|
| 1 | Little evidence |
| 2 | Developing |
| 3 | Competent |
| 4 | Strong |
| 5 | Exemplary |

R1's anchored per-eval and per-dimension descriptors stay the detailed text. They appear in the sheet's tooltips and in the dimension list. The tile shows "Level 3 · Competent", never a bare number.

**Colour: levels are not hue-coded.** Level is carried by position (a five-segment meter), the numeral and the label. Colour is fixed:

| Meter segment (`EvalMeterSegmentTone`) | Token | When |
|---|---|---|
| `Filled` | `bg-chart-4` | segment index ≤ level |
| `Track` | `bg-chart-1` | segment index > level |
| `Absent` | `bg-muted` (dashed outline) | no level: pending, running, failed, skipped, not assessable |

Why:

- **A five-step ramp doesn't validate.** Only four steps pass on either surface. Colour-coding levels 1–5 would make level 1 invisible in light mode, or force two levels to share a colour.
- **The meter form needs only one colour.** The fill is one ramp step and the track is a lighter step of the same ramp.
- **Status colours are reserved.** Levels never use `StatusTone` red/amber/green. "Level 1 = red" would read as a run failure, and red/amber/green already mean run state on the same tile.
- **`Absent` is not `Track`.** A missing result must never look like a low level.

The mapping is a pure helper, `buildEvalMeterSegments(level: number | null) → EvalMeterSegmentTone[]`, and it is unit tested.

## Run status on tiles and sheets

`toEvalRunPill({ status, promptVersion, currentPromptVersion }) → AssessmentSectionPill | null` reuses the existing pill/`StatusLabel`, which always pairs an icon with a label:

| Status | Pill | Tile body | Sheet |
|---|---|---|---|
| `pending` | Gray, hourglass, "Queued" | Absent meter | "Queued. Results appear here when the run finishes." |
| `running` | Gray, hourglass, "Running" | Absent meter | Same, with `startedAt` |
| `completed` | none | Meter, level label, summary (line-clamp 2) | Full result |
| `completed`, stale prompt | Amber, "Older prompt" | As completed | Full result, a stale note and Re-run |
| `citation_failed` | Amber, "Citations incomplete" | Absent meter, "No verified result" | `error` (which dimensions went uncited), a caution banner and Re-run. R1 stores no level, dimensions or claims for this status |
| `failed` | Red, "Failed" | Absent meter, "No result stored" | `error` (first line, muted) and Re-run |
| `skipped` | Gray, "Skipped" | Reason | Reason |
| `not_assessable` | Gray, "Not assessable" | Reason, e.g. "Local environment" | Reason and what would have been needed |
| no row yet | Gray, "Not run" | Absent meter | "This eval has not run for this submission." |

- **Stale prompt:** `isEvalPromptStale({ eval, promptVersion })` compares against the catalog's current `*_PROMPT_VERSION`.
- **The reason** for `skipped` and `not_assessable` comes from the run's `summary`, which R1's eligibility writes. If it is null, the fallback is `ASSESSMENT_EVAL_RUN_STATUS_NOTES[status]`.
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

1. **Header line:** "Advisory. A model judged this from the submission at `abc1234`; every claim below is cited. The human review decides." It includes the prompt version, model id and `completedAt`, muted.
2. **Level:** the meter, "Level N · label", the eval's anchored descriptor for N, and the summary.
3. **Dimensions:** `EvalDimensionChart` above a list of dimensions, each with its label, level, anchored descriptor, rationale and citations.
4. **Strengths** and **Concerns:** two lists. Each item shows its text followed by `EvalCitationList`.
5. **Eval-specific block:**
   - **`code_quality`:** if `wasTruncated`, a note: "The diff exceeded the review budget. These paths were not read:". Below it, `unreviewedPaths` sits inside `SectionDisclosure`, with each path linking to its blob.
   - **`ai_collaboration`:** telemetry citations get a jump link into the Prompts tab. Nothing else is extra.
   - **`engineering_process`:** commit citations link to `/commit/<sha>`. When T3 fields exist, a line such as "Collected at time-up · 2 commits after time-up not evaluated".
   - **`runnability`:** `EvalRunnabilitySteps` and a tests line (see Charts). A fixed note: "Candidate code ran in an isolated sandbox. This is what happened there, not proof."
6. **Re-run** (managers only; see Re-run).

## Citations

`AssessmentEvalCitationView` is a discriminated union on `kind`. It is resolved on the server by the loader, so the sheet does no lookups.

| `kind` | Source | Renders |
|---|---|---|
| `Code` | `{ path, hunkHeader, quote }` | Path linked to `buildEvalCodeCitationHref({ repositoryHtmlUrl, headSha, path })`, i.e. `{htmlUrl}/blob/{headSha}/{path}`, plus the hunk header and a `<pre>` quote |
| `Prompt` | `E:` key whose event is a prompt | Prompt excerpt plus `EvidenceLink` to Prompts, anchor `prompt-<eventId>` |
| `Event` | other `E:` keys | Resolved summary ("`kind` event at time") |
| `Message` | `M:` keys | Transcript snippet plus `EvidenceLink` to Transcripts (no per-message anchor exists) |
| `Commit` | `C:` keys | "abc1234 · first line" linked to `/commit/<sha>` |
| `Log` | runnability `logRef` | Command, exit code, truncated output excerpt in `<pre>` |
| `Unresolved` | a key the resolver didn't find, or milestone keys before R3 | Raw key, muted, "not found" |

- **Unresolved keys are shown, never dropped.** A reviewer can see a claim lost its evidence.
- **Links without a repository.** When `repository` is null, `buildEvalCodeCitationHref` returns null and the path renders as plain text.
- **Log excerpts.** The loader reads them from what R4b persists. If R4b stores only `logRef`, the row shows the command and outcome from `report.steps`. This is flagged under Open questions.

**Shared resolver.** `resolveAssessmentEvidence` moves from `src/server/services/copilot/helpers.ts` to `src/server/services/assessment-activity/resolve-assessment-evidence.ts`. Copilot's `resolve_evidence` tool and the eval loader both import it from there. Its only change is a new `isPrompt` flag on each resolution, so prompt events get the Prompts anchor.

## Charts

**Install.** The implementer runs `bunx shadcn@latest add chart` in the PR. This adds `src/shadcn-components/chart.tsx` and the `recharts` dependency. Recharts renders on the client, so:

- every Recharts component is a `"use client"` leaf that receives plain serialisable props;
- the sheet, band and loader stay server-rendered;
- no chart imports `src/server/`.

| View | Form | Why |
|---|---|---|
| Tile | Hand-built `EvalLevelMeter` (5 segments, server-rendered, `role="meter"`, `aria-valuenow/min/max`) | A single value against a fixed scale is a meter, not a chart. Four tiles need no client JS. |
| Sheet dimensions | Recharts horizontal `BarChart` (`layout="vertical"`), X domain fixed `[0, 5]`, ticks 1–5, hairline integer gridlines, `Bar fill=var(--color-chart-4)`, `background` track `chart-1`, `radius={4}`, 2px bar gap, `accessibilityLayer` | Bars match `PromptDimensionBars` / `ScoreBarList` in the neighbouring sheet. The fixed domain keeps level 1 visible at 20%. The tooltip shows the anchored descriptor. The dimension list below is the table twin. |
| Runnability | `EvalRunnabilitySteps`: a table (kind, command, outcome `StatusLabel`, duration with a hand-built inline bar on a shared scale). Tests: "41 passed · 2 failed · 3 skipped" with status icons. | Outcome is a status, so it wears status tones with an icon and label. Three to six rows read better as a table than a chart that would duplicate it. |
| Timeline | Extend the hand-built `AssessmentTimeWindowBar` | Existing visual; the README says keep it. |

- **No radar chart**, across either dimensions or evals. A filled shape implies a total.
- **No chart plots more than one eval**, so nothing invites averaging.
- **Dark mode** reads the dark `--chart-*` steps, which the validator passed for chart-2..5.

## Timed session timeline

**Ownership.** T4 owns the timed window itself: the start at `startedAt`, the "Started" / "Time limit" labels, the `describeDelivery` copy, and `afterDeadlineCommitCount` on `AssessmentBusinessDetail`. A1 adds only two marks on top of T4's bar: the collect mark and the after-deadline tail. If T4 hasn't merged when A1 is built, A1 skips this section and it ships as a small follow-up after T4.

A1 extends `buildAssessmentTimeWindow` and `AssessmentTimeWindowBar` in the Delivered card for `format = timed`:

```text
Started 14:02                                   Time limit 15:32 (90 min)
├████████████████████████████████████▌─────────┤▒▒▒
                                     ▲ Collected 15:18 · 14 min early
                                                   ▒ 2 commits after time-up · not evaluated
```

- **Window (T4's):** runs from the `startedAt` milestone to `dueAt`, labelled "Started" and "Time limit". A1 doesn't change it.
- **Collect mark:** at `submittedAt`, a `bg-foreground` tick; `AssessmentTimeWindowBar` builds its label from `collectionReason`.
- **Overflow tail:** a hatched `bg-muted` segment past the limit, with a count label. It is drawn only when commits are flagged `after_deadline`, and its width is fixed. It is positioned by flag, never by author timestamps.
- **Types:** `AssessmentTimeWindow` gains `collectedFraction: number | null`, `collectionReason: AssessmentCollectionReason | null` and `afterDeadlineCommitCount: number`. The count is read from T4's `AssessmentBusinessDetail.afterDeadlineCommitCount`, not queried again.

**Degradation.** The builder is pure and tests cover each row.

| Available | Renders |
|---|---|
| No T4 | Today's bar; the marks wait for the follow-up |
| T4 without a `collectionReason` (older rows) | T4's window and a neutral "Collected 15:18" mark. The reason is never inferred from timing. |
| T3 | Collect label "Collected at time-up", or "Submitted · N min early" |
| T3 plus flagged commits | Overflow tail with its count |

07 gives T4 the same builder change. Whichever PR lands first owns it, and T4's doc should drop it if A1 took it.

## Re-run

**Service:** `src/server/services/assessment-evals/request-eval-rerun.ts` exports `requestAssessmentEvalRerun({ organizationId, actorUserId, assessmentId, eval, database })`.

1. `assertOrganizationRole({ allowedRoles: ORGANIZATION_MANAGER_ROLES })`. Re-runs cost model and sandbox spend, so members can read but can't re-run.
2. `findAssessmentForOrganization`. The service throws `AssessmentNotFoundError` for other orgs' ids.
3. Load the latest run for `(assessmentId, eval, submissionHeadSha)`. If the run is not `failed`, `citation_failed` or stale-prompt `completed`, throw `AssessmentEvalNotRerunnableError` (new, in `src/lib/errors/assessment-evals.ts`). This keeps pending, running, skipped and `not_assessable` runs from being re-run.
4. Call R1's re-run lifecycle service, which resets the run to pending, bumps `attempt`, clears the result and sends `ASSESSMENT_EVAL_RUN_REQUESTED`.
5. Return `AssessmentEvalRerunResult { runId, attempt }`.

This is policy plus orchestration, not a wrapper: R1's service is org-agnostic ops code.

**Action:** `rerunWorkspaceAssessmentEval` in `src/app/org/[orgSlug]/actions.ts`, using `createAuthenticatedAction` with `rerunAssessmentEvalSchema = { organizationId, assessmentId, eval: z.enum(AssessmentEval) }` in `src/lib/schemas.ts`.

**UI:** `RerunEvalButton` (client) is rendered only when `isManager` and the status allows it. It uses `ArrowClockwise` and `cursor-pointer`.

- **On click:** a `useOptimistic` override flips this eval's pill to "Queued" and its meter to Absent, in both the sheet and the tile. It then calls the action.
- **On error:** it rolls back and shows the error message inline under the button.
- **On success:** `router.refresh()` reconciles.

The tile and the sheet share the override through `EvalOptimisticRunProvider`, a small client context wrapping the band and sheet that is keyed by eval. With no provider, both render the server state. The page doesn't poll: a refresh or revisit shows the new result, and the sheet says "Refresh to see the new result".

## Person page chips

`candidate-current-assessment.tsx` gains `CandidateEvalChips` under `DeliveryLine`. It shows one chip per pinned eval, in catalog order:

- a completed eval: "Code quality · 3" beside a mini `EvalLevelMeter`;
- any other status: the status label.

Details:

- It adds the prefix "Advisory" and never sums or averages.
- `CandidateAssessmentReads` gains `evals: Promise<AssessmentEvalBoard> | null`. `readsFor` in `candidate-person-panel.tsx` sets it only for submitted or completed assessments.
- The chips link to the answer board with `?section=evals&eval=<key>`, through `buildOrgAssessmentRoute` plus the params.
- `ReviewBlock` (the human mean) stays below, unchanged.

## Copilot tool

- **Tool:** `CopilotToolName.GetEvalResults = "get_eval_results"`, registered in `buildAssessmentTools` next to `GetHumanReview` / `GetReasoningGraph`, through `defineTool` and `requireScope`.
- **Input:** `getEvalResultsInputSchema = copilotAssessmentInputSchema.extend({ eval: z.enum(AssessmentEval).nullable() })`. A null `eval` returns every pinned eval.
- **Output:** `CopilotEvalResults { headSha, advisory: string, evals: CopilotEvalResult[] }`. Each `CopilotEvalResult` holds `{ eval, label, status, level, levelLabel, summary, promptVersion, isPromptStale, dimensions: {key, label, level, rationale, citationKeys}[], strengths, concerns }`, where citations are keys only, so the model uses `resolve_evidence` for detail.
  - The object types are named in `src/lib/types/assessment-evals.ts`.
  - If the assessment isn't collected, the tool returns `{ message }`, as `GetHumanReview` does.
- **Map entries:** `COPILOT_TOOL_LABELS` ("Reading eval results"), the effect map (`CopilotToolEffect.Read`) and `COPILOT_TOOL_ENTITY_ARG` (`CopilotEntityKind.Assessment`).
- **System prompt:** rule 11 in `build-copilot-messages.ts` adds eval levels to its advisory sentence and forbids combining them: "Eval levels are advisory model outputs; quote them per eval and never combine them."

## Loader and types

`src/server/services/assessment-evals/load-assessment-evals.ts` exports `loadAssessmentEvals({ organizationId, actorUserId, assessmentId, database = dbRead })`:

1. `assertOrganizationMember`, then `findAssessmentForOrganization`.
2. If the status isn't `submitted` or `completed`, or `submissionHeadSha` is null, return `{ headSha: null, evals: pinned.map(notCollected) }`.
3. Select runs `where assessmentId and headSha = submissionHeadSha`. The unique key plus the "latest attempt kept" rule means at most one row per eval.
4. Merge in catalog order with `listAssessmentEvalTiles({ pinned, runs })`, a pure helper that yields a view for every pinned eval (a "not run" view when there is no row) and ignores runs for unpinned evals.
5. Resolve every citation in one pass: collect the keys, call `resolveAssessmentEvidence` once, and build code hrefs from `repository.htmlUrl`.

Types in `src/lib/types/assessment-evals.ts`: `LoadAssessmentEvalsInput`, `AssessmentEvalBoard { headSha, evals }`, `AssessmentEvalView` (discriminated on `status`; only `completed` carries `level`, `dimensions`, `strengths` and `concerns`; `citation_failed` carries `error`, as R1 stores it), `AssessmentEvalDimensionView`, `AssessmentEvalClaimView`, `AssessmentEvalCitationView`, `AssessmentEvalRunnabilityView { steps: AssessmentEvalRunStepView[], tests }`, `AssessmentEvalRerunResult`, `CopilotEvalResults` and `CopilotEvalResult`.

`assessment-detail-panel.tsx` adds `loadAssessmentEvals(scope)` to the promises it passes to `AssessmentDetailBody`.

## Schema changes

None. A1 reads R1's tables and T1–T3's columns, and writes only through R1's re-run service.

## Files added / changed

| File | Change |
|---|---|
| `src/shadcn-components/chart.tsx`, `package.json` | `bunx shadcn@latest add chart` (adds `recharts`) |
| `src/lib/enums/assessments.ts` | `AssessmentDetailSection.Evals` |
| `src/lib/enums/assessment-evals.ts` | `EvalMeterSegmentTone` |
| `src/lib/enums/copilot.ts` | `CopilotToolName.GetEvalResults` |
| `src/lib/constants/assessments.ts` | `Evals` label, `ASSESSMENT_EVAL_PARAM`, timed window labels |
| `src/lib/constants/assessment-evals.ts` | `ASSESSMENT_EVAL_LEVEL_LABELS`, `ASSESSMENT_EVAL_RUN_STATUS_NOTES`, `ASSESSMENT_EVAL_ADVISORY_COPY` |
| `src/lib/constants/copilot.ts` | Label, effect, entity-arg entries |
| `src/lib/schemas.ts` | `rerunAssessmentEvalSchema`, `getEvalResultsInputSchema` |
| `src/lib/types/assessment-evals.ts` | View, board, citation, runnability and copilot types |
| `src/lib/types/assessments.ts`, `src/lib/types/candidates.ts` | `AssessmentTimeWindow` fields; `CandidateAssessmentReads.evals` |
| `src/lib/errors/assessment-evals.ts` | `AssessmentEvalNotRerunnableError` |
| `src/lib/helpers/assessment-evals/build-eval-meter-segments.ts` | New, pure |
| `src/lib/helpers/assessment-evals/to-eval-run-pill.ts` | New, pure |
| `src/lib/helpers/assessment-evals/is-eval-prompt-stale.ts` | New, pure |
| `src/lib/helpers/assessment-evals/build-eval-code-citation-href.ts` | New, pure |
| `src/lib/helpers/assessment-evals/list-assessment-eval-tiles.ts` | New, pure |
| `src/lib/helpers/assessments/build-assessment-time-window.ts` | Collect mark and after-deadline tail on T4's timed branch |
| `src/server/services/assessment-activity/resolve-assessment-evidence.ts` | Moved from copilot helpers |
| `src/server/services/assessment-evals/load-assessment-evals.ts`, `request-eval-rerun.ts` | New |
| `src/server/services/copilot/build-assessment-tools.ts`, `helpers.ts` | `get_eval_results`; import the moved resolver |
| `src/lib/helpers/copilot/build-copilot-messages.ts` | Rule 11 wording |
| `src/app/org/[orgSlug]/actions.ts` | `rerunWorkspaceAssessmentEval` |
| `src/hooks/use-assessment-detail-url-state.ts` | `openEval`, `showEval` |
| `…/assessments/[assessmentId]/components/assessment-eval-band.tsx` | `AssessmentEvalBand`, `EvalTile` |
| `…/components/assessment-eval-detail.tsx`, `eval-citation-list.tsx`, `eval-runnability-steps.tsx` | Sheet body (server) |
| `…/components/eval-dimension-chart.tsx`, `rerun-eval-button.tsx`, `eval-optimistic-run-provider.tsx` | Client leaves |
| `…/components/assessment-section-sheet.tsx`, `assessment-detail-body.tsx`, `assessment-detail-panel.tsx` | Union panels, band, loader promise, skeleton row |
| `src/shared-components/eval-level-meter.tsx`, `assessment-time-window-bar.tsx` | New meter; timed marks |
| `…/candidates/[candidateProfileId]/components/candidate-eval-chips.tsx`, `candidate-current-assessment.tsx`, `candidate-person-panel.tsx` | Chips and read |
| `tests/unit/assessment-evals/*.test.ts`, `tests/unit/assessments/build-assessment-time-window.test.ts` | New and extended |

## Verification

**Unit tests** (Vitest, pure helpers only):

- `build-eval-meter-segments`: levels 1–5 give 1–5 `Filled` segments, null gives all `Absent`, and nothing maps to a status tone.
- `to-eval-run-pill`: every status, plus stale versus current prompt.
- `build-eval-code-citation-href`: encodes path segments, returns null without a repository, and uses `headSha`, not the branch.
- `list-assessment-eval-tiles`: catalog order, a pinned eval with no run, an unpinned run ignored, a live assessment.
- `build-assessment-time-window`: the four degradation rows, and that the overflow count comes from flags.
- `is-eval-prompt-stale`.

**Check:** `bun run check`.

**Manual QA**, done by the user on their own stack with runs seeded through `ops:run-evals`:

1. A submitted assessment with all four evals: the band, each sheet, every citation kind's link, and a truncated code_quality run.
2. A local-environment assessment: AI collaboration shows "Not assessable" with its reason.
3. An empty submission: every tile shows "Skipped".
4. Force a `failed` run. As an admin, Re-run flips to Queued at once, and after a refresh the result shows. As a member, the button is absent, and calling the action directly returns FORBIDDEN.
5. The person page chips link to the right sheet.
6. Copilot: "How did they do on code quality?" returns quoted levels, labelled advisory, with no combined figure.
7. Dark mode and keyboard: tiles are focusable, the meter is announced, and the chart tooltip isn't needed to read any value.

## Open questions

- **Ordinal colour for A2/A3** is settled: both keep position encoding in one hue (A2's dot strips, A3's meter matrix), so no fifth passing step is needed.
- **Log excerpts** are settled by R4b: `report.logExcerpts`, at most 40 entries of 2,000 characters each.
- **Milestone evidence keys** are defined by R3. A1 renders them as `Unresolved` until the shared resolver learns them.
- **"Not run" rows.** A collected assessment with pinned evals but no rows (collected before R1, a lost event, or an eval added later) offers no button in A1. R1's `ops:run-evals` backfills missing runs. Should the Re-run action also create them?
- **Polling.** Queued and running runs update only on refresh. `RefreshAtInstant` (T4) doesn't fit, because there is no known instant. A light poll could follow if users ask.
