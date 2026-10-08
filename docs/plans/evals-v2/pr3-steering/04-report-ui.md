# PR 3 · 04 — Report UI

Part of [PR 3](README.md). The design is [eval-chain 08](../../eval-chain/08-incident-report-ui.md), with [05 → Ranking signal](../05-steering.md#ranking-signal) (rates on the tile) and [01 → "In calibration"](../01-foundation.md#in-calibration). `C/` below is `src/app/org/[orgSlug]/assessments/[assessmentId]/components/`.

The Steering report becomes a list of incidents. Each one shows the code, who wrote it, the prompt, what the candidate did with a jump into the recording, and the outcome. Levels stay hidden while Steering is in calibration.

## Corrections to eval-chain 08

1. **Five of the files 08 edits don't exist.** `eval-report-observed-workflow.tsx`, the three `observed-workflow-*` components, `eval-report-recording.tsx`, `eval-report-moment-jump-provider.tsx` and `recording-moment-jump-button.tsx` all went with observed_workflow. 08's **Removed** section has nothing left to remove, and the jump has to be built.
2. **Nothing can open the recording at a time.**
   - `useAssessmentDetailUrlState` (`src/hooks/use-assessment-detail-url-state.ts`) reads `recordingAt`, but `showSection` always writes `recordingAt: null` (`:81`). Opening a sheet also drops `?eval=`.
   - `C/assessment-recording-detail.tsx` already seeks to a requested moment (`SeekToRequestedMoment`, `:222-239`). The setter is the missing half.
3. **Two tiles, not three.** Engineering process is gone. So:
   - `C/eval-tile-grid.tsx` lays out Code and Steering;
   - `(detail)/loading.tsx`'s `EVAL_TILE_COUNT` (4) and `C/eval-report-skeleton.tsx`'s `DIMENSION_ROW_COUNT` (4) are stale.
4. **Recording markers are inert.**
   - `RecordingTimeline` (`src/shared-components/recording-player.tsx:240-296`) draws markers as spans inside one seek button.
   - An incident marker must be its own control, with a hover label, so the timeline gets a marker layer of buttons above the seek track.
   - `RecordingMarkerKind` (`src/lib/enums/assessment-recordings.ts:152-157`) is Commit, Prompt and Question.
5. **The recording entry only sees the Code run.** `buildRecordingEntry` (`C/assessment-detail-body.tsx:106-150`) is passed `codeRun`, not the eval board. The Steering run's incidents must reach it.
6. **Code issues aren't on the view.** `StoredEvalRunRecord` (`types/assessment-evals.ts:795-818`) and `CompletedEvalRunView` (`:662-702`) don't carry `issues`.
   - The "who wrote it" line goes on Code's **concerns**. They're the first three issues in order (PR 2 Correction 2), so concern *n* is issue `I<n>`.
   - It reads each issue's author from Steering's `coverage.issueAuthors` ([03](03-judge.md#7-storing)), not from incidents. Candidate- and starter-written issues aren't incidents, and they still need a line.
7. **The inspector has no raw data.** `C/eval-inspector.tsx` is a tabbed report viewer. The raw incident list is a new tab.
8. **The tour is still on replay.** `IS_REPLAYED_EVERY_VISIT = true` (`C/eval-review-tour-host.tsx:27`) is marked "Delete before merging", and #169 merged it anyway. Its steps (`src/lib/constants/onboarding-tour.ts:158-215`) don't name Steering's parts.

## Scope

### 1. Tiles

`C/eval-tile-grid.tsx`, `readEvalTile` (`:64-92`):

- **A calibrating completed run:**
  - no level and no meter fill;
  - the label "In calibration";
  - the summary's lead sentence;
  - one line of rates ("Caught 4 of 5 · Recovered 2 of 3"), from `toSteeringRateLine` in `src/lib/helpers/assessment-evals/`.
- **The radar** (`C/eval-tile-radar.tsx`) draws only dimensions with a level. With fewer than `RADAR_MIN_DIMENSIONS` (3), it's the meter, as today. A calibrating run has no levels, so it never draws.
- **A pending Steering run whose upstream isn't terminal** reads "Waiting for Code".
  - `to-eval-run-pill.ts` gains the state, from the view's existing chain fields.
  - `RUNNING_LABELS`' "Waiting for late activity" (`:15-17`) still covers the record wait.
- **`toTileAccessibleName`** (`:117-128`) says "in calibration" instead of a level.
- **The grid:** `xl:grid-cols-4` becomes a two-up layout, and `EVAL_TILE_COUNT` becomes 2 (Correction 3).

### 2. The Steering report

It keeps the frame in `C/eval-report-panel.tsx` (`CompletedEvalReport`, `:45-101`): verdict, coverage, scorecard, findings, about, and the evidence pane on the right.

**Verdict** (`C/eval-report-verdict.tsx`):

- an "In calibration" badge in place of the level, with a tooltip: "Steering is being checked against hand-labelled sessions. Its levels aren't shown yet";
- a quiet "Partial evidence" badge when `coverage.isPartialEvidence`;
- the take-home note when `coverage.isTakeHome`.

**Scorecard** (`C/eval-report-scorecard.tsx`, `DimensionRow` `:37-79`):

- each row shows its rate in words, from `toSteeringRateLine`: "Oversight · reviewed 4 of 7 agent changes", "Catching mistakes · caught 3 of 4", "Recovery · recovered from 2 of 3 failures";
- the unknown count follows quietly ("2 couldn't be judged");
- a row with `level: null` and too few counted reads "Not enough evidence";
- a calibrating row shows no level either way.

**Incidents:** a new `C/eval-report-incidents.tsx` replaces Findings for Steering. Findings stays for Code.

- **Cards** in key order (time order). The filter row reads dimension and outcome, `missed` first, from `use-eval-report-url-state.ts` (`?incidentFilter=`).
- **Header:** the kind in plain words, from `EVAL_INCIDENT_KIND_LABELS` in `src/lib/constants/eval-incidents.ts` ("Agent bug shipped", "Caught an agent mistake", "Agent run failed", "Agent said done, checks failing", "Tests weakened", "Large agent change"). Then the time, and one outcome pill per dimension.
- **Body,** by kind, from the view's `evidence`, with each piece a small sub-component:
  - `IncidentCode`: the cited lines or patch excerpt, Shiki-highlighted like citations today;
  - `IncidentAuthor`: "Written by the agent", "Partly by the candidate", plus "attribution inferred" when the basis was inferred;
  - `IncidentPrompt`: the prompt that started the turn, and the next prompt;
  - `IncidentFailure`: the command and its output tail, or the final reply for `false_success`.
- **What they did:** the recording answers in one plain line, from `toIncidentRecordingLine` (pure). For example, "Read the change, then ran the tests".
  - Each moment gets a **Watch** button (`C/incident-moment-button.tsx`), which calls the new `openRecordingAt` (§4).
  - With no footage, the line says why: "Not recorded", "Take-home: not recorded", "Recording unavailable", or "Skipped: cost cap".
  - `inUnrecordedStretch` adds "Agent activity here wasn't recorded".
- **Shipped issues** link "See the issue in Code", which opens Code's report and selects concern `I<n>` when it's in the top three.
- **A card is an evidence target.** Its id is `x.<key>` in `build-eval-report.ts`'s id scheme (beside `d.`, `c.`, `s.`). `X` chips scroll to it and select it in the evidence pane.

**Narrative chips** (`C/eval-evidence-chip.tsx`):

- `CITATION_KIND_ICONS` (`:32-39`) gains incident and moment icons (Phosphor);
- an `X` chip selects its card;
- an `M` chip calls `openRecordingAt` at the moment's time;
- `describeCitationChip` names them ("X3 · Agent bug shipped", "Watch 12:04").

**Coverage** (`C/eval-report-coverage.tsx`, `describe-eval-scope.ts:61-62`), from `coverage`:

- incidents kept, and dropped per kind ("+7 more large changes not reviewed");
- issues that couldn't be traced, and "Code needs a re-run" when its issues are `Stale`;
- incidents judged without footage, and the unrecorded prompt and edit counts;
- "Stopped at the $2 model cap" when the cap was hit.

**About** (`C/eval-report-about.tsx`): the three prompt versions, and the record's build time.

### 3. The Code report

On Code's concerns (`C/eval-report-findings.tsx`, `FindingList` `:71-121`), each concern gets a small line, from `coverage.issueAuthors` on the head's Steering run (Correction 6):

- "Written by the agent", "Partly by the candidate", "Written by the candidate", "In the starter code", or "Couldn't trace";
- agent and mixed issues add **How this happened →**, which opens the Steering report with the incident selected;
- while Steering is pending or running: "Tracing…". When Steering isn't enabled, or settled: nothing.

`coverage.issueAuthors` is [03](03-judge.md#7-storing)'s, filled from [01](01-incidents.md#3-line-attribution)'s walk.

### 4. The recording

**`openRecordingAt`:**

- `useAssessmentDetailUrlState` gains `showRecordingAt(at: Date)`. It opens the Recording section with `?at=`, and keeps `?eval=` and the report's own params, so Back returns to the card;
- `showSection` keeps its behaviour (Correction 2).

**Incident markers:**

- `RecordingMarkerKind` gains `Incident`;
- `RecordingMarker` (`types/assessment-recordings.ts:205-209`) gains an optional `outcome` and `label`;
- `MARKER_KIND_CLASSES` (`recording-player.tsx:119-123`) colours incident markers by outcome, with semantic tokens only;
- `RecordingLegend` (`:299`) lists them;
- `build-recording-markers.ts` takes the Steering run's incidents and returns a marker at each window's start.

**The marker layer** (Correction 4):

- markers become `cursor-pointer` buttons positioned over the track, each with a tooltip (kind label and time);
- clicking seeks to the marker.
- Commit and prompt markers move into the same layer, so all three behave the same.

**Wiring** (Correction 5): `buildRecordingEntry` receives the board's Steering run, and passes its incidents to `build-recording-markers.ts`.

### 5. Re-run

`C/eval-rerun-controls.tsx`, `C/queueable-eval.tsx` and `C/eval-run-state-card.tsx` (`:65-69`):

- **Code re-run after Steering** (`isUpstreamChanged`, [03](03-judge.md#9-re-runs)): the report shows "Code changed since this ran", with a **Re-run Steering** button. It goes through the existing `RerunEvalButton`.
- **Re-running Steering while Code runs:** the button reads "Will run after Code finishes". The server's gate (`areEvalUpstreamsSettled`) already holds it.

### 6. Inspector

`C/eval-inspector.tsx` gains an **Incidents** tab for Steering runs:

- one row per incident: key, kind, times, `code_change_ids`, evidence (JSON), recording, answers, and the computed outcomes;
- the run's hidden levels, labelled "Calibration only" ([03](03-judge.md#8-in-calibration));
- an **Inputs** line: the session record's id, build time and projector version, plus `upstream_attempts` ([agentic-data 06 → UI](../../agentic-data/06-insight-lineage.md#ui)).

It's the only place levels show before release.

### 7. Tour

- **`IS_REPLAYED_EVERY_VISIT`** and its branch are deleted (Correction 8).
- **The eval-review steps** (`src/lib/constants/onboarding-tour.ts:158-215`):
  - the Steering steps point at the incident list, a Watch button, and the "In calibration" badge;
  - new targets go in `src/lib/enums/onboarding.ts` (`:63-69`);
  - steps naming old dimensions are rewritten.
  - It all stays on `GuidedTour`.

### 8. Null levels

[03](03-judge.md) Correction 2 makes `StoredEvalDimension.level` nullable. Every reader handles null as "Not enough evidence", never as Failed or zero:

- `toDimensionViews` (`to-assessment-eval-run-view.ts:119-151`);
- `C/eval-tile-radar.tsx`, `C/eval-report-scorecard.tsx`;
- `src/shared-components/eval-level-meter.tsx`, which already takes null.

The cohort cells (`role-candidate-cards.tsx`, `brief-cohort-table.tsx`, `brief-cohort-list.tsx` and `brief-eval-distributions.tsx`, through `eval-cell-value.tsx`) read [03](03-judge.md#8-in-calibration)'s "In calibration" state.

### 9. Skeletons and seed

- **`(detail)/loading.tsx`:** two tiles.
- **`C/eval-report-skeleton.tsx`:** three dimension rows, plus an incident-card shape for Steering.
- **`scripts/dev/seed-test-data.ts` (`:489-563`):** its Steering runs seed three dimensions with rates, a `coverage`, and a few incident rows of different kinds, so the report renders on a fresh dev DB without running the eval.

## Tests

- **`to-steering-rate-line.test.ts`:** each dimension's wording; unknowns; zero counted.
- **`to-incident-recording-line.test.ts`:** each kind's answers; each no-footage status; `inUnrecordedStretch`.
- **`build-recording-markers.test.ts`:** incident markers at window starts, with outcome and label; no Steering run means no incident markers.
- **`to-eval-run-pill.test.ts`:** "Waiting for Code" while the upstream is in flight; the existing labels otherwise.
- **`eval-report.test.ts`:** a Steering report has incident evidence ids `x.<key>`; `X` and `M` citations resolve; Code concerns carry their author.
- **`use-assessment-detail-url-state` test:** `showRecordingAt` sets `?at=` and keeps `?eval=`.

## Done when

- On a dev assessment with every kind of incident:
  - every card renders its evidence;
  - every Watch button opens the recording at a moment inside the incident's window;
  - every `X` chip selects its card.
- Code's concerns each say who wrote them. An agent-written one's "How this happened" lands on its incident. A candidate-written one has no link.
- The recording shows clickable incident markers coloured by outcome.
- Nowhere outside the inspector shows a Steering level.
- The tour runs once, then stays dismissed.
- Visual QA in light and dark mode, including the skeletons.
