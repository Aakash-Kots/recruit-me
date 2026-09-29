# 04 — Rollup and metrics (the reduce)

Series: [README](README.md)

## Context

Window observations are fine-grained and local. The recruiter-facing timeline and the judge both need a whole-assessment view. This doc covers two outputs:
1. **Deterministic metrics**, computed in code from the stored observations and telemetry. Counts never come from a model.
2. A **phase timeline**: one text-only model call that merges window steps into at most 12 phases, each citing the `O:` keys it rests on.

No video is involved past this point.

## Depends on

- [03](03-window-observation.md): the `assessment_recording_observation` window rows and `O:` keys.
- [02](02-windows-and-decision-points.md): decision points with telemetry latency and outcome.
- `assessment_recording_coverage`: `coverageRatio`, `gaps`.
- `createStructuredCompletion` (`src/server/ai/structured-completion.ts`) on OpenRouter, the same path every other text stage uses.

## Design

### Metrics

`src/lib/helpers/recording-observations/summarize-observed-workflow.ts` is pure. It takes all window observations for the run attempt, plus the coverage stamp, and returns `ObservedWorkflowMetrics`.

| Metric | Definition |
|---|---|
| `observedMs`, `coverageRatio`, `omittedWindowCount`, `undigestedWindowCount` | How much of the session the eval actually saw |
| `activityShare` | ms per `ObservedActivity`, summed from step spans, as a share of `observedMs` |
| `researchShare` | `researching_web + reading_docs` share |
| `idleMs`, `offTaskMs`, `longestIdleMs` | From steps. Cross-checked with `idle_started`/`idle_ended` when the extension is present |
| `decisionCount`, by source (edit / permission / post-turn review) | From 02, observed decisions only |
| `reviewDepthCounts` | `none / glance / read / verified / unobserved` |
| `rubberStampRate` | Approved decisions with depth `none` and latency < `RECORDING_OBSERVATION_RUBBER_STAMP_MS`, over all approved decisions. `null` when there are fewer than `RECORDING_OBSERVATION_MIN_DECISIONS` |
| `medianApprovalLatencyMs` | Over approved edit and permission decisions |
| `rejectOrSteerCount` | Telemetry `rejected` / `denied`, plus model `steered` / `interrupted` |
| `postTurnReviewRate` | Share of post-turn review decisions with depth ≥ `read` |
| `verifiedAfterEditRate` | Share of turns with applied edits followed, before the next prompt, by a `running_tests` / `running_app` step |
| `manualFixAfterAgentCount` | `editing_code` steps within `RECORDING_OBSERVATION_MANUAL_FIX_MS` after an applied agent edit, on the same path where telemetry has it |
| `unhookedAgentMomentCount` | Plus the depth counts for those moments, kept separate |

- **Thresholds** go in `src/lib/constants/recording-observations.ts` and are tuned in 07.
- **Rendering:** the metrics are rendered as a `<metrics>` block for the judge and returned raw for the UI (06).

### Phase timeline

- **Service:** `src/server/services/recording-observations/roll-up-recording-timeline.ts`.
  - **Input:** every window's steps, rendered one per line with `O:` key, wall-clock span, app, activity and description, plus gaps as explicit lines (`— recording gap 14:31–14:33: screen share stopped —`). At about 12 steps × 18 windows that is roughly 20k characters, so one call is enough. If it exceeds `RECORDING_OBSERVATION_TIMELINE_INPUT_CHARS`, merge adjacent identical-activity steps deterministically first.
  - **Model:** `createStructuredCompletion` with `MODEL_ASSESSMENT_EVAL` and `LlmCallStage.RecordingObservation`. Video stays the only Gemini surface.
  - **Output:** `recordingTimelineSchema`:

    ```ts
    { phases: Array<{ title: string /* ≤60 */, startedAt: iso, endedAt: iso, summary: string /* ≤240 */, observationKeys: string[] /* ≥1 */ }> }  // ≤ 12
    ```

- **Verification** is pure (`verify-recording-timeline.ts`):
  - every cited key was shown;
  - phases are ordered and non-overlapping (±5 s);
  - each phase's span covers its cited steps;
  - there are no phases inside a gap.

  One retry names the failures. If that fails too, fall back to a deterministic timeline: consecutive steps grouped by activity, titled from `OBSERVED_ACTIVITY_LABELS`. The eval never fails because the timeline call failed.
- **Storage:** stored as `scope = timeline` in `assessment_recording_observation`.

## Schema changes

None beyond 03's table.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/helpers/recording-observations/summarize-observed-workflow.ts` | New, pure |
| `src/lib/helpers/recording-observations/render-observed-workflow-metrics.ts` | New, `<metrics>` block |
| `src/lib/helpers/recording-observations/build-recording-timeline-messages.ts` | New |
| `src/lib/helpers/recording-observations/verify-recording-timeline.ts` | New, pure |
| `src/lib/helpers/recording-observations/build-fallback-recording-timeline.ts` | New, pure |
| `src/server/services/recording-observations/roll-up-recording-timeline.ts` | New |
| `src/lib/schemas.ts` | `recordingTimelineSchema` |
| `src/lib/constants/recording-observations.ts` | Thresholds, `OBSERVED_ACTIVITY_LABELS` |

## Verification

- `summarize-observed-workflow`:
  - activity shares summing to about 1 over observed time;
  - `rubberStampRate` null under the minimum;
  - unobserved decisions excluded from rates;
  - manual-fix detection;
  - unhooked moments kept separate.
- `verify-recording-timeline`: unknown key, overlap, a phase in a gap, a span not covering its steps.
- Fallback timeline: deterministic grouping and labels.

## Open questions

- Should the rubber-stamp threshold scale with diff size? A one-line edit can honestly be read in 2 s. The edit ledger has before/after hashes, not line counts. Start flat and revisit with 07's data.
