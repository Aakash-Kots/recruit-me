# 04 — Candidate workspace

Series: [README](README.md)

## As built

Landed in PR2. Where this section and the design below disagree, this section is true:

- **Finish without calling reuses `submitAssessmentWork`** (submit → `collectAssessment` → the kind switch → `collectSimulationAssessment`). There is no `finishSimulationWithoutCall` action.
- **Disclosure and consent resolvers are simulation-specific**: `resolveSimulationDisclosure(version)` and `resolveSimulationCallRecordingConsent(version)` in `src/lib/helpers/simulations/`. They are used wherever a simulation row is read. The coding task's resolvers are untouched, and the code-only readers stay behind `requireCodeAssessment`.
- **The controller arrives through context**: `SimulationCallControllerContext` in `src/hooks/use-simulation-call-controller.ts`, `null` by default. With no controller, the panel shows the pre-call state with no Answer and no auto-answer. The demo route provides a scripted one (`use-simulation-demo-call-controller.ts`); 06 provides `useSimulationCall`.
- **Headphones are asked but not stored.** The pre-flight records the answer locally only; 06 persists it once it has an event table.
- **No kind-aware skeleton.** The pending-nav store carries only a pathname, so the generic `[assessmentId]/loading.tsx` stays.
- **No submission-scene beats for a simulation.** Finishing goes straight to the receipt, with simulation copy.
- **The screen, camera and mic are recorded from Start**, as the work-session take, exactly like a timed code assessment. Every simulation pins `screen_recording_required = true` at issue. The pre-flight shares the entire screen and the camera and captures the mic. Start requires a live take. The workspace shows the camera self-view, and the work bar shows `RecordingIndicator`. Collect emits the recording finalize. The camera and screen are for the hiring team only and are never sent to a model. See 08's *As built*.
- **Disclosure and consent are V2**, naming the screen, camera and microphone recording from Start. V1 stays for attempts already stamped under it.
- **A reopened tab shows the pre-flight in Resume mode**: the screen, camera and mic rows only, with no audio checks. `assessment-recording-host.tsx` renders `SimulationPreflight` in Resume mode for a simulation and `RecordingSetupScreen` for code.
- **The demo route** is `/dashboard/assessments/simulation-demo`, with `stage` and `call` search params that cover every candidate stage and call state.


## Context

This is the doc that makes v1 real for a candidate: open the invite, understand what's about to happen, check the mic, press Start, read the case notes, **answer the call**, talk it through, hang up, and be done.

It is the second **UI-first** doc. It lands straight after 03 and does not wait for the voice runtime:

- It builds every candidate screen, and the lifecycle branches 02 stubbed that don't need a call (accept, start, and collect without a call).
- The call panel is a **pure component over a controller** (`SimulationCallController`). Here, a dev-only demo route drives it with a scripted controller, so every call state (ringing, live, reconnecting, failed, ended) can be built and reviewed without a voice model. 06 plugs the real controller, `useSimulationCall`, into the same props.
- The disclosure and consent copy that the Terms step renders ships here. 07 remains the spec for the words and owns their legal review.

What later docs add to these screens:

| Doc | Adds |
|---|---|
| 06 | The real call: Answer connects, the hub collects when the call ends, the pre-flight socket check, and cancel/deadline ending a live call |
| 07 | "Request an adjustment" links, and "Stop and withdraw" if the open question lands yes |
| 08 | The caller's voice in the recording's audio mix, and simulation markers on the player (the recording itself shipped here) |
| 10 | The `evals.requested` emission at collect |

## Depends on

- 02: the kind gates, the candidate projection (`toCandidateSimulationExercise`), the `collectSimulationAssessment` stub.
- 03: `SimulationCaseNotes`, the voice samples in `public/simulation-voices/`, `SIMULATION_KIND_ENABLED` on in dev.
- 07: the disclosure and consent copy (the spec; implemented here).
- `src/app/dashboard/(shell)/assessments/[assessmentId]/components/`:
  - `candidate-assessment-screen.tsx` and `candidate-assessment-panel.tsx` (status switch);
  - `assessment-acceptance.tsx` (Brief → Terms → Set up);
  - `assessment-start-screen.tsx`;
  - `recording-setup-screen.tsx` (A4 pre-flight);
  - `assessment-work-bar.tsx` (`TimerPill`);
  - `assessment-submission-scene.tsx`.
- `src/app/dashboard/(shell)/assessments/timed-demo/`: the pattern for a dev-only, fixture-driven walk through the candidate screens.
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
2. **Terms.** The simulation disclosure plus the single consent checkbox, with the copy exactly as specified in 07.
   - There is **no GitHub step**. The `TermsFooter`'s GitHub connect is code-only.
