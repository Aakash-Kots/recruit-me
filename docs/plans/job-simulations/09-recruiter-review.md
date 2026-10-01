# 09 — Recruiter review

Series: [README](README.md)

## Context

After 08, calls happen and their recording (screen, camera and the mixed call audio), transcript and events are stored. This doc lets the hiring team **review a call themselves**: watch, listen, read and jump around. It comes *before* AI scoring (10) on purpose:
- the human review surface is the product's floor, since evals are advisory;
- it is what we use to calibrate 10;
- it is valuable on its own on day one.

It is also the doc that switches the kind on. This is the first point where the whole loop works (author, take the call, listen back), so `SIMULATION_KIND_ENABLED` becomes `true` here, gated on 07's legal review. Until then, 03 keeps it on outside production only.

The org assessment detail page is a 2×2 answer board of section cards (`assessment-detail-body.tsx`). Each card opens a `?section=` sheet (`assessment-section-sheet.tsx`), and the eval tile grid sits below it. For a simulation, the board shows a **Call** card where the code sections were, and the eval tiles below (10 fills those in).

**Already built (PR 2):** `simulation-attempt-body.tsx` renders a simulation's detail page as the existing Recording card plus its sheet (`AssessmentRecordingDetail`, no markers), with a note that the transcript and evaluation come later. This doc replaces it with the Call card and sheet, which wrap the same player.

## Depends on

- 02: `AssessmentDetailSection.Call`, kind policy `detailSections`, `list-assessment-detail-sections.ts`.
- 06: conversation, turns, events.
- 08: the caller's voice in the recording, simulation markers.
- `src/shared-components/recording-player.tsx` in `ScreenWithCamera` mode with its Screen/Face swap (built in PR 2), `sign-recording-segment-urls.ts`.
- `src/lib/helpers/assessment-recordings/read-work-session-recording.ts`: the shared upload-window, gaps and coverage reading (built in PR 2).
- `src/app/org/[orgSlug]/assessments/[assessmentId]/components/`: `assessment-detail-body.tsx`, `assessment-section-sheet.tsx`, `assessment-recording-section.tsx` / `assessment-recording-detail.tsx` (the closest analogue), `recording-moment-jump-button.tsx`, `eval-report-moment-jump-provider.tsx`.
- The candidate person page (`candidate-current-assessment.tsx`) and the role-assessment cards.

## Design

### Loader

`loadSimulationCallReview({ organizationId, assessmentId })` in `src/server/services/simulations/load-simulation-call-review.ts`. It is org-member authorised, like the other detail loaders, and returns `SimulationCallReview`:

- `conversation`: status, end reason, started, ended, duration, the provider/model/voice (for the About line), and the persona outcome from the `end_call` event (if any).
- `exercise`: the pinned exercise **including** persona and resolution. Recruiters see the whole scenario. The candidate projection does not apply here.
- `turns[]`: ordinal, speaker, text, heardText, startedMs, endedMs, interrupted.
- `events[]`: connection drops and resumes (with gaps), wrap-up sent, captions toggled, headphones answer, mood changes, reports.
- `recording`: the work-session take(s) (screen, camera and call audio) and coverage from the existing recording loader, read through `readWorkSessionRecording`, with segment URLs signed on demand (the existing `sign-recording-segment-urls.ts` action).
- `cameraCoverage`: the share of the assessment clock with a camera segment, computed at load from `cameraSegments`. Finalize stamps screen coverage only; camera coverage is derived, not stored.
- `metrics`: the deterministic call metrics (10 defines and computes them; `computeSimulationCallMetrics` is a pure helper in `src/lib/helpers/simulations/`, so it runs here without an eval).

### Answer board

`listAssessmentDetailSections` reads the kind policy. A simulation shows:

