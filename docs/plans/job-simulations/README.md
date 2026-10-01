# Job simulations — assessments that aren't code

Plan series for turning "assessment" from *one thing* (a coding task in a GitHub repo) into a **kind** with more than one shape, and for building the first new kind: a **job simulation** in which the candidate takes a **live voice call from an AI customer** inside the browser.

Docs are split by concern, not by PR, and are in build order. PRs group a few docs each (see Build order).

## Why

Kismet assesses engineers by what they build. Most of the hiring our customers do is not engineering: support, success, sales, operations. The incumbents for those roles (SHL, Harver, Vervoe, HireVue's Virtual Job Tryout) run **scripted** simulations, either pick-the-best-reply chats or pre-recorded calls answered by clicking. The new entrants (TestGorilla's AI job simulations, the AI interviewers like micro1, Alex and Ribbon) have a talking AI but **no workspace around it**.

Nobody does the obvious thing well: a customer who **reacts to what the candidate actually says**, inside a realistic workspace, with everything captured and a replayable, evidence-cited report. That product is what this series builds, starting with the smallest honest slice.

## v1 scope — the only thing built first

> A candidate opens the assessment, shares their screen and camera, reads a short case brief, answers an incoming call, and talks, out loud and in real time, to an angry customer played by a voice model. The screen, camera and call audio are recorded from Start to the end, and the call is transcribed. The recruiter watches it back, reads the transcript, and sees an evidence-cited evaluation.

That is all v1 is. There is **no** email writing, chat queue, mock CRM, knowledge-base lookup, multi-step scenario, identity check or AI interviewer in v1. The architecture leaves room for all of them ([11](11-future-exercises.md)); none is built.

The case brief is the one exception, and it is part of the call, not a second task. Without it the candidate cannot know what they are allowed to offer. It is a static read-only panel beside the call.

## Architecture in one picture

```text
                    role_assessment.kind ─┬─ code        (today: GitHub repo, harness, commits)
                                          └─ simulation  (new: browser-hosted exercises)
                                                   │
                                   role_assessment.exercises  (jsonb, zod discriminated union)
                                                   └─ voice_call  (v1's only exercise type)
                                                        scenario: candidate brief, persona, hidden facts,
                                                                  resolution, must-dos, voice, call cap

 Candidate browser (Next.js page)                 Hono server (Bun, long-lived)               Google
 ┌──────────────────────────────┐  wss (our      ┌───────────────────────────────┐  wss      ┌─────────────┐
 │ case brief │ call │ camera   │  protocol)     │ simulation-call relay         │ (API key) │ Gemini Live │
 │ mic ─► AudioWorklet 16k PCM ─┼───────────────►│  auth: signed call token      │──────────►│ gemini-3.8- │
 │ speaker ◄─ 24k PCM playback ◄┼────────────────┤  persona prompt (server-only) │◄──────────│ live        │
 │ mic + playback ─► call mix   │  turns, state  │  writes turns + events to PG  │           └─────────────┘
 │ screen + mix, camera ─►      │                │  enforces cap / dueAt / hangup│
 │   segmented recorder         │                │                               │
 └────────┬─────────────────────┘                └──────────────┬────────────────┘
          │ signed PUT (60 s screen + camera segments)          │ usage → llm_usage
          ▼                                                     ▼
   Supabase Storage  ◄── existing recording tables ──►  simulation_conversation / _turn / _event
                                                                │  collect → evals.requested
                                                                ▼
                                           customer_conversation eval (text judge over U: turns)
                                                                ▼
                                           answer board: Call card + sheet (screen/face player + synced transcript)
```

## Principles

1. **Kind is the top axis; everything code-specific hangs off `code`.** GitHub, environment, harness, head SHA, follow-up sandbox and code evals are *code-kind policy*. A simulation never touches Octokit.
2. **Exercises are data, not tables.** A simulation's content is a versioned jsonb array of typed exercises, snapshotted at issue like follow-up questions. A new exercise type is a zod variant plus a runtime, not a migration.
3. **The server owns the call.** Audio goes through our relay, not browser-direct to Google. The persona prompt never reaches the browser, the transcript is written by the server (so the candidate cannot forge what gets scored), and caps and deadlines are enforced where the candidate can't touch them.
4. **The browser owns the recording.** Only the browser knows what the candidate actually *saw* and *heard* (playback is buffered, and barge-in truncates it), so the screen, the camera and the mixed call audio are recorded client-side through the existing segmented recorder, as one work-session take.
5. **Score the words, never the voice or the face.** The eval reads the transcript only. No accent, tone, emotion, face or fluency scoring (EU AI Act emotion ban, Illinois AI Video Interview Act and BIPA, California FEHA regulations). The screen and camera are for the hiring team to watch, and are never sent to a model. The persona reacts to *what is said*, not to how the candidate sounds.
6. **Evals are advisory.** As everywhere in Kismet: scores recommend, a person decides, no auto-reject.
7. **Provider behind a seam.** Gemini Live first (we already hold a paid Gemini key and client). OpenAI Realtime or ElevenLabs can replace it behind the relay's provider adapter without touching the browser protocol.

