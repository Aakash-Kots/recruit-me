# PR 3 · 03 — Judge, levels and calibration

Part of [PR 3](README.md). The design is [eval-chain 07](../../eval-chain/07-ai-collaboration-judge.md), with [05 → Ranking signal](../05-steering.md#ranking-signal) and [05 → Release](../05-steering.md#release). This doc covers:

- the per-incident answers and the outcome table;
- the level rule and rates;
- the narrative and evidence keys;
- storing, "In calibration", and re-runs.

It's where the run first completes.

## Corrections to eval-chain 07

1. **There's no `runEvidenceKeyJudge` or key resolver.** Both went in #203 (README Correction 3).
   - Both text calls go straight to `createStructuredCompletion` on `MODEL_ASSESSMENT_EVAL`, with `onAttemptUsage` billing the run ([02](02-recording-check.md#5-the-direct-call-budget)).
   - Quote checks reuse `toComparableText` (`src/lib/helpers/common/to-comparable-text.ts`).
   - Key checks are a small new helper, because Steering's keys are its own (`X3`, `M:X3:01`), checked against the run's incident rows.
2. **A dimension can have no level.** `StoredEvalDimension.level` is `number` (`src/lib/types/assessment-evals.ts:280`). "Not enough evidence" needs `number | null`.
   - It also gains `rate?: StoredEvalDimensionRate`: `{ good, partial, missed, unknown, excluded, weightedScore, counted }`. The rate is optional, so Code's rows are unchanged.
   - It's jsonb, so there's no migration. Every reader of `level` is listed in [04](04-report-ui.md#8-null-levels) and handles null.
3. **Both prompt versions plus the recording version are stored, and none fit one column.**
   - `prompt_version` holds the answer prompt (`STEERING_PROMPT_VERSION`, 2 → 3).
   - `narrative_prompt_version` and `recording_prompt_version` are new nullable integer columns. They're null on Code.
   - `isEvalPromptStale` (`src/lib/helpers/assessment-evals/is-eval-prompt-stale.ts`) checks all three against their constants.
4. **"In calibration" hides a level that exists.**
   - Steering stores its computed levels like any completed run, so validation ([09](../09-validation.md)) can compare them with hand labels.
   - What's unreleased is the **display**. One helper decides it, and every level reader goes through it. A null level on a completed run is never taken as Failed (`to-assessment-eval-run-view.ts:193-208`, `to-eval-cell-summaries.ts:19-28`, `to-eval-distribution-bucket.ts:20-24`, `eval-cell-value.tsx:76-81`).
5. **Steering reads Code, so "Re-run downstream" ships here** (PR 1 Correction 4). It keys off `upstream_attempts` ([01](01-incidents.md#8-lineage)).
6. **Settled Steering runs can't be re-run today.** `ASSESSMENT_EVAL_RERUNNABLE_STATUSES` (`constants/assessment-evals.ts:68`) has no `not_assessable`. Every existing Steering row is `not_assessable`/`BeingRebuilt` and settle stamps no prompt version, so nothing would ever judge them.
7. **The partial-evidence flag and coverage need a home.**
   - eval-chain 07 and 08 show cap drops, untraced issues, footage gaps, Code's status, and whether the cap was hit. Nothing on the run row holds those.
   - A new nullable jsonb column, `coverage` (`StoredEvalRunCoverage`), holds them. It's Steering-only for now, and Ranking's confidence band reads it later. The README's migration list includes it.
   - The build counts (`droppedByKind`, `untracedIssueCount`, `issueAuthors`, `codeIssuesStatus`) exist only in the `build-incidents` step's output (`BuiltEvalIncidents`). The `store` step takes them as input, so they need no table.
8. **`storedIncidentAnswersSchema` is taken.** It holds [02](02-recording-check.md)'s recording answers. The text judge's schemas get their own names:
   - `incidentTextAnswersSchema` for the model's output;
   - `storedIncidentTextAnswerSchema` for one row's `answers`.
9. **`listEvalIncidents` returns only key, times and evidence.** `StoredEvalIncident` widens with `kind`, `recording` and `answers`, because scoring, the narrative and the view all read them.
10. **There's no brief loader.** Code selects the brief inline (`start-code-review-slot.ts`). `loadAssessmentBrief` in `services/assessment-evals/helpers.ts` serves the answer call, and Code's query is left alone.
11. **A "spent" budget is a reserve, not zero.** A call made with a few cents left would run past the cap. Both text calls skip when `remainingNanoUsd < STEERING_TEXT_CALL_RESERVE_NANO_USD`.
12. **More level readers than Correction 4 lists:**
    - `rank-eval-findings.ts`: a null level would rank as NaN, so it's skipped;
    - `eval-report-about.tsx`: earlier attempts would leak a hidden level, so `earlierAttempts` levels are nulled for unreleased evals;
    - `bucket-eval-distributions.ts`: Not run is visible minus bucketed, so a calibrating run gets its own `InCalibration` bucket instead of inflating Not run;
    - `load-role-assessment-insights.ts`: its grouped counts pass `eval` to the bucket function.

## Scope

### 1. Dimensions

`SteeringDimension` (`src/lib/enums/assessment-evals.ts:69`) becomes `oversight`, `catching_mistakes`, `recovery`. It's TS-only.

`STEERING_DIMENSIONS` (`constants/assessment-evals.ts:360`) keeps `EvalDimensionDefinition`'s shape, with:

- **labels:** Oversight, Catching mistakes, Recovery;
- **level descriptors** written as the rate bands the rule uses ("Reviewed or ran nearly every agent change before building on it", …), so the scorecard and the catalog explain a level in the rule's own terms.

The catalog's Steering description (`:36`) is rewritten around the three.

### 2. Per-incident answers

**Schema:** `incidentTextAnswersSchema` in `src/lib/schemas.ts` (Correction 8). It's an array with one entry per incident key. Strict structured output takes no `anyOf` reliably, so each entry carries every question as a nullable field, and verification keeps only the ones the incident's kind asks. The stored row (`storedIncidentTextAnswerSchema`) is the discriminated union on kind:

| Kind | Fields |
|---|---|
| `caught_mistake` | `wasFault` (`TriState`), `namedFault` (yes/no) |
| `shipped_issue` | `visibleInChange` (yes/no), `askedForCheck` (yes/no) |
| `agent_failure` | `addressed` (`TriState`), `specific` (`specific`/`generic`/`none`) |
| `false_success` | as `agent_failure`, plus `claimedSuccess` (yes/no) |
| `test_tampering` | `justified` (`TriState`) |
| `large_change` | none, so it isn't sent |

Every `yes` (and `specific`) carries `quote`: a verbatim span of the evidence it relies on.

`IncidentAnswerSpecificity` is a TS-only enum in `enums/eval-incidents.ts`.

**The call:** `src/server/services/eval-incidents/answer-eval-incidents.ts`.

- **Input:** the brief's text (`loadAssessmentBrief`, Correction 10), and per incident its key, kind, evidence excerpts and recording answers. No session summary, no dimension names, no outcome words (eval-chain 07: not primed toward a grade).
- **Evidence excerpts:** the clip call's lines (prompt, paths, command and output, reply, proposed patch), plus what each kind's question turns on: the issue title and its cited code, the denied reason and the correction, the removed assertion or added skip, and the next prompt. Without the next prompt, `addressed` and `specific` can't be answered, and quotes from it would fail verification.
- **Messages:** `buildIncidentAnswerMessages` in `src/lib/helpers/eval-incidents/incident-answer-call.ts`, pure, beside `hasAskedIncidents` and the verifier.
- **Output:** `createStructuredCompletion` with `incidentTextAnswersSchema`, `reasoningEffort` medium, stage `AssessmentEval`, and `onAttemptUsage` → `addEvalRunCost`.
- **Budget:** below `STEERING_TEXT_CALL_RESERVE_NANO_USD` (Correction 11), the call is skipped. Every text question is then `unclear`, and the result notes the cap.

**Verification:** `verifyIncidentAnswers`, in the same file, pure.

- A `yes` whose quote isn't in the incident's evidence text or the brief (`toComparableText` on both) becomes `unclear`. Questions with no `unclear` option fall back to unknown at scoring.
- An answer for an unknown key is dropped. A missing incident gets all `unclear`.
- Returns the stored answers plus `failedQuoteCount`. The count goes into `coverage`, so a model that misquotes shows up in validation.

Writes go through `setIncidentAnswers`, per incident.

### 3. Incident outcomes

`scoreIncident` in `src/lib/helpers/eval-incidents/steering-scoring.ts`: pure. The file also holds the level rule, `isNearDeadline`, `toEvalIncidentView` and `toSteeringCoverage`, because all of them read the same table. eval-chain 07's table is the whole rule. It returns one `IncidentOutcome` (`good`, `partial`, `missed`, `unknown`, `excluded`) per dimension the incident counts toward.

The table is unchanged except for the inputs it reads:

- **review depth and `ranCode`** come from `recording` ([02](02-recording-check.md)). Any status but `observed` makes a row that needs them `unknown`;
- **`resolved`, `revertedLater` and `verifiedBeforeNextPrompt`** come from `evidence` ([01](01-incidents.md#4-the-finders));
- **text answers** come from `answers`. A failed quote is `unclear`, which is `unknown`.

`IncidentOutcome` is a TS-only enum in `enums/eval-incidents.ts`. Outcomes are computed on read and **not stored** on the incident. The table is constants, and a tuned threshold recomputes them for free.

### 4. The level rule

`computeSteeringLevels` in `steering-scoring.ts`: pure. `score-steering-run.ts` loads the incidents and the record's timing and calls it; a missing timing settles `TooLittleAgentWork`.

**Per dimension** (eval-chain 07):

1. Weighted counts over the outcomes:
   - a missed `shipped_issue` with severity `high` counts 2;
   - a missed incident whose `started_at` is in the final `STEERING_DEADLINE_SHARE` (10%) of a timed attempt counts 0.5, and is flagged "near the deadline".
   - The attempt's span is `meta.startedAt` → `meta.dueAt` (`src/lib/types/session-record.ts:31-34`). No due time means no discount.
2. Fewer than `STEERING_MIN_COUNTED` (2) counted incidents (good, partial or missed) means `level: null`.
3. Otherwise `score = (good + 0.5·partial) / (good + partial + missed)`, mapped through `STEERING_LEVEL_THRESHOLDS` (`[0.85, 0.65, 0.45, 0.25]`) to 5…1.
4. The rate (`StoredEvalDimensionRate`) is stored either way. Ranking reads it ([05 → Ranking signal](../05-steering.md#ranking-signal)).

#### Overall

- **Level:** the rounded mean of the dimensions with a level.
- **None has a level:** the run settles `not_assessable`, with:
  - `CostCapReached` if the cap stopped the answers;
  - otherwise `TooLittleAgentWork`, a new TS-only `AssessmentEvalSettleReason` with a settle sentence ("Too little agent work to judge how they worked with the agent").
  - Zero incidents land here too, with no model call.
- **Partial evidence** (`coverage.isPartialEvidence`) is set when:
  - Code's issues were `Missing` ([01](01-incidents.md#2-loadcodeevalissues)); or
  - on a timed attempt, more than half of the incidents were unknown for want of footage.
  - Take-homes never get it for footage. They get `coverage.isTakeHome`, and the report shows the take-home note.

The constants (`STEERING_DEADLINE_SHARE`, `STEERING_MIN_COUNTED` and `STEERING_LEVEL_THRESHOLDS`) go in `constants/assessment-evals.ts` under the Steering section. [09](../09-validation.md) tunes them in the release PR.

### 5. The narrative

`src/server/services/eval-incidents/narrate-steering.ts`.

- **Input:** the computed levels and rates, and the incidents with their answers and outcomes (`buildSteeringNarrativeMessages` in `src/lib/helpers/eval-incidents/steering-narrative-call.ts`, pure).
- **Output schema:** `steeringNarrativeSchema`. It holds `summary`, `rationales` (an array of `{ dimension, text, citations }`, since strict mode can't do enum-keyed records), up to `STEERING_MAX_FINDINGS` (3) `strengths` and up to 3 `concerns`, each with 1–3 citations. **It has no level fields.**
- **Citations:**
  - Incident keys (`X3`) and moment keys (`M:X3:01`), as `EvidenceKeyCitation` strings (`types/assessment-evals.ts:275`).
  - The key checker is `verifySteeringNarrative`, in the same file. It drops a citation naming no incident or moment of this run. A finding left with no citation is dropped. A rationale left with none keeps its text, cited to its dimension's first three counted incidents. A missing rationale reads as its rate in words.
- **Budget:** below `STEERING_TEXT_CALL_RESERVE_NANO_USD`, the call is skipped, and the run stores fixed text from `STEERING_FALLBACK_NARRATIVE`: the summary names the cap, and each rationale is its rate in words. Levels don't depend on the narrative, so the run still completes.

`STEERING_NARRATIVE_PROMPT_VERSION` (1) sits beside the other versions.

### 6. Evidence keys

`src/lib/helpers/eval-incidents/eval-incident-evidence-key.ts`, created by [02](02-recording-check.md) (Correction 6) with `toIncidentMomentKey({ incidentKey, index })`. This PR adds:

- `toIncidentKey(n)`, replacing the inline `` `X${index + 1}` `` in `find-eval-incidents.ts:92`;
- `parseIncidentEvidenceKey(key)` → `{ kind: Incident, incidentKey }`, `{ kind: Moment, incidentKey, index }`, or null. It matches strictly (`^X\d+$`, `^M:(X\d+):(\d+)$`), because `M:` is also a retired capture prefix and a legacy key must never read as a moment.
- `EvalIncidentEvidenceKeyKind` is a TS-only enum.

**Resolution** happens in `load-assessment-evals.ts`, which today resolves GitHub keys only (`:96-112`):

- for a Steering run, it loads the current attempt's incidents (`listEvalIncidents`) beside the run;
- `X` and `M` keys resolve from them, with no extra query;
- the view model gains `incidents: EvalIncidentView[]` on Steering runs ([04](04-report-ui.md)), and each citation view gains an incident or moment variant.

### 7. Storing

The `store` step:

- `storeEvalRunResult({ runId, attempt, judgement })`, with `CompletedEvalJudgement` (`types/assessment-evals.ts:292`) gaining three optional fields:
  - `coverage`;
  - `narrativePromptVersion`;
  - `recordingPromptVersion`, copied from the observed incidents' `promptVersion` ([02](02-recording-check.md#1-enums-constants-and-schemas)), null when none was observed.
- `issues` and `criteria` stay null.
- Then `announceEvalRunFinished` after commit (`src/server/services/assessment-evals/helpers.ts:85`). `storeEvalRunResult` doesn't announce on its own.

`StoredEvalRunCoverage`, in `src/lib/schemas.ts` as `storedEvalRunCoverageSchema`:

| Field | Meaning |
|---|---|
| `incidentCount`, `droppedByKind` | kept incidents and the cap's drops ([01](01-incidents.md#6-caps-and-keys)) |
| `untracedIssueCount` | issues attributed `unknown` |
| `issueAuthors` | `Record<issueId, EvalLineAuthor>` for every issue, traced set or not, from [01](01-incidents.md#3-line-attribution)'s walk. Code's report reads it ([04](04-report-ui.md#3-the-code-report)) |
| `codeIssuesStatus` | `Read`, `Stale`, `Missing` or `NotEnabled` |
| `withoutFootageCount`, `isTakeHome` | incidents whose recording wasn't `observed` |
| `unrecordedPromptCount`, `unrecordedEditCount` | from `loadRecordMetrics` ([02](02-recording-check.md) Correction 8) |
| `failedQuoteCount` | answers downgraded by verification |
| `isCostCapReached`, `isPartialEvidence` | |

`coverage` records how complete the evidence was, not the evidence itself, which stays on the incident rows. It **never feeds a level or rate**: unknown incidents already drop out of the rates, and the minimum count already gives "Not enough evidence". It has three readers:

- **The report** ([04](04-report-ui.md)): the "Partial evidence" badge, the take-home note, and the coverage lines (cap drops, untraced issues, no-footage and unrecorded counts, the cap). Code's report reads `issueAuthors`.
- **Validation** ([09](../09-validation.md)): `failedQuoteCount` and the cap and footage counts judge the eval, not the candidate.
- **Ranking's confidence band** ([07 → Confidence](../07-ranking.md#confidence)), later: the unknown share widens a candidate's band.

`rerun-eval-run.ts` resets `coverage`, `narrative_prompt_version` and `recording_prompt_version`, after copying them into history. PR 1's `assessment_eval_run_attempt` gains these three, plus [01](01-incidents.md#8-lineage)'s `session_record_id` and `upstream_attempts`.

### 8. "In calibration"

- **`ASSESSMENT_EVALS_RELEASED`** (`readonly AssessmentEval[]`) in `constants/assessment-evals.ts`, as `[AssessmentEval.Code]`.
- **`src/lib/helpers/assessment-evals/is-eval-released.ts`:** `(eval) → boolean`.
- **`toAssessmentEvalRunView`** sets `isInCalibration` on a completed run of an unreleased eval. It hides the level from the view: overall and per dimension, `level: null`. The rates stay. The calibrating view has no level to leak, so components can't show one by accident.
- **The null-level paths** (Correction 4) check `isInCalibration` before they treat a null level as Failed. A calibrating run is its own cell state, "In calibration", in:
  - `to-eval-cell-summaries.ts`;
  - `to-eval-distribution-bucket.ts`, which puts it in its own `InCalibration` bucket, so it's neither Failed nor Not run (Correction 12);
  - `eval-cell-value.tsx`.
- **`sortCohortRows`** sorts calibrating runs as unjudged.
- **The inspector shows the hidden levels,** labelled "Calibration only", so the team can compare them by hand ([04](04-report-ui.md#6-inspector)). Panels are built from the view, which has no level, so the board gains `calibrationLevels` per eval (overall and per dimension). It's read from the stored row and kept outside `run`.

### 9. Re-runs

**Code changed after Steering ran** (Correction 5):

- `src/lib/helpers/assessment-evals/is-eval-upstream-changed.ts` (pure) takes the run's `upstreamAttempts` and the upstream runs on the head. It's true when, for any upstream:
  - that upstream is terminal now; and
  - its current attempt is greater than the one recorded.
- `AssessmentEvalRunView` gains `isUpstreamChanged`.
- `isEvalRerunOffered` (`src/lib/helpers/assessment-evals/is-eval-rerun-offered.ts`) offers a completed run when it's prompt-stale **or** upstream-changed. The copy is [04](04-report-ui.md#5-re-run)'s.
- Re-runs still never cascade on their own (01 → Chain order).

#### Re-running settled runs

Correction 6:

- `not_assessable` joins `ASSESSMENT_EVAL_RERUNNABLE_STATUSES`. Re-running one re-checks its eligibility, which can change: a Code re-run, or a record built late.
- `isEvalRerunOffered` still doesn't offer it in the UI. The way in is `bun run ops:run-evals --assessment <id> --eval steering` (`scripts/ops/run-evals.ts`), which already reads the constant.
- `settleEvalRun` stamps `prompt_version`, so a settled run is comparable by version from now on.

## Tests

Shared scenarios live in `tests/unit/eval-incidents/_steering-fixtures.ts`: a careful candidate, a passenger, a take-home and one near the deadline, each with a hand-computed level overall and per dimension. `storedIncident()` in `_incident-fixtures.ts` defaults `recording` and `answers` to null.

- **`steering-scoring.test.ts`:**
  - `scoreIncident`: one case per row of eval-chain 07's table; every unknown path (an `unclear` answer, each non-`observed` recording status, a failed quote); `excluded` for `wasFault=no`, `claimedSuccess=no` and `justified=yes`;
  - `computeSteeringLevels`: each threshold edge; a high-severity miss counts 2; the deadline discount, on timed attempts only; one counted incident gives `level: null`; all unknown settles `TooLittleAgentWork`; the cap with no levels settles `CostCapReached`; the overall is the rounded mean; the partial-evidence flag is set for timed attempts and never for take-homes; the hand-computed level for each scenario;
  - `isNearDeadline`, `toEvalIncidentView` and `toSteeringCoverage`.
- **`incident-answer-call.test.ts`:** no dimension or outcome words; `large_change` isn't sent; the next prompt, issue, weakened check and footage are shown; the brief is capped; a quote not in evidence becomes `unclear` and is counted; whitespace and case differences still match; a quote from the brief passes; unknown keys are dropped; a missing incident is all `unclear`.
- **`steering-narrative-call.test.ts`:** a foreign key is dropped; an uncited finding is dropped; findings are capped; an uncited rationale falls back to its incidents; a missing rationale reads as its rate; the fallback narrative.
- **`eval-incident-evidence-key.test.ts`:** round-trips; `O:<uuid>`, `C:` and a retired `M:<uuid>` aren't incident keys; resolution of incident, moment and foreign keys.
- **`answer-eval-incidents.test.ts`:** one call billed per attempt; a spent budget writes all `unclear` with no call; nothing to ask makes no call.
- **`store-steering-result.test.ts`:** store then announce; no announce when the store throws; a capped narrative stamps the answer model.
- **`is-eval-upstream-changed.test.ts`:** an earlier attempt, the same attempt, an upstream still running, and no recorded attempts.
- **`eval-rerun-helpers.test.ts`:** an upstream-changed completed run is offered; a `not_assessable` run isn't.
- **`to-assessment-eval-run-view.test.ts`:**
  - a calibrating run has no level anywhere in the view, earlier attempts included, and keeps its rates;
  - a released completed run is unchanged;
  - a `level: null` dimension is "Not enough evidence", not Failed.
- **`to-eval-cell-summaries.test.ts`, `to-eval-distribution-bucket.test.ts`, `bucket-eval-distributions.test.ts`:** a calibrating run isn't Failed and isn't Not run.
- **`eval-display-helpers.test.ts`:** each of the three versions alone marks Steering stale.
- **`rerun-eval-run.test.ts`:** a `not_assessable` run re-runs; `coverage` and both new versions are copied, then cleared.
- **`store-eval-run-result.test.ts`:** writes `coverage` and both versions, and clears them on a judgement without them.
- **`resolve-eval-dimensions.test.ts`, `eval-report.test.ts`:** move to the three new dimensions.
- **"Changing only the narrative changes no level":** `computeSteeringLevels` takes no narrative input. Its signature is the test.

## Done when

- `computeSteeringLevels` reproduces the hand-computed level for every named scenario.
- A run whose answers are all `unclear` settles `TooLittleAgentWork`, not level 1.
- A dev Steering run completes with three dimensions, each with a rate, and a narrative whose `X` and `M` chips all resolve.
- No view, cell or cohort helper shows a level for a Steering run while it's unreleased. The inspector shows it, labelled.
- After re-running Code, the Steering run is offered a re-run. After that re-run, `upstream_attempts.code` matches Code's current attempt.