- **Call card** (`assessment-call-section.tsx`, a new `AssessmentCallCard`):
  - **Headline**: "8:12 call · ended by the caller · resolved" (the persona outcome is labelled as the *caller's* view: "Caller said: resolved").
  - **Transcript preview**: the first two exchanges, clamped.
  - **Call shape strip**: a thin horizontal bar of speaker segments (candidate vs caller colour, from turns). Interruptions are ticks and drops are gaps. It shows who talked and when without playing anything.
  - **Chips**: talk ratio, interruptions, longest silence. These are neutral metrics, never scored (10).
  - **Empty states**: "The call never connected" (no conversation or `pending`), "Finished without taking the call".
  - Clicking the card opens `?section=call`.
- The **eval tiles** below: `customer_conversation` (10). Until 10 lands, the grid is empty for simulations and hidden.

Code-only cards (Delivered, Working with AI, Follow-up) are never rendered for a simulation, because the policy excludes them. The separate Recording card is dropped once the Call card exists: the call sheet's player is the recording.

### Call sheet (`?section=call`)

`assessment-call-detail.tsx`, in the existing section sheet, with named sub-components:

```text
┌ Call with Dana Ortiz (AI caller) · Double-charged subscription ───────────────────────────┐
│ ┌ screen ─────────────────────────────────────────────┐  [Show face]                      │
│ │                                     ┌ face ┐        │                                   │ ← CallPlayer
│ └─────────────────────────────────────┴──────┘────────┘                                   │
│ ▶ ━━━━━━━━━━━━●━━━━━━━━━━━━━━━━━━  03:41 / 08:12   1× 1.5× 2×     [Scenario]             │
│ ▁▂▅▇▅▂▁ ▁▁▂▃▅▇▇▅▃ ▂▅▇▅▂   ← speaker-shape bar, markers: ▾ interrupt  ┆ drop  ◆ mood         │
├───────────────────────────────────────────────────────────────────────────────────────────┤
│ 00:02  CALLER   I've been charged twice this month and nobody is answering my emails.     │ ← Transcript
│ 00:09  YOU      I'm really sorry about that. Can I start with the email on your account?  │   (active turn
│ 00:14  CALLER   It's dana.o@… — look, I just want my money back.                          │    highlighted,
│ 00:21  YOU      Totally understand. I can see two charges on the 3rd…                      │    auto-scroll)
│ 00:31  CALLER   ~~So are you going to fix it or~~  (interrupted)                           │
│ ⚠ 04:10  Connection dropped for 12 s                                                       │
└───────────────────────────────────────────────────────────────────────────────────────────┘
```

- **`CallPlayer`**: `recording-player.tsx` in `ScreenWithCamera` mode plus the speaker-shape bar. Speeds come from `RecordingPlaybackSpeed`.
  - **Screen/Face swap** (built): the reviewer puts the camera in the main view to see who is speaking, or the screen to see what they had open. The playhead and audio stay on the screen element, so swapping never loses sync.
  - Where the camera has no segment, the face view says "No camera at this moment".
  - The player is for people only: nothing in it is sent to a model (README invariant).
  - If the footage has been purged under retention, the player shows the existing `ASSESSMENT_RECORDING_FOOTAGE_DELETED_NOTE`, and the transcript still works (stored separately).
- **`CallTranscript`**: a virtualised list of turns.
  - The active turn follows `currentTimeMs`, and clicking a turn seeks to `startedMs`.
  - Interrupted persona turns show `heardText`, with the unheard remainder muted and struck.
  - Events render inline as system rows (drops, wrap-up).
  - Each turn has a small `U:n` anchor, which is what eval citations (10) link to. It reuses the moment-jump provider so a citation chip scrolls the transcript *and* seeks the player.
  - A per-turn menu offers **Copy** and **Report this caller line** (07) on caller turns only.
- **Alignment.** The turn highlight uses a tolerance window (`SIMULATION_TRANSCRIPT_HIGHLIGHT_TOLERANCE_MS`, 250 ms) for relay-vs-playback skew (08).
- **Scenario panel.** A right-side drawer: candidate brief (what they saw), caller (persona, hidden facts, each marked "revealed at 00:14 ↗" by the same approximate string match as the Test call, labelled approximate), what good looks like (resolutions, must-dos).
  - The reviewer can judge the call against the brief without leaving the sheet.
  - It is the pinned snapshot, and if the scenario has since been edited it says "Scenario v2 (current is v3)".
- **About the call.** Model and voice, persona prompt version, headphones answer, captions used, drops, and screen and camera coverage (for example "Camera 96% of the call"). This is provenance a reviewer might need, collapsed by default.
- **Search** across the transcript: in-sheet find over turn text.
- **Export.** "Download transcript (.txt)" is text only, with timestamps and speaker labels. Recording download (screen, camera or audio) is not offered in v1, following the same policy as code assessments' screen recordings.

### Lists, cards and the person page

- **Org assessments list and role-assessment cards**: the kind badge (02), and for a submitted simulation the call duration in place of PR counts.
- **Person page** (`candidate-current-assessment.tsx`): "Job simulation · 8 min call · ended by caller". The decision brief's evidence line uses the eval headline once 10 lands.
- **Insights tab** (A2 brief insights). The code cohort metrics don't apply. For simulation role assessments, show the eval distribution when 10 exists; until then the tab shows only counts (invited, completed, median call length). The cohort component switches on kind.

### Copilot (read)

`build-assessment-tools.ts` gains a read of a simulation's call review: the turns and metrics, no audio. The copilot can then answer "how did Sam handle the refund question?" with `U:` citations. It uses the same org-member auth and the existing tool shape. There are no writes (02).

### Skeletons

`assessment-detail-body-skeleton.tsx` switches on kind when it is known from the pending-nav entry: one wide card instead of the 2×2. The call sheet has its own skeleton (player bar plus transcript rows).

## Constants

| Constant | Value |
|---|---|
| `SIMULATION_TRANSCRIPT_HIGHLIGHT_TOLERANCE_MS` | 250 |
| `SIMULATION_CALL_CARD_PREVIEW_TURNS` | 4 |

## Schema changes

None.

## Files added / changed

| File | Change |
|---|---|
| `src/server/services/simulations/load-simulation-call-review.ts` | Loader |
| `src/lib/types/simulations.ts` | `SimulationCallReview` and parts |
| `src/lib/helpers/simulations/compute-simulation-call-metrics.ts` | Pure metrics (shared with 10) |
| `src/lib/helpers/simulations/find-revealed-hidden-facts.ts` | Reused from 06's Test call rail |
| `src/lib/helpers/assessments/list-assessment-detail-sections.ts` | Reads the kind policy |
| `.../[assessmentId]/components/assessment-detail-body.tsx` | Kind switch; Call card |
| `.../[assessmentId]/components/simulation-attempt-body.tsx` | Replaced by the Call card and sheet (PR 2's interim recording-only board) |
| `.../[assessmentId]/components/assessment-call-section.tsx` (new) | Card |
| `.../[assessmentId]/components/assessment-call-detail.tsx` (new) + `call-player.tsx`, `call-transcript.tsx`, `call-scenario-drawer.tsx`, `call-shape-bar.tsx` | Sheet |
| `.../[assessmentId]/components/assessment-detail-body-skeleton.tsx` | Simulation shape |
| `.../[assessmentId]/components/eval-report-moment-jump-provider.tsx` | Handles `U:` targets (seek + scroll) |
| `src/app/org/[orgSlug]/actions.ts` | `reportSimulationCallerTurn`, `downloadSimulationTranscript` |
| Role-assessment cards, org list, `candidate-current-assessment.tsx`, insights cohort | Kind-aware |
| `src/server/services/copilot/build-assessment-tools.ts` | Call-review read |
| `src/lib/constants/assessment-kinds.ts` | `SIMULATION_KIND_ENABLED = true` (gated on 07's legal review) |
| `tests/unit/simulations/*` | Metrics; section list per kind |