## Docs

| Doc | Concern |
|---|---|
| [01 — Voice spike](01-voice-spike.md) | A dev-only voice lab that proves the loop before anything is designed around it. It has go/no-go criteria on realism, latency, barge-in, transcription, tools and session limits. |
| [02 — Assessment kinds](02-assessment-kinds.md) | The `kind` axis: schema, the kind policy registry, the exercise container, kind-aware lifecycle seams, and gating the code-only surfaces. |
| [03 — Scenario authoring](03-scenario-authoring.md) | **UI-first.** The `voice_call` exercise schema, voices, starter templates, the studio editor, the wizard's Scenario step, and the shared case-notes panel. Switches the kind on outside production. |
| [04 — Candidate workspace](04-candidate-workspace.md) | **UI-first.** The candidate journey end to end: accept (no GitHub) → ready → pre-flight → Start → the call → auto-collect → done, built against a call controller, with a dev-only demo route that scripts every call state. Ships the consent copy. |
| [05 — Persona prompt](05-persona-prompt.md) | The pure compiler that turns an exercise into a persona prompt, the fixed guardrails, and the persona's tools (`end_call`, `set_mood`). |
| [06 — Conversation runtime](06-conversation-runtime.md) | The Hono relay, the browser↔relay protocol, the Gemini Live adapter, session management (resumption, caps, hang-up), persistence of conversations, turns and events, usage, and the client audio engine. Wires 04's workspace to a real call and adds the recruiter's Test call. |
| [07 — Consent and safeguards](07-consent-and-safeguards.md) | The disclosure and consent copy (04 renders it), the data flow to Google, accommodations, what we refuse to infer, retention, and abuse and cost caps. Holds the legal review. |
| [08 — Call audio in the recording](08-call-recording.md) | Wiring the caller's playback into the screen recording's audio mix, and the simulation markers on the player's timeline. The screen + camera recording itself shipped with 04. |
| [09 — Recruiter review](09-recruiter-review.md) | The answer board for a simulation: the Call card, and a sheet with the player and a synced transcript, plus lists, cards and the person page. Turns the kind on in production. |
| [10 — Call evaluation](10-call-evaluation.md) | Making the eval pipeline kind-aware, plus the `customer_conversation` eval: dimensions, must-do checks, `U:` evidence keys, eligibility, call metrics and calibration. |
| [11 — Future exercises](11-future-exercises.md) | Not built. How chat, email, ticket queue/mock helpdesk, multi-exercise sequences, the AI interviewer, identity checks and grounded scenarios plug in. |

### Build order

Build order is 01 → 10.

- **01 gates everything**, because its findings can change the provider, the model or the relay decision.
- **03 and 04 are UI-first.** Neither needs the voice runtime: authoring is plain forms, and the candidate call panel renders from a `SimulationCallController`. 04 ships a dev-only demo route with a scripted controller, so every call state can be reviewed before a real call exists. 06's `useSimulationCall` returns the same type and slots in.
- **The kind stays off in production** until 09: `SIMULATION_KIND_ENABLED` is `false` in 02, on outside production from 03, and `true` in 09 once 07's legal review is done.
- **09 lands before 10**, so recruiters can listen to calls before AI scoring exists.

Suggested PR grouping:

| PR | Docs | Lands |
|---|---|---|
| 1 | 01 + 02 | Voice lab, the kind axis |
| 2 | 03 + 04 | All the authoring and candidate UI, demo route, consent copy |
| 3 | 05 + 06 | Real calls, the Test call |
| 4 | 07 + 08 | Safeguards, retention, the caller's voice in the recording |
| 5 | 09 | Recruiter review; the kind goes live |
| 6 | 10 | The call eval |

Where a doc and this README disagree, the doc wins.

**Status.** PR1 landed only 02's schema and migration; 01 (the voice lab) is not built. PR2 recovered the rest of 02 and shipped 03 and 04, including the screen + camera recording from Start (08's *As built* lists what that took from 08). Each of those docs opens with an *As built* section listing where the build differs from its design. PR3 shipped 05 and 06, including the recruiter's Test call, which replaces 01's lab: candidate calls are now live, with the caller's voice mixed into the recording (08). The persona voices are **provisional** Gemini voices, pending Test-call findings.