3. **Set up** becomes **You're ready**. There is nothing to provision. `acceptAssessment` for a simulation:
   - stamps the disclosure and consent versions;
   - moves `invited → accepted → ready` in one transaction through `transition-assessment.ts` (the state machine already allows `accepted → ready`);
   - sets `startBy` from `startWindowHours`;
   - emits `assessment/start-window.opened` so the existing expire-unstarted workflow runs.
   - The candidate lands straight on the start screen.

**Disclosure and consent, as code.** 07 specifies the words. This doc ships them:
- `SIMULATION_DISCLOSURES` and `SIMULATION_CALL_RECORDING_CONSENTS` (V2 current, V1 kept for stamped attempts) in `src/lib/constants/simulations.ts`, with the TS enums `SimulationDisclosureVersion` and `SimulationCallRecordingConsentVersion`.
- They are stamped in the **existing** `assessment.disclosure_version` and `recording_consent_version` / `_at` integer columns, interpreted by kind.
- `resolveSimulationDisclosure(version)` and `resolveSimulationCallRecordingConsent(version)` in `src/lib/helpers/simulations/` read a simulation's stamps. `load-assessment.ts` switches on kind and calls them for a simulation, the code resolvers otherwise.

### Start screen (ready)

`assessment-start-screen.tsx` switches on kind. Simulation content:

- "Start by *date*" (existing), the time limit, and the one-line essentials from 07: *AI caller · screen and camera recorded · transcript evaluated by AI*.
- **Pre-flight**, as a checklist that must pass before Start is enabled. This is the simulation variant of `recording-setup-screen.tsx`, as a sibling component `simulation-preflight.tsx`:
  1. **Screen**: share the **entire screen** (a window or tab is refused, as in A4).
  2. **Camera**: a live self-view and a "My face is visible" confirmation. It is self-attested; there is no face detection.
  3. **Microphone**: a live level meter (`mic-level-meter.tsx`) and a device picker if there is more than one. The mic feeds the recording's audio mix (`callAudioMix` in the recording store), which 06's call engine also plays the caller into.
  4. **Speaker**: play a short sample of the *assigned voice*, from the pre-rendered file (03), and ask "Can you hear this?" (Yes / Not yet). This also warms up autoplay permission.
  5. **Headphones**: a recommendation, or a requirement if 01 found echo unmanageable. The candidate confirms "I'm using headphones" or "I'll use speakers". The answer is stored as an event on start, for the recruiter's context only.
  6. **Browser support**: screen capture, `AudioWorklet` and `MediaRecorder`. 06 adds a relay reachability check to this item.
  7. **Quiet space**: a reminder, not a check.
- Pressing **Start** resumes the audio mix (it must start inside a click), starts the recorder, then calls `startAssessment`. Nothing is recorded before Start.
- **Start** calls `startAssessment`. For a simulation, the service:
  - refuses without a live work-session take (`AssessmentRecordingNotLiveError`), as for a timed code assessment;
  - sets `dueAt = now + timeLimitMinutes`;
  - moves `ready → in_progress`;
  - emits `assessment/clock.started` (enforce-deadline is reused as is).
  - It is not optimistic, because it starts a clock (the timer exception).

### In progress: the workspace

A full-screen candidate layout, the same chrome family as the code work screen. `assessment-work-screen.tsx` switches on kind and renders `simulation-workspace.tsx`:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Kismet · Double-charged subscription           ⏱ 17:42   ● REC 02:18         │  ← assessment-work-bar (TimerPill; RecordingIndicator)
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

**The controller seam.** The workspace never talks to audio or sockets. It takes a controller:

```ts
/** Everything the call panel reads and can do; 06's useSimulationCall and the demo both provide one. */
export type SimulationCallController = {
  state: SimulationCallState;
  captions: SimulationCaptionLine[];
  muted: boolean;
  answer: () => void;
  hangUp: () => void;
  setMuted: (muted: boolean) => void;
};
```

`SimulationCallState` is defined here, in `src/lib/types/simulations.ts`, as a discriminated union:
- `idle`
- `connecting`
- `live { startedAt, callCapEndsAt, personaSpeaking, candidateSpeaking }`
- `reconnecting`
- `ended { reason }`
- `failed { code, personaHasSpoken }`
- `superseded`

06's engine produces exactly this union. Until 06, the real workspace has no controller. It renders the pre-call state without Answer or auto-answer, so "Finish without calling" is its only exit. The demo route (below) exercises everything else.

Sub-components:

