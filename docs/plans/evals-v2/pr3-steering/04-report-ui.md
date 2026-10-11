# PR 3 · 04 — Report UI

Part of [PR 3](README.md). Checked against `main` at `266c4235`, after 03 merged (#211). The design is [eval-chain 08](../../eval-chain/08-incident-report-ui.md), with [05 → Ranking signal](../05-steering.md#ranking-signal) (rates on the tile) and [01 → "In calibration"](../01-foundation.md#in-calibration). `C/` below is `src/app/org/[orgSlug]/assessments/[assessmentId]/components/`.

**PR title:** `feat(evals): steering report UI`. No migration, no template rebuild.

The Steering report becomes a list of incidents. Each one shows what happened, the outcome per dimension, and what the candidate did, with a jump into the recording. The code, the prompts and the failure open in the evidence pane. Levels stay hidden while Steering is in calibration.

## What 03 already shipped

03 landed more UI than its doc planned. None of this is rebuilt here:

- **"In calibration" everywhere a level would show.** On the tile (`readEvalTile`, `C/eval-tile-grid.tsx:64`), the verdict (`C/eval-report-verdict.tsx`), each scorecard row (`DimensionRow`, `C/eval-report-scorecard.tsx:47`), the cohort cells (`src/shared-components/eval-cell-value.tsx`) and the run pill (`to-eval-run-pill.ts:52-59`).
- **Hidden levels never reach a component by accident.** `CalibratingEvalRunView` carries `level: null`. The stored levels live only in `AssessmentEvalView.calibrationLevels`, which the scorecard reads to tell "In calibration" from "Not enough evidence".
- **Null levels.** The radar, the scorecard, the cohort cells and the distributions handle a dimension with `level: null`. The old §8 is done.
- **The inspector's tabs** show a calibrating run's hidden overall level, labelled "Calibration only" (`C/eval-inspector.tsx:63`, `C/assessment-detail-panel.tsx:129-133`).
- **`X` and `M` citations.** `CITATION_KIND_ICONS` (`C/eval-evidence-chip.tsx`) has Incident → `Warning` and Moment → `FilmStrip`, `describeCitationChip` names them, and `C/eval-evidence-content.tsx` renders a heading, the kind's description and the time.
- **The upstream re-run.** `isUpstreamChanged` is on `AssessmentEvalRunMeta` (`types/assessment-evals.ts:708`), and `isEvalRerunOffered` offers a re-run on it (`is-eval-rerun-offered.ts`). Only the copy is left (§6).
- **The data.** `loadAssessmentEvals` loads each Steering run's incidents as `EvalIncidentView` (outcomes and `isNearDeadline` included), and `coverage` is on every completed view.

## Corrections to the earlier draft of this doc

1. **Five of the files eval-chain 08 edits don't exist.** `eval-report-observed-workflow.tsx`, the three `observed-workflow-*` components, `eval-report-recording.tsx`, `eval-report-moment-jump-provider.tsx` and `recording-moment-jump-button.tsx` all went with observed_workflow. The jump has to be built.
2. **Use the kind labels that exist.** `EVAL_INCIDENT_KIND_LABELS` (`src/lib/constants/eval-incidents.ts`) shipped in 03 as "Shipped issue", "Caught mistake", "Agent failure", "False success", "Test tampering" and "Large change", and the chips already read them. The draft's second wording ("Agent bug shipped", …) would put two names on one thing. Cards use the same labels, with `EVAL_INCIDENT_KIND_DESCRIPTIONS` underneath. Those are already plain and neutral, and the pane already shows them.
3. **The recording jump can't keep `?eval=`.** A detail sheet and the inspector never stack: `useAssessmentDetailUrlState`'s `buildHref` drops `eval` and `evidence` (`src/hooks/use-assessment-detail-url-state.ts:54-69`), and `useEvalReportUrlState` drops `section` and `at`. Both open with `pushState`, so the jump doesn't need to keep `?eval=`. Back from the recording returns to the report URL with its selected evidence intact.
4. **The recording entry doesn't see any eval run.** `buildRecordingEntry` (`C/assessment-detail-body.tsx:106-152`) takes `countedCommits` and `prompts`. Only `buildOutcomesEntry` gets `codeRun`. The Steering run has to be threaded from `C/assessment-detail-panel.tsx` (`:186`), through `AssessmentDetailBody`, into `buildRecordingEntry` (§4).
5. **Code issues still aren't on the view, but their authors are.** Steering's `coverage.issueAuthors` maps issue id → `EvalLineAuthor`.
   - Code's concerns are its first `CODE_REVIEW_OUTPUT_LIMITS.maxFindings` issues in order (`to-code-review-verdict.ts`, `toConcerns`), and issue ids are `I${index + 1}` (`order-code-eval-issues.ts:27`).
   - So the concern at judge position *p* (`EvalReportFinding.position`) is issue `I<p+1>`.
   - Candidate- and starter-written issues aren't incidents, so the line has to read `issueAuthors`, not the incident list.
6. **There's no per-eval Incidents tab to add.** The inspector's tabs are evals, J/K moves between them, and each tab is that eval's report. Raw data goes in a "Calibration only" disclosure inside the Steering report (§7). Per-dimension hidden levels show nowhere today. This is where they go.
7. **The view lacks what the disclosure and About need.** `AssessmentEvalRunMeta` has no `narrativePromptVersion`, `recordingPromptVersion`, `upstreamAttempts` or `sessionRecordId`, though the run row stores all four (`schema.ts:1823-1827`, 03's two version columns).
8. **Recording markers are inert spans.** `RecordingTimeline` (`src/shared-components/recording-player.tsx:241-296`) is one seek `<button>` with marker `<span>`s that have a `title`. An incident marker must be its own control, so the timeline gets a layer of marker buttons. `RecordingMarkerKind` (`src/lib/enums/assessment-recordings.ts:152`) is Commit, Prompt and Question.
9. **"Waiting for Code" has nothing to read.** A Steering run stays `Pending` until `areEvalUpstreamsSettled` lets it be requested (`list-requestable-eval-runs.ts:22`). But `ToEvalRunPillInput` (`types/assessment-evals.ts:1009`) is `{ eval, run }`, with no upstream state.
10. **Two tiles, not four.** `(detail)/loading.tsx`'s `EVAL_TILE_COUNT` (4) is stale, and the grid is `sm:grid-cols-2 xl:grid-cols-4`. `C/eval-report-skeleton.tsx:8`'s `DIMENSION_ROW_COUNT` (4) still suits Code, whose profile picks four or more of `CodeDimension`, but not Steering's three.
11. **The tour is still on replay.** `IS_REPLAYED_EVERY_VISIT = true` (`C/eval-review-tour-host.tsx:25-27`) is marked "Delete before merging". Its steps (`src/lib/constants/onboarding-tour.ts:158-215`) talk about levels and "concerns come first", which a calibrating Steering report doesn't have.
12. **The seed has no incidents, and stays that way.** `scripts/dev/seed-test-data.ts` seeds Steering's three dimensions, but no `rate`, no `coverage` and no `assessment_eval_incident` rows. Seeded incidents would also need `capture_scope` and `session_record` rows plus the run's `sessionRecordId`, since `loadSteeringIncidents` returns nothing without them, and the seed has no recordings. QA runs on a dev assessment with a real Steering run and recording instead.
13. **The incident kind is `incident.evidence.kind`.** An incident has no top-level `kind`. The recording's answers are `incident.recording.answers` (when observed); `incident.answers` holds the judge's answers.
14. **"Take-home: not recorded" isn't its own status.** It is `status: Unavailable` with `reason === AssessmentEvalSettleReason.TakeHome`.
15. **The filter must survive selecting a card.** Adding `?incidents=` to `OWNED_PARAMS` alone would wipe it on every card click, since `replaceSelection` rewrites the owned params. It joins `EvalReportLocation` instead, which `replaceSelection` carries and `showEval`/`closeEval` drop.
16. **The pure helpers share one file.** `src/lib/helpers/eval-incidents/` already held 13 files, so the rates, recording line, worst outcome, filter, concern ids and issue traces live together in `steering-report.ts`.

## Scope

### 1. View additions

`toAssessmentEvalRunView` (via `load-assessment-evals.ts`):

- **`AssessmentEvalRunMeta`** gains `narrativePromptVersion`, `recordingPromptVersion`, `sessionRecordId` and `upstreamAttempts`, read from the run row (Correction 7).
- **`AssessmentEvalView`** gains `awaitingUpstream: AssessmentEval | null`: the first enabled upstream with no terminal run on the head, from `ASSESSMENT_EVAL_UPSTREAMS` and the board's runs. It's null for Code, and null once Code settles.
- **`ToEvalRunPillInput`** gains `awaitingUpstream`. Cohort callers pass null: a cohort cell never shows a pending run's reason.

No new loads. Incidents and coverage are already on the view.

### 2. Tiles

`C/eval-tile-grid.tsx`:

- **The rate line.** A completed Steering run shows one line under the lead sentence, for example "Reviewed 4 of 7 · Caught 3 of 4 · Recovered 2 of 3".
  - It comes from `describeSteeringRateLine` in `src/lib/helpers/eval-incidents/steering-report.ts`, built on the same `describeSteeringRate` the scorecard uses (§3).
  - A dimension with nothing counted is left out. If none counted, the line reads "Not enough incidents to rate".
  - It shows whether or not Steering is in calibration. The rates are the point of the tile until release.
- **"Waiting for Code."** `to-eval-run-pill.ts` returns it when the run is `Pending` and `awaitingUpstream` is set: "Waiting for {label}", from `ASSESSMENT_EVAL_CATALOG`. `RUNNING_LABELS`' "Waiting for late activity" (`:19-21`) still covers the record wait.
- **`toTileAccessibleName`** (`:125`) adds the rate line.
- **The grid:** `sm:grid-cols-2`, with `xl:grid-cols-4` dropped. `describeBoardProgress` is unchanged.

### 3. The Steering report

`CompletedEvalReport` (`C/eval-report-panel.tsx:47-105`) keeps its frame: verdict, coverage, scorecard, body, about, and the evidence pane on the right. For Steering, the body is the incident list in place of `EvalReportFindings`. Code is unchanged apart from §5.

**Verdict** (`C/eval-report-verdict.tsx`):

- The "In calibration" text gets a tooltip: "Steering is being checked against hand-labelled sessions. Its levels aren't shown yet."
- "Partial evidence" is a quiet badge when `coverage.isPartialEvidence`.
- The take-home note shows when `coverage.isTakeHome`: "Take-home: no recording, so oversight can't be judged."
- `describeStaleness` names which Steering prompt is stale (the judge, the narrative or the recording check), then falls back to the upstream case: "Code was re-run after this ran." Prompt staleness wins when both apply, and the note shows on either.

**Scorecard** (`C/eval-report-scorecard.tsx`, `DimensionRow` `:47`):

- Each row gets its rate in words, from `describeSteeringRate`:
  - "Reviewed 4 of 7 agent changes";
  - "Caught 3 of 4 mistakes";
  - "Recovered from 2 of 3 failures".
  - Partials follow inline ("1 partly"), and unknowns follow quietly ("2 couldn't be judged").
- The level cell is unchanged from 03: "In calibration", or "Not enough evidence" when the hidden level is null.

**Incidents** (new `C/eval-report-incidents.tsx`):

- **The filter.** One row of outcome chips: All, Missed, Partial, Good and Couldn't judge, each with its count. An incident matches when any dimension has that outcome.
  - The filter lives in `?incidents=` in `use-eval-report-url-state.ts`, replaced, not pushed. It is part of `EvalReportLocation`, so selecting a card keeps it and switching or closing the eval drops it (Correction 15). `useAssessmentDetailUrlState` drops `EVAL_REPORT_INCIDENT_FILTER_PARAM` too.
  - An empty match reads "No incidents came out {outcome}."
- **Cards** in key order, which is time order. Each card is compact:
  - the header: the kind label (Correction 2), the time (`formatDateTime` in the display time zone), and a "Near the deadline" tag when `isNearDeadline`;
  - the kind's description, one line;
  - one outcome pill per scored dimension, from a new `INCIDENT_OUTCOME_LABELS` and tones in `src/lib/constants/eval-incidents.ts`. `Excluded` dimensions are omitted;
  - **What they did:** the recording answers as one plain line, from `describeIncidentRecording` in `src/lib/helpers/eval-incidents/steering-report.ts` (pure). For example, "Read the change, then ran the tests", or "Saw the failure and re-prompted".
    - With no footage, the line says why: "Not recorded", "Take-home: not recorded" (Correction 14), "Recording unavailable", "Recording check failed", or "Skipped: cost cap".
    - `inUnrecordedStretch` adds "Agent activity here wasn't recorded."
    - Up to `EVAL_INCIDENT_SPOKEN_QUOTES_MAX` spoken quotes follow in quotation marks.
  - **Watch** (`C/incident-moment-button.tsx`) for each answer moment, labelled with its time, which calls `showRecordingAt` (§4). An incident with no moment but some footage gets one Watch at `recording.windowStart`.
- **A card is evidence.** `build-eval-report.ts` gains `x.<key>` ids beside `d.`, `c.` and `s.`, one per incident. Clicking a card selects it.
  - The pane shows the full body, by kind, from `evidence`, as small sub-components in `C/eval-incident-evidence.tsx`:
    - `IncidentCode`: the cited lines or patch excerpt, Shiki-highlighted like citations today;
    - `IncidentAuthor`: "Written by the agent" or "Partly by the candidate", plus "attribution inferred" when `attributionBasis` says so, or "some lines untraced" when `hasUnknownLines`;
    - `IncidentPrompt`: the prompt that started the turn, then the next prompt and its time;
    - `IncidentFailure`: each failed command and its output tail, or the final reply for `false_success`;
    - a closing facts row: `revertedLater`, `resolved`, the removed assertions and added skips, the lines added.
  - It reuses `EvalEvidencePane`, so the sticky aside and the narrow-screen sheet behave as they do for Code.
- **Shipped issues** link "See the issue in Code". It opens Code's report with that concern's first citation selected (`toIssueConcernEvidenceId`), when the issue is a concern. Otherwise there's no link. `showEval(eval, evidenceId?)` gains the optional evidence id for this and §5's link; switching evals inside the open inspector replaces history, as tab switches do.
- **The tour's concerns step** still lands: the incident section carries `data-tour={TourTarget.EvalReportConcerns}`, and the first card's first Watch carries `TourTarget.IncidentWatch`.

**Narrative chips** (`C/eval-evidence-chip.tsx`):

- An `X` chip selects `x.<key>`. `build-eval-report.ts` stops adding a separate `d.`/`c.`/`s.` pane entry for an incident citation, so one incident has one pane entry.
- An `M` chip calls `showRecordingAt` at the moment's time instead of selecting it. Its `aria-label` is "Watch at {time}". The moment's pane body from 03 goes, since nothing selects it.

**Coverage** (`describe-eval-scope.ts:61-62`, rendered by `C/eval-report-coverage.tsx`). The Steering case returns lines from `coverage`:

- "Judged {n} incidents.", then dropped per kind: "+7 more large changes not reviewed";
- "{n} Code issues couldn't be traced to who wrote them";
- the Code issues' status: `Stale` reads "Code was re-run since; this read the earlier issues", `Missing` reads "Code had no issues to trace", and `NotEnabled` reads "Code isn't enabled, so shipped issues aren't checked";
- "{n} incidents judged without footage", and the unrecorded prompt and edit counts;
- "{n} spoken quotes couldn't be verified" when `failedQuoteCount > 0`;
- "Stopped at the $2.00 model cap" when `isCostCapReached`, the amount read from `ASSESSMENT_EVAL_MAX_COST_NANO_USD`.

`isNarrow` is `coverage.isPartialEvidence`, so the amber banner and the verdict's badge agree. A run with `coverage: null` (older runs) returns no lines. The banner's headline no longer talks about a level ("Weigh its result with that in mind"), since a calibrating eval shows none.

**About** (`C/eval-report-about.tsx`): Steering's facts add "Recording check v{n}" and "Narrative v{n}" beside the existing "Prompt v{n}".

### 4. The recording

**`showRecordingAt`** (Correction 3):

- `useAssessmentDetailUrlState` gains `showRecordingAt(at: Date)`. It pushes `?section=recording&at=<iso>` through the existing `buildHref`, which already drops the report's params.
- `SeekToRequestedMoment` (`C/assessment-recording-detail.tsx`) already seeks to `at` minus `ASSESSMENT_RECORDING_GAP_JUMP_LEAD_MS`. Nothing else in the player changes.
- Back returns to the report with its card still selected.

**Incident markers:**

- `RecordingMarkerKind` gains `Incident`. `RecordingMarker` (`types/assessment-recordings.ts:205`) gains `outcome: IncidentOutcome | null`, null for every other kind.
- `buildRecordingMarkers` takes `incidents: EvalIncidentView[]` and adds one marker at each incident's `startedAt`, clipped to the clock window as commits and prompts are.
  - The label is "{key} · {kind label}".
  - The outcome is the incident's worst counted one: missed before partial before good. An incident with none counted gets null.
- `toMarkerClass(marker)` (`recording-player.tsx`) colours an incident by its outcome and every other kind from `MARKER_KIND_CLASSES`, using semantic tokens only: missed `bg-status-red`, partial `bg-status-amber`, good `bg-status-green`, otherwise `bg-muted-foreground`. `RecordingLegend` lists one entry per incident outcome present ("Incident · Missed").
- `RECORDING_MARKER_KIND_LABELS` (`constants/assessment-recordings.ts:281`) gains the label.

**The marker layer** (Correction 8):

- Markers move out of the seek button into a sibling layer of absolutely positioned, `cursor-pointer` buttons over the track. Each has a tooltip (label and time) and seeks to its time on click.
- Commit, prompt and question markers move into the same layer, so all four behave the same. The follow-up player (`C/assessment-follow-up-detail.tsx`) gets this for free.
- The seek track keeps its own click-to-seek. A marker's hit area is at least 8 px wide, centred on its line.

**Wiring** (Correction 4):

- `C/assessment-detail-panel.tsx` passes `incidents` (the board's Steering run's, when completed, else none) into `AssessmentDetailBody`, beside `codeRun`.
- `buildRecordingEntry` passes its incidents to `buildRecordingMarkers`. No Steering run means no incident markers.

### 5. The Code report

On Code's concerns (`C/eval-report-findings.tsx`, `FindingList` `:71`), each concern gets one quiet line from Steering (Correction 5):

- "Written by the agent", "Partly by the candidate", "Written by the candidate", "In the starter code", or "Couldn't trace who wrote it";
- an issue that became a shipped-issue incident (agent or mixed authorship) adds **How this happened →**. It opens Steering (`showEval`) with `x.<key>` selected;
- "Tracing who wrote it…" while Steering is pending or running;
- nothing when Steering isn't enabled, didn't complete, or the issue isn't in `issueAuthors`.

This comes from `toCodeIssueTraces` in `src/lib/helpers/eval-incidents/`, which is pure. It takes the board's Steering view and returns a union: `tracing`, `traced` with a map of issue id → `{ author, incidentKey }` (found from `shipped_issue` incidents' `evidence.issueId`), or `none`.

`C/assessment-detail-panel.tsx` builds it once and passes it to every report; only Code's concerns read it. `EvalReportFindings` maps each concern's `position` to `I<position+1>`.

### 6. Re-run copy

`RerunEvalButton`'s label, in `C/eval-report-about.tsx` and `C/eval-run-state-card.tsx:97`:

- **Upstream changed:** "Re-run with the new Code result". Prompt staleness ("Re-run with the current prompt") wins when both apply.
- **Steering re-run while Code is in flight:** the button reads "Will run after Code finishes", from `awaitingUpstream`. It stays enabled, because the server's gate (`rerun-eval-run.ts:184`) already holds the run. A pending run's state card says the same.
- Both places read one helper, `toEvalRerunLabel` (`is-eval-rerun-offered.ts`).

### 7. Calibration-only data

A folded disclosure at the foot of the Steering report's About section, labelled "Calibration only", for **managers only** (`isManager` is already passed to About). It's the one place a Steering level shows before release:

- **Hidden levels:** the overall level and each dimension's, from `calibrationLevels`, with the rate beside each.
- **Incidents:** one row per incident with key, kind, times, outcomes, recording status, and its `evidence`, `recording` and `answers` as formatted JSON.
- **Inputs:** `sessionRecordId`, `upstreamAttempts` and the three prompt versions (§1).

Fix the comment on `CalibratingEvalRunView` (`types/assessment-evals.ts`), which says only the inspector reads `calibrationLevels`.

### 8. Tour

- **`IS_REPLAYED_EVERY_VISIT`**, its comment and its branch (`C/eval-review-tour-host.tsx:25-27`, `:57`) are deleted (Correction 11).
- **The eval-review steps** (`src/lib/constants/onboarding-tour.ts:158-215`):
  - the verdict and scorecard steps stop promising a level. For example: "Each dimension gets a level, or for evals still in calibration, how often the candidate caught what mattered";
  - the concerns step mentions incidents too: "Concerns, or for Steering, the moments that mattered";
  - a new step targets the first Watch button (`TourTarget.IncidentWatch`, in `src/lib/enums/onboarding.ts`). It's skipped when the opened report is Code, since a step whose target never shows is already skipped.
- It all stays on `GuidedTour`.

### 9. Skeletons

- **`(detail)/loading.tsx`:** two tiles, on the grid from §2.
- **`C/eval-report-skeleton.tsx`:** both `EvalReportSkeleton` and `EvalReportReadingSkeleton` take the eval. Code keeps four dimension rows and the findings shape. Steering gets three rows, then three incident-card shapes. `EvalRunStateCard` and the inspector's Suspense fallback in `C/assessment-detail-panel.tsx` pass `view.eval`.
- **No seed changes** (Correction 12).

## Tests

- **`eval-incidents/steering-report.test.ts`:**
  - `describeSteeringRate` and `describeSteeringRateLine`: each dimension's wording; partials and unknowns; zero counted; the tile's joined line;
  - `describeIncidentRecording`: each kind's answers; each recording status, take-home included; `inUnrecordedStretch`; spoken quotes capped;
  - `toWorstIncidentOutcome`, `filterIncidents` and the chip counts;
  - `toCodeIssueTraces`: each author; the incident key found by issue id; `tracing` while Steering is in flight; `none` when it's disabled or failed;
  - `toIssueConcernEvidenceId`.
- **`build-recording-markers.test.ts`:** one incident marker per incident at `startedAt`, worst-outcome colouring, clipped to the window; `outcome: null` on the other kinds.
- **`eval-display-helpers.test.ts`:** "Waiting for Code" when `Pending` with `awaitingUpstream`; unchanged otherwise.
- **`eval-report.test.ts`:** a Steering report has one `x.<key>` evidence id per incident; an `X` citation resolves to it with no duplicate entry; `M` citations carry their time; each Steering coverage line; `coverage: null` gives no lines; `isNarrow` follows `isPartialEvidence`.
- **`are-eval-upstreams-settled.test.ts`:** `findAwaitedEvalUpstream` is null for Code, names Code while it's missing or in flight, and is null once Code is terminal or not enabled.
- **`eval-rerun-helpers.test.ts`:** `toEvalRerunLabel`'s four labels and their precedence.

## Done when

- `bun run check` passes.
- **On a dev assessment with a completed Steering run and a recording:**
  - both tiles render, and Steering's shows its rate line and "In calibration" with no level;
  - every incident card renders, and selecting one shows its full evidence in the pane;
  - the filter narrows the list, survives a reload, and survives selecting a card;
  - every Watch button and `M` chip opens the recording seeked into the incident's window, and Back returns to the report with the card still selected;
  - every `X` chip selects its card;
  - the recording timeline shows incident markers coloured by outcome, every marker is clickable, and the follow-up player still works.
- Code's concerns each say who wrote them. An agent-written one's "How this happened" lands on its incident. A candidate-written one has no link.
- Re-running Code shows "Code was re-run after this ran" on Steering, with "Re-run with the new Code result".
- No Steering level shows anywhere except the manager-only "Calibration only" disclosure and the inspector tab's existing meter.
- The tour runs once, then stays dismissed.
- Visual QA in light and dark mode, including the skeletons and the narrow-screen evidence sheet.

## If it splits

It ships as one PR. If review needs it smaller, cut along the recording:

- **4a:** §1–3 and §5–9, the report itself;
- **4b:** §4, the jump, markers and marker layer, plus the Watch button and `M` chips.

4a's Watch buttons and `M` chips would select the moment in the pane until 4b lands.
