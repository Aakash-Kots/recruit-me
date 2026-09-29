# Recording analysis — the `observed_workflow` eval

Plan series for making the timed-assessment screen recording something we **reason over**, not just something a recruiter can scrub through. Built on the shipped recording series (A1–A7: substrate, consent, pre-flight, in-progress, answer board, finalize + retention) and the eval pipeline (R1–R3, A1).

Docs are organised by area, not by PR. The PR split comes later.

## Context

Timed assessments with `screen_recording_required` capture the entire screen plus the microphone, as 60 s self-contained segments:
- stored in `assessment_recording_segment`;
- webm vp9/opus, or mp4 on Safari;
- 1280×720 at 5 fps, 600 kbps;
- constants in `src/lib/constants/assessment-recordings.ts`.

Recruiters can watch it in the Recording sheet (`assessment-recording-detail.tsx`), and see gaps and commit/prompt markers. **Nothing reads it.** No eval, helper or plan doc touches the footage.

The footage holds exactly the signal our telemetry is weakest on:
- **What the candidate does outside the agent.** Reading the brief, browser research, docs, running the app, being stuck, being off-task. Telemetry only sees the agent, the editor (with the extension) and the terminal.
- **Whether they read what the agent proposes before saying yes.** Hook-only own-harness sessions have no diff-view signal at all. Even with the extension, "approved after reviewing" is a fuzzy inference: `PermissionRequest` carries no `tool_use_id`, so a request can only be paired to its outcome by tool name and time.

This series adds a fifth graded eval, **`observed_workflow`**, that answers *"How do they actually work?"*.
- **Gemini 3.8 Flash** watches the recording in small windows. Each window is steered by the telemetry that happened inside it, so the model answers narrow questions ("what was on screen in the 9 s between this permission prompt and the approval?"), never "summarise 90 minutes".
- The window outputs are rolled up.
- A text judge grades them on the existing evidence-key judge, with every claim cited to a moment you can jump to.

## What we extract

1. **A step-by-step timeline.**
   - At most 12 phases, e.g. "Read the brief and explored the repo (14:02–14:09)".
   - Each phase expands into steps: which app, what kind of activity, a one-line description, and Jump.
2. **Agent oversight.** For every agent decision point:
   - what was on screen between the agent asking and the candidate answering;
   - a review depth (`none | glance | read | verified`);
   - the latency, taken from telemetry, not the model;
   - the outcome: approved, rejected, steered, interrupted.

   These roll up to a rubber-stamp rate and a median review latency.
3. **Other signals:**
   - research style (web and docs vs. asking the agent);
   - verification habits (ran the app or tests after agent edits);
   - manual fixes after agent output;
   - stuck or idle stretches and how they got out;
   - off-task time;
   - meaningful think-aloud remarks.

All of it is graded on four dimensions: `agent_oversight`, `verification_in_practice`, `research_and_orientation` and `focus_and_recovery`.

## Pipeline

```text
collect (submit / time-up)
  ├─ assessment/evals.requested ──► run-evals ──► eval-run.requested {eval: observed_workflow}
  └─ recording.finalize (+10 min) ──► finalize ──► recording.finalized (new)
                                                         │
evaluate-observed-workflow                                ▼
  claim → wait for finalize stamp → eligibility (coverage, footage, consent)
        → list windows (02)            ◄── segments + takes + session events
        → observe-window-<key> × N (03) ── Gemini 3.8 Flash, video + audio + telemetry context
        → roll-up-timeline (04)        ── deterministic metrics + text-only phase merge
        → judge (05)                   ── runEvidenceKeyJudge, O: citations
        → store                        ──► eval band tile + sheet (06)
```

## Docs by area

| Doc | Area |
|---|---|
| [01 — Gemini video client](01-gemini-video-client.md) | Direct Gemini API client, Files API lifecycle, request shape, token budget, usage accounting, privacy |
| [02 — Windows and decision points](02-windows-and-decision-points.md) | Cutting footage into windows; turning telemetry into decision points and a per-window context block; clock alignment |
| [03 — Window observation](03-window-observation.md) | The map call: prompt, output schema, validation, clip-time → wall-clock, storage |
| [04 — Rollup and metrics](04-rollup-and-metrics.md) | Deterministic oversight/activity metrics and the phase timeline |
| [05 — `observed_workflow` eval](05-observed-workflow-eval.md) | Enum, catalog, rubric, eligibility, workflow, judge, `O:` citations |
| [06 — Answer board UI](06-answer-board-ui.md) | Eval tile and sheet, timeline, decisions list, Jump-to-moment |
| [07 — Calibration and disclosure](07-calibration-and-disclosure.md) | Labelled fixtures, tuning loop, recording consent V2 |

Where an area doc and this README disagree, the area doc wins.

## Decisions

| Decision | Status |
|---|---|
| A new **graded** eval, not an ungraded insight card | Decided 2026-09-28 |
| **Direct Gemini API** (`@google/genai`, `GEMINI_API_KEY`) for video. A deliberate, single exception to "all LLM calls via OpenRouter"; every text call stays on OpenRouter | Decided 2026-09-28 |
| **Mic audio is analysed**, because think-aloud is signal | Decided 2026-09-28 |
| Video is only ever seen in small windows (default 5 × 60 s segments). The judge never sees video | Decided |
| Decision latency comes from telemetry. The model only describes what was on screen during it | Decided |
| Static video mode (fixed fps, per-clip offsets) rather than Gemini's agentic mode | Proposed; revisit in 07 |
| Eval name `observed_workflow` | Proposed |
| Assessments consented under recording consent V1 are not analysed | Proposed; see Open questions |

## Open questions

- **V1-consented assessments.** V1's wording says the recording is *seen by the hiring team*. It does not say it is analysed by a model. Proposed: settle those runs `not_assessable` (`RecordingConsentPredatesAnalysis`). The alternative is to treat the analysis as covered.
- **Feed R2?** R2's `verification_of_ai_output` and `steering_and_recovery` would benefit from the oversight decisions. Deferred: the two evals stay independent for now.
- **Follow-up recordings.** They are not finalized today (A7 covers `work_session` only). Out of scope.
- **Cost ceiling.** At ~100 tokens/s a 90-minute take is ~540k input tokens across ~18 windows. Pick a per-run cap (`RECORDING_OBSERVATION_MAX_WINDOWS`) once 07 has real numbers.
- **Eval name.** `observed_workflow`, `work_observation` or `screen_behaviour`.

## Not in this series

- Analysing the follow-up (camera + tab) recording.
- Feeding video findings into R2 or the copilot.
- Real-time analysis while the candidate is working.
- Face or identity checks, proctoring, or cheating detection. This eval describes *how someone works*. It never flags integrity.
- Concatenating segments into one file. The Files API takes the 60 s segments as-is.

## Glossary

- **Segment:** one 60 s self-contained media file per stream (`assessment_recording_segment`).
- **Take:** one continuous recording. An interruption ends a take, and a resume starts a new one. Gaps lie between takes.
- **Window:** consecutive uploaded screen segments inside one take, sent together in one Gemini call.
- **Clip:** one segment as presented inside a window (`Clip 1…n`). The model cites `Clip n @ mm:ss`.
- **Decision point (`D<n>`):** a moment telemetry says the agent needed the candidate: a permission prompt, or a turn that ended with applied edits.
- **Observation key (`O:<window>.<n>`):** the evidence key for one stored step or decision. It resolves to a wall-clock instant.