## Decisions

| Decision | Status |
|---|---|
| New top-level axis `assessment_kind` = `code` \| `simulation`, pinned at issue, immutable after a role assessment is created | Proposed |
| A simulation is an ordered list of **exercises** in jsonb (`role_assessment.exercises`), snapshotted to `assessment.exercises` at issue. v1 validates exactly one `voice_call` exercise | Proposed |
| Simulations are always `format = timed` (ready → Start → clock). Kind-specific time-limit bounds of 10–45 min | Proposed |
| **Relay** the call through the Hono server (a WebSocket, as the copilot does), not browser-direct with an ephemeral Gemini token | Proposed; 01 confirms latency is acceptable |
| **Gemini Live `gemini-3.8-live`** is the first voice provider, behind a provider adapter | Proposed; 01 decides |
| The server writes the transcript (from Gemini's input and output transcription). The browser records the mixed audio | Proposed |
| Record the **entire screen, the camera and the mixed call audio** from Start to collection, as the work-session take. The camera and screen are for human review only | Built (PR 2); the caller's voice lands with 06/08 |
| One call per exercise. A dropped connection resumes the *same* call; hanging up ends it, and there is no redial | Proposed |
| Ending the call collects the assessment. There is no separate Submit | Proposed |
| New eval `customer_conversation`, which reads the transcript only. Must-do checks are scored alongside the dimensions | Proposed |
| `assessment_eval_run.head_sha` becomes nullable, with a `NULLS NOT DISTINCT` idempotency key | Proposed |
| Affective dialog (the model adapting to the candidate's vocal emotion) is **off** | Proposed; legal review (07) |
| English only in v1 | Proposed |

## Invariants

- A `simulation` assessment never reads or writes GitHub, `assessment_repository`, the harness, sandboxes or `submission_head_sha`.
- The persona system prompt and hidden facts never leave the server, neither to the candidate's browser nor into the candidate-facing payloads.
- What gets scored is the server-written transcript. Anything the browser sends about the conversation is advisory.
- Every simulation attempt pins its scenario at issue. Editing the scenario later never changes a call already sent.
- No candidate audio is used to infer emotion, personality, accent or identity.
- Camera and screen footage is never sent to any model. It is watched only by the hiring team.

## Open questions

- **Provider and latency.** 01 decides; the relay decision is reopened only if the relay hop alone breaks the latency target.
- **Legal review of the disclosure, the in-call AI deflection and NYC LL144 applicability.** This gates enabling the kind in production (07, flipped in 09).
- **Headphones:** recommended or required? It depends on 01's echo result (04).
- **Should `set_mood` exist?** It depends on 01's reliability result (05, 09, 10).

## Not in this series

Chat, email reply, ticket queue / mock helpdesk, multi-exercise sequences, the AI interviewer, identity checks, multilingual, AI-drafted scenarios and a scenario library. [11](11-future-exercises.md) sketches each against the seams v1 leaves. Real telephony (PSTN, Twilio, SendBlue) is not planned: the call lives in the browser.

## Glossary

- **Kind:** what an assessment *is*: `code` or `simulation`. Distinct from *format* (take-home or timed, the clock policy) and *environment* (where code is written, which is code-only).
- **Simulation:** an assessment made of exercises the candidate completes inside Kismet's own candidate page.
- **Exercise:** one typed task inside a simulation. v1 has one type, `voice_call`. Later types include `chat`, `email_reply` and `ticket_queue`.
- **Scenario:** the content of a `voice_call` exercise: the candidate brief, persona, hidden facts, resolution, must-dos, voice and call cap.
- **Persona:** the character the voice model plays (v1: a customer).
- **Candidate brief:** the read-only case notes the candidate sees: who they are, the company, what they can offer.
- **Hidden facts:** things the persona knows and reveals only when asked properly, such as an order number or what went wrong.
- **Must-do:** a recruiter-written behavioural check, scored met / partly / missed with a citation. Example: "Verifies the account holder before discussing billing".
- **Conversation:** one live call, a `simulation_conversation` row. It survives reconnects.
- **Turn:** one uninterrupted stretch of one speaker (`simulation_conversation_turn`), cited as `U:<ordinal>`.
- **Relay:** the Hono WebSocket route that sits between the browser and the voice provider.
- **Call cap:** the most minutes one call may run: `min(exercise.maxCallMinutes, time left on the clock)`.
- **Test call:** a recruiter's preview call against a draft scenario (`purpose = preview`), launched from the studio (06). Never tied to an assessment.
- **Call controller:** the `SimulationCallController` the candidate call panel renders from: scripted in 04's demo route, real from 06's `useSimulationCall`.