- **`SimulationCaseNotes`** (from 03). It is readable throughout the call, since a real agent has their notes open. There are no persona internals, because the projection doesn't contain them.
- **`SimulationCallPanel`**: switches on `controller.state`.
  - `idle` (pre-call): "Incoming call from Dana Ortiz". A ring (`play-chime.ts` gains a ring variant) and **Answer**.
    - The call does **not** auto-connect on Start, so the candidate chooses when to answer after reading.
    - It auto-answers when time left reaches the call cap plus `SIMULATION_AUTO_ANSWER_BUFFER_SECONDS`, so a candidate can't read out the clock and miss the call. They are warned 60 s before with "The call will connect in 1 minute". The timing is a pure helper, `resolveSimulationAutoAnswerAt`.
  - `connecting`: "Connecting…".
  - `live`:
    - caller name;
    - a speaking pulse driven by `personaSpeaking`;
    - elapsed / cap;
    - Mute (the button warns "The caller can't hear you");
    - Captions toggle;
    - End call (confirm: "End the call? This finishes your assessment.");
    - the candidate's own level meter.
  - `reconnecting`: "Reconnecting… stay on the page". The case notes stay usable.
  - `ended`: straight to the submission scene (below).
  - `failed`: "We couldn't connect the call." Offers **Try again** when `personaHasSpoken` is false, or **Rejoin** when it is true.
  - `superseded`: "This call continued in another tab."
- **Captions** (`SimulationCaptions`). Off by default and one toggle away. When on, it shows `controller.captions`: the **caller's** speech only, as live-updating lines.
  - The candidate's own speech is never captioned back to them, because it's distracting and it shows ASR errors mid-call.
  - This is an accessibility aid, and the recruiter sees whether it was on (an event, written once 06 exists).
- The **work bar** reuses `TimerPill` and `RecordingIndicator` as is. The camera self-view sits above the call panel.

Keyboard:
- `Space` push-to-mute toggle, only when focus is not in the notes.
- `Esc` does not hang up.

### Demo route

`src/app/dashboard/(shell)/assessments/simulation-demo/`, a sibling of `timed-demo` built the same way:
- `notFound()` in production (Next inlines `NODE_ENV`, so a production build never serves it);
- hardcoded fixtures from the "Double-charged subscription" template (03);
- the real `CandidateAssessmentScreen` components, not copies.

`simulation-demo-controls.tsx` picks:
- the **step**: invite brief, terms, ready, pre-flight, workspace, submitted;
- the **call state**: every `SimulationCallState` variant, plus "auto-answer warning" and "mic permission revoked".

A scripted controller in the demo's own `components/` plays a canned caption timeline in the `live` state and moves through the states on Answer and End call. It is dev-only and never imported outside the demo route. This is where 04's UI is reviewed before 06 exists.

### Ending and collecting

The call ending **is** the submission. There is no Submit button on a simulation.

`collectSimulationAssessment` (the 02 stub) is filled in here. In 04 it is called from:
- **the candidate** pressing "Finish without calling", a secondary link in the pre-call state with a confirm ("You'll finish without taking the call. This can't be undone."). This is for someone who reads the notes and decides to stop;
- **the deadline** (enforce-deadline at `dueAt`).

06 adds the hub as a third caller, for when the call ends.

In one transaction it:
1. locks the assessment. If it is already `submitted`, it is a no-op (idempotent: the hub, the deadline and the client can race);
2. transitions `in_progress → submitted` and stamps `collectionReason` with the existing `AssessmentCollectionReason`: `submitted` for a hang-up, the call cap or Finish without calling, and `time_expired` for the deadline.

It never emits freeze, reconcile, prompt scoring, follow-up or collaborator downgrade. The later steps are added by their docs: ending a live call (06), recording finalize (08) and `evals.requested { headSha: null }` (10).

The client moves to `assessment-submission-scene.tsx` with simulation copy: "Call finished. The hiring team will review the recording and transcript." It follows the success-screen rules (no gray card, one CTA, no back arrow).

### Interruptions and edge cases

The panel renders every one of these states from 04, and the demo shows them. The behaviour behind rows marked 06 arrives with the runtime.

