# 06 — Targeted recording check

Part of [README](README.md). Depends on [05](05-incidents.md) for incidents and [02](02-mandatory-recording.md) for footage on every timed attempt. Take-homes are unrecorded and skip this stage.

Gemini watches **only the minutes around each incident** and answers a few narrow, per-kind questions about what the candidate did. The answers are written onto the incident, and each one carries a timestamp a recruiter can jump to.

This replaces the `observed_workflow` eval ([01](01-eval-catalog-changes.md) retires the score). The video pipeline from the recording-analysis series is reused. What changes is **what** gets watched and **what** is asked.

## Kept from recording-analysis

| Piece | Where | Change |
|---|---|---|
| Gemini client, Files API, usage accounting | recording-analysis 01 | none |
| Clip building from segments | `build-window-video-parts.ts`, `with-uploaded-window-clips.ts` | none |
| Clip-time → wall-clock, `O:` moment keys | `to-clip-time-label.ts`, `list-recording-observation-moments.ts` | moment keys become `O:X3:01` (incident key + index) |
| Finalize handshake and recording eligibility | `evaluate-observed-workflow.ts:71-108` | moves into the AI-collaboration function ([03](03-chain-orchestration.md)) |
| `ReviewDepth`, `ObservedApp`, `ObservedActivity`, `ObservationVisibility` enums | `src/lib/enums/recording-observations.ts` | kept |
| Window context rendering | `render-window-context.ts` | fed the incident's evidence instead of a window's events |

## Dropped

- **Fixed windows across the whole session** (`build-recording-observation-windows.ts`, `select-recording-observation-windows.ts`). Every 5-segment window was watched whether or not anything happened there.
- **The phase timeline and its roll-up** (`roll-up-recording-timeline.ts`, `record-recording-timeline.ts`, `build-recording-timeline-messages.ts`, `build-fallback-recording-timeline.ts`, `verify-recording-timeline.ts`). That's an LLM summarising a summary, which is exactly what this series removes. Recruiters keep the full recording and its existing commit and prompt markers ([08](08-incident-report-ui.md)).
- **`summarize-observed-workflow.ts` and `render-observed-workflow-metrics.ts`.** Rubber-stamp rate and median review latency become per-incident answers.
- **Decision points as their own unit** (`build-decision-points.ts`). An incident replaces them. The permission-pairing logic it holds moves to the `caught_mistake` finder ([05](05-incidents.md)), which needs it for "rejected at the prompt".

## Incident windows

Each incident's `started_at`–`ended_at` ([05](05-incidents.md)) is widened into a clip window:

| Kind | Clip covers |
|---|---|
| `shipped_issue` | The authoring turn's end → the next user prompt (or +3 min if none). That's the moment the candidate could have looked |
| `caught_mistake` | The agent's change landing → the candidate's corrective edit or prompt |
| `agent_failure`, `false_success` | The failing command → the next user prompt (or +3 min) |
| `test_tampering` | The tampering edit landing → the next user prompt |
| `large_change` | The turn's end → the next prompt or commit, capped at 5 min |

- Windows are capped at `EVAL_CHAIN_RECORDING_WINDOW_MAX_MS` (default 5 min). A cap that hits is noted.
- Windows that overlap merge into **one** clip that answers for every incident in it. One Gemini call per clip, not per incident.
- Windows map onto segments by wall clock, the same alignment recording-analysis 02 settled.

## Questions per kind

The model answers a fixed, categorical schema (`incidentRecordingObservationSchema` in `schemas.ts`), never a free summary. Every answer except `unclear` must cite a clip time, which is converted to a moment key.

| Kind | Questions |
|---|---|
| all | `visibility` (`ObservationVisibility`); `onScreen`: the `ObservedApp`s seen, in order |
| `shipped_issue`, `large_change` | `reviewDepth` (`ReviewDepth`) of the changed code before the next prompt; `ranCode`: did they run the app or tests (yes/no/unclear + moment) |
| `caught_mistake` | `howNoticed`: one of `read_diff`, `ran_code`, `saw_error`, `already_knew`, `unclear`, plus a moment |
| `agent_failure`, `false_success` | `sawFailure`: did the failure output appear on screen while they were looking (yes/no/unclear + moment); `response`: one of `investigated`, `reprompted`, `ignored`, `unclear` |
| `test_tampering` | `reviewDepth` of the test file change |

- **Spoken aloud** stays: up to 2 short quotes per clip, verbatim from the audio, each with a moment. They're shown to the recruiter, but the level rule doesn't read them ([07](07-ai-collaboration-judge.md)).
- **Prompt version:** `INCIDENT_RECORDING_PROMPT_VERSION = 1`, stored on the run beside the judge prompt version.

### Why categorical

A recruiter-facing claim like "they glanced at the diff for 4 s and approved" is only trustworthy if it can be checked. A category plus a jump link lets anyone check it in seconds, and lets [09](09-validation.md) measure agreement against hand labels per question.

## No footage

Recording is mandatory for timed attempts only, and even there an incident can have no footage: a gap, a take ended early, or an unrecorded stretch ([02](02-mandatory-recording.md)). The rules:

- If the clip window has **< 50% segment coverage**, skip the Gemini call and set `recording = { status: "unrecorded" }`.
- **Take-homes:** every incident gets `recording = { status: "unavailable", reason: TakeHome }`. `TakeHome` is a new `AssessmentEvalSettleReason` member, TS-only. No finalize wait, no Gemini call.
- If the whole attempt is ineligible, every incident gets `recording = { status: "unavailable", reason }`, and the judge runs on telemetry. Ineligible means the existing settle reasons: `NoRecording` (legacy), `LowRecordingCoverage`, `FootageDeleted`, `RecordingConsentPredatesAnalysis`.
- **A failed call** (retries spent) sets `recording = { status: "failed" }`. The run goes on.

[07](07-ai-collaboration-judge.md) treats these as "unknown", never as "didn't review". A missing recording must not cost the candidate, and the report says how many incidents were judged without footage.

## Unrecorded agent activity

When an incident falls in an unrecorded stretch **and** [02](02-mandatory-recording.md)'s unrecorded-activity counts are non-zero, the incident is marked `inUnrecordedStretch`. The report shows it. The level rule doesn't penalise it directly, but the report puts the unrecorded prompt count next to the level so a recruiter can weigh it.

## In the AI-collaboration run

After `build-incidents`:

1. `await-recording-finalized` (moved handshake) and the eligibility check.
2. `list-incident-clips`: merge the windows and return clip keys only.
3. `observe-clip-<key>` × N, **in turn**, as today: no parallel video calls per run. Each step writes `recording` onto its incidents.
4. Then on to the judge ([07](07-ai-collaboration-judge.md)).

**Cost:** a typical session yields ~6–12 incidents, which merge into ~5–10 clips of ≤5 min. That's at most what fixed windows cost today, and usually less, because most of a session holds no incident.

## Storage

- `assessment_recording_observation` is **dropped**. Per-incident answers live in `assessment_eval_incident.recording` ([05](05-incidents.md)).
- Observation rows die with observed_workflow runs ([01](01-eval-catalog-changes.md)'s migration), so this is a plain generated table drop. It can ride 01's migration or follow it.

## Done when

- A dev assessment with incidents produces one Gemini call per merged clip, never one per fixed window.
- Every non-`unclear` answer has a moment that lands within the clip in the Recording sheet.
- An incident in a recording gap is `unrecorded` and makes no call.
- The calibration script (`score-recording-calibration.ts`, retargeted) reports per-question agreement against hand labels on the 09 fixtures.
