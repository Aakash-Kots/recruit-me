# 07 — Candidate workspace

Series: [README](README.md)

## Context

This is the doc that makes v1 real for a candidate: open the invite, understand what's about to happen, check the mic, press Start, read the case notes, **answer the call**, talk it through, hang up, and be done.

Everything underneath comes from earlier docs:
- the kind gates (02);
- the relay and audio engine (03);
- the scenario's candidate projection (04);
- consent (05);
- the audio recording (06).

This doc is the journey, the screens, and the lifecycle branches that 02 stubbed. When it lands, `SIMULATION_KIND_ENABLED` flips on, after 05's legal review.

## Depends on

- 02–06.
- `src/app/dashboard/(shell)/assessments/[assessmentId]/components/`:
  - `candidate-assessment-screen.tsx` and `candidate-assessment-panel.tsx` (status switch);
  - `assessment-acceptance.tsx` (Brief → Terms → Set up);
  - `assessment-start-screen.tsx`;
  - `recording-setup-screen.tsx` (A4 pre-flight);
  - `assessment-work-bar.tsx` (`TimerPill`, `RecordingIndicator`);
  - `assessment-submission-scene.tsx`.
- `src/app/dashboard/actions.ts` (L456–770): candidate actions.
- The candidate full-screen flow conventions: success screens have no gray card, one CTA and no back arrow.
- `use-audio-level.ts`, `mic-level-meter.tsx`, `play-chime.ts`.

## Design

### Journey

```text
invited ──accept (brief → terms → ready)──► ready ──pre-flight──► Start ──► in_progress
                                                                          │  case notes (reading)
                                                                          │  [Answer call] ─► live call ─► ended
                                                                          ▼
                                                           collect ─► submitted ─► (evals) ─► completed by org
```

### Accept (invited → ready)

`assessment-acceptance.tsx` switches on kind. For a simulation it has the same three-step shape with different content:

1. **Brief.** The role assessment's title plus a short *what this is*: "You'll take a live practice call from a customer, played by an AI. You'll have *N* minutes: a few to read the case notes, then the call (up to *M* minutes). Use headphones if you can."
   - It deliberately does **not** show the case notes, so the clock stays fair: nobody gets to read the policies for days.
   - Just the role, the format and the time.
2. **Terms.** The simulation disclosure (05) plus the single consent checkbox, and "Request an adjustment".
   - There is **no GitHub step**. The `TermsFooter`'s GitHub connect is code-only.
3. **Set up** becomes **You're ready**. There is nothing to provision. `acceptAssessment` for a simulation:
   - stamps the disclosure and consent versions;
   - moves `invited → accepted → ready` in one transaction through `transition-assessment.ts` (the state machine already allows `accepted → ready`);
   - sets `startBy` from `startWindowHours`;
   - emits `assessment/start-window.opened` so the existing expire-unstarted workflow runs.
   - The candidate lands straight on the start screen.

### Start screen (ready)

`assessment-start-screen.tsx` switches on kind. Simulation content:

- "Start by *date*" (existing), the time limit, and the one-line essentials from 05: *AI caller · recorded · transcript evaluated by AI*.
- **Pre-flight**, as a checklist that must pass before Start is enabled. This is the simulation variant of `recording-setup-screen.tsx`, as a sibling component `simulation-preflight.tsx`:
  1. **Microphone**: grant permission; a live level meter (`mic-level-meter.tsx`); a device picker if there is more than one.
  2. **Speaker**: play a short sample of the *assigned voice*, from the pre-rendered file (04), and ask "Can you hear this?" (Yes / Not yet). This also warms up autoplay permission.
  3. **Headphones**: a recommendation, or a requirement if 01 found echo unmanageable. The candidate confirms "I'm using headphones" or "I'll use speakers". The answer is stored as an event on start, for the recruiter's context only.
  4. **Browser support**: `AudioWorklet`, `MediaRecorder` with an audio mime, and WebSocket reachability. A cheap `ping` against the relay with a pre-flight token proves the socket path isn't blocked by a corporate proxy *before* the clock starts.
  5. **Quiet space**: a reminder, not a check.
- **Start** calls `startAssessment`. For a simulation, the service:
  - checks the pre-flight flags the client passes (advisory);
  - sets `dueAt = now + timeLimitMinutes`;
  - moves `ready → in_progress`;
  - emits `assessment/clock.started` (enforce-deadline is reused as is).
  - It is not optimistic, because it starts a clock (the timer exception).

### In progress: the workspace