| Situation | Behaviour |
|---|---|
| Reload mid-call (06) | The page loads `in_progress` with a conversation `live` or `pending` → the call panel shows `reconnecting` and resumes. The Resume pre-flight re-captures the screen, camera and mic, and the recording opens a new take |
| Close the tab and come back later, clock still running (06) | The same resume via `startSimulationCall`. The persona hears the "line dropped" note. The gap is visible to the recruiter |
| Clock runs out mid-call (06) | The wrap-up note at cap − 60 s (CallClock uses `min(cap, dueAt)`) → a natural goodbye → `time_expired` → collect |
| Never answers | Auto-answer (above). If they're gone entirely, the deadline collects with no conversation, and the eval settles `not_assessable` (10) |
| Provider down at Answer (06) | `failed` with Try again. The persona never spoke, so the conversation stays `pending`. If it is still down near the deadline, the recruiter sees "The call could not connect (provider outage)" from the events, and can cancel and reissue. The candidate is told the same |
| Second tab (06) | The existing second-tab handling for the page; the old tab shows `superseded` |
| Mic permission revoked mid-call | Muted; a banner "Microphone access was turned off"; a re-grant button. The take ends `device_lost`, so the Resume pre-flight re-captures |
| Screen share stopped or camera unplugged | The take ends `device_lost` and the Resume pre-flight asks for the screen and camera again; the clock keeps running |
| Candidate withdraws consent (07 open question) | "Stop and withdraw" under the End-call menu → cancels the attempt via the existing cancel path. The call ends `cancelled` (06) and the recording is purged immediately (08) |

### Candidate list and cards

The candidate's assessments list and the panel switch on kind for the subtitle ("Job simulation · 20 min") and hide repo and tooling cards (`repository-tool-card.tsx`, `own-harness-tool-card.tsx`, `ai-key-card.tsx`, `follow-up-card.tsx`) via the kind policy.

### Loading skeletons

- The simulation workspace is a new shape, so it gets its own skeleton, rendered by the page's `loading.tsx` when the kind is known from the pending-nav store's entry.
- If the kind isn't known at navigation time, the existing work-screen skeleton is the fallback.
- New shell pages need a skeleton-map entry (the optimistic-navigation rule). The workspace is the existing route with a new body, so no new route is added for it. The demo route gets a `loading.tsx` like `timed-demo`'s.

## Constants

| Constant (`src/lib/constants/simulations.ts`) | Value | Why |
|---|---|---|
| `SIMULATION_AUTO_ANSWER_BUFFER_SECONDS` | 60 | The call always gets its full cap |
| `SIMULATION_AUTO_ANSWER_WARNING_SECONDS` | 60 | A warning before the auto-answer |

## Schema changes

None beyond 02.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/types/simulations.ts` | `SimulationCallState`, `SimulationCallController`, `SimulationCaptionLine` |
| `src/lib/enums/simulations.ts` | `SimulationDisclosureVersion`, `SimulationCallRecordingConsentVersion`, `SimulationCallFailureCode` |
| `src/lib/constants/simulations.ts` | `SIMULATION_DISCLOSURES`, `SIMULATION_CALL_RECORDING_CONSENTS`, current versions, the constants above |
| `src/lib/helpers/assessments/resolve-assessment-disclosure.ts`, `resolve-recording-consent.ts` | Kind-aware resolvers |
| Existing `disclosure_version` / `recording_consent_version` readers | Route through the resolvers |
| `src/lib/helpers/simulations/resolve-simulation-auto-answer-at.ts` | Auto-answer timing |
| `.../[assessmentId]/components/candidate-assessment-screen.tsx`, `candidate-assessment-panel.tsx` | Kind switch |
| `.../[assessmentId]/components/assessment-acceptance.tsx` | Simulation steps; no GitHub |
| `.../[assessmentId]/components/assessment-start-screen.tsx` + `simulation-preflight.tsx` (new) | Pre-flight |
| `.../[assessmentId]/components/assessment-work-screen.tsx` | Kind switch |
| `.../[assessmentId]/components/simulation-workspace.tsx` (new) + `simulation-call-panel.tsx`, `simulation-captions.tsx` | Workspace |
| `.../[assessmentId]/components/assessment-submission-scene.tsx` | Simulation copy |
| `.../[assessmentId]/loading.tsx` | Simulation skeleton branch |
| `src/app/dashboard/(shell)/assessments/simulation-demo/` (`page.tsx`, `loading.tsx`, `components/`) | Dev-only demo |
| `src/lib/helpers/common/play-chime.ts` | Ring variant |
| `src/server/services/assessments/accept-assessment.ts` | Simulation branch filled in |
| `src/server/services/assessments/start-assessment.ts` | Simulation branch filled in |
| `src/server/services/assessments/collect-simulation-assessment.ts` | Filled in (transition + reason) |
| `src/server/services/assessments/enforce-assessment-deadline.ts` | Routes simulations to the simulation collect |
| `src/app/dashboard/actions.ts` | `finishSimulationWithoutCall` |
| `tests/unit/assessments/*` | Simulation transitions (accept → ready in one go; collect idempotency; deadline collect); auto-answer timing maths; disclosure resolver per kind |