A full-screen candidate layout, the same chrome family as the code work screen. `assessment-work-screen.tsx` switches on kind and renders `simulation-workspace.tsx`:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Kismet · Double-charged subscription           ⏱ 17:42   ● Recording (live)  │  ← assessment-work-bar (TimerPill, RecordingIndicator)
├──────────────────────────────┬───────────────────────────────────────────────┤
│ CASE NOTES                   │                                               │
│ You're a Tier 1 agent at …   │              Dana Ortiz                        │
│                              │              AI caller · Billing               │
│ What the ticket shows        │                                               │
│ …                            │           ◉  (pulses when Dana speaks)        │
│ Policies                     │                                               │
│ • Refunds within 30 days …   │              04:12 / up to 08:00               │
│ You can offer                │                                               │
│ • Refund the duplicate …     │     [ Mute ]    [ Captions ]    [ End call ]   │
│ You can't offer              │                                               │
│ • Cash compensation          │   ▸ You · ▮▮▮▯▯  (your mic level)             │
└──────────────────────────────┴───────────────────────────────────────────────┘
```

Sub-components:

- **`SimulationCaseNotes`**. Renders `toCandidateSimulationExercise` (02) only: role, situation, policies (markdown), can and can't offer. It is readable throughout the call, since a real agent has their notes open. There are no persona internals, because the payload doesn't contain them.
- **`SimulationCallPanel`**: a discriminated union on `SimulationCallState` (03).
  - `idle` (pre-call): "Incoming call from Dana Ortiz". A ring (`play-chime.ts` gains a ring variant) and **Answer**.
    - The call does **not** auto-connect on Start, so the candidate chooses when to answer after reading.
    - It auto-answers when time left reaches the call cap plus `SIMULATION_AUTO_ANSWER_BUFFER_SECONDS`, so a candidate can't read out the clock and miss the call. They are warned 60 s before with "The call will connect in 1 minute".
  - `connecting`: "Connecting…", with a timeout → `failed`.
  - `live`:
    - caller name;
    - a speaking pulse driven by playback level;
    - elapsed / cap;
    - Mute (the mic sends silence frames, and the button warns "The caller can't hear you");
    - Captions toggle;
    - End call (confirm: "End the call? This finishes your assessment.");
    - the candidate's own level meter.
  - `reconnecting`: "Reconnecting… stay on the page". The case notes stay usable.
  - `ended`: straight to collect (below).
  - `failed`: "We couldn't connect the call." Offers **Try again** before the persona has spoken, or **Rejoin** after. Also "If this keeps happening, [request an adjustment]".
- **Captions** (`SimulationCaptions`). Off by default and one toggle away. When on, it shows the **caller's** speech only, from `caption` frames, as live-updating lines.
  - The candidate's own speech is never captioned back to them, because it's distracting and it shows ASR errors mid-call.
  - This is an accessibility aid, and the recruiter sees whether it was on (an event).
- The **work bar** reuses `TimerPill` as is. `RecordingIndicator` gets an audio variant ("Recording call", shown only while the call is live; before that, "Recording starts when you answer").

Keyboard:
- `Space` push-to-mute toggle, only when focus is not in the notes.
- `Esc` does not hang up.

### Ending and collecting

The call ending **is** the submission. There is no Submit button on a simulation.

`collectSimulationAssessment` (the 02 stub, now filled in) is called from:
- **the hub** (03), when the call ends for any reason while the assessment is `in_progress`;
- **the deadline** (enforce-deadline at `dueAt`), which calls the external end first if the call is live, then collects;
- **the candidate** pressing "Finish without calling", a secondary link in the pre-call state with a confirm ("You'll finish without taking the call. This can't be undone."). This is for someone who reads the notes and decides to stop.

In one transaction it:
1. locks the assessment. If it is already `submitted`, it is a no-op (idempotent: the hub, the deadline and the client can race);
2. ends any live conversation (`end-simulation-call.ts`) with the right reason, if the caller isn't the hub;
3. transitions `in_progress → submitted` and stamps `collectionReason` with the existing `AssessmentCollectionReason`: `submitted` for any hang-up or the call cap, `time_expired` for the deadline;
4. emits `assessment/evals.requested { headSha: null }` and `assessment-recording/recording.finalize`.

It never emits freeze, reconcile, prompt scoring, follow-up or collaborator downgrade.

The client moves to `assessment-submission-scene.tsx` with simulation copy: "Call finished. The hiring team will review the recording and transcript." It follows the success-screen rules (no gray card, one CTA, no back arrow).

### Interruptions and edge cases

| Situation | Behaviour |
|---|---|
| Reload mid-call | The page loads `in_progress` with a conversation `live` or `pending` → the call panel shows `reconnecting` and resumes (03). The recording opens a new take (06) |
| Close the tab and come back later, clock still running | The same resume via `startSimulationCall`. The persona hears the "line dropped" note. The gap is visible to the recruiter |
| Clock runs out mid-call | The wrap-up note at cap − 60 s (CallClock uses `min(cap, dueAt)`) → a natural goodbye → `time_expired` → collect |
| Never answers | Auto-answer (above). If they're gone entirely, the deadline collects with no conversation, and the eval settles `not_assessable` (09) |
| Provider down at Answer | `failed` with Try again. The persona never spoke, so the conversation stays `pending`. If it is still down near the deadline, the recruiter sees "The call could not connect (provider outage)" from the events, and can cancel and reissue. The candidate is told the same |
| Second tab | The existing second-tab handling for the page; the call is `superseded` in the old tab (03) |
| Mic permission revoked mid-call | Muted; a banner "Microphone access was turned off"; a re-grant button |
| Candidate withdraws consent (05 open question) | "Stop and withdraw" under the End-call menu → cancels the attempt via the existing cancel path. The call ends `cancelled` and audio is purged immediately |

### Candidate list and cards

The candidate's assessments list and the panel switch on kind for the subtitle ("Job simulation · 20 min") and hide repo and tooling cards (`repository-tool-card.tsx`, `own-harness-tool-card.tsx`, `ai-key-card.tsx`, `follow-up-card.tsx`) via the kind policy.

### Loading skeletons

- The simulation workspace is a new shape, so it gets its own skeleton, rendered by the page's `loading.tsx` when the kind is known from the pending-nav store's entry.
- If the kind isn't known at navigation time, the existing work-screen skeleton is the fallback.
- New shell pages need a skeleton-map entry (the optimistic-navigation rule). The workspace is the existing route with a new body, so no new route is added.

## Constants

| Constant (`src/lib/constants/simulations.ts`) | Value | Why |
|---|---|---|
| `SIMULATION_AUTO_ANSWER_BUFFER_SECONDS` | 60 | The call always gets its full cap |
| `SIMULATION_AUTO_ANSWER_WARNING_SECONDS` | 60 | A warning before the auto-answer |
| `SIMULATION_CONNECT_TIMEOUT_MS` | 10_000 | Then `failed` |
| `SIMULATION_PREFLIGHT_TOKEN_TTL_SECONDS` | 60 | Socket reachability ping only |

## Schema changes

None beyond 02–06.

## Files added / changed

| File | Change |
|---|---|
| `.../[assessmentId]/components/candidate-assessment-screen.tsx`, `candidate-assessment-panel.tsx` | Kind switch |
| `.../[assessmentId]/components/assessment-acceptance.tsx` | Simulation steps; no GitHub |
| `.../[assessmentId]/components/assessment-start-screen.tsx` + `simulation-preflight.tsx` (new) | Pre-flight |
| `.../[assessmentId]/components/assessment-work-screen.tsx` | Kind switch |
| `.../[assessmentId]/components/simulation-workspace.tsx` (new) + `simulation-case-notes.tsx`, `simulation-call-panel.tsx`, `simulation-captions.tsx` | Workspace |
| `.../[assessmentId]/components/assessment-work-bar.tsx` | Audio recording indicator |
| `.../[assessmentId]/components/assessment-submission-scene.tsx` | Simulation copy |
| `.../[assessmentId]/loading.tsx` | Simulation skeleton branch |
| `src/lib/helpers/common/play-chime.ts` | Ring variant |
| `src/server/services/assessments/accept-assessment.ts` | Simulation branch filled in |
| `src/server/services/assessments/start-assessment.ts` | Simulation branch filled in |
| `src/server/services/assessments/collect-simulation-assessment.ts` | Filled in |
| `src/server/services/assessments/enforce-assessment-deadline.ts`, `cancel-assessment.ts` | Call the external end for simulations |
| `src/server/services/simulations/check-simulation-preflight.ts` | Pre-flight token + ping |
| `src/app/dashboard/actions.ts` | `finishSimulationWithoutCall`, `checkSimulationPreflight` |
| `src/lib/constants/assessment-kinds.ts` | `SIMULATION_KIND_ENABLED = true` (gated on 05 legal review) |
| `tests/unit/assessments/*` | Simulation transitions (accept → ready in one go; collect idempotency; deadline with and without a live call); auto-answer timing maths |
