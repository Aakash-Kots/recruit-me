# 11 — Future exercises

Series: [README](README.md)

## Context

**Nothing in this doc is built in v1.** It exists so that 02–10 are designed with the next steps in mind, and so a future author can see where each idea plugs in without redesigning the core.

The seams v1 leaves open:

| Seam | Built in | Extended by |
|---|---|---|
| `assessment_kind` + `ASSESSMENT_KIND_POLICIES` | 02 | A new kind (for example `interview`) |
| `exercises` jsonb, discriminated on `type` | 02 | A new exercise type = zod variant + runtime + eval |
| `simulationExercisesSchema.length(1)` | 02 | Relax to an ordered list |
| `simulation_modality` (`voice`) | 06 | `text` for chat |
| `VoiceSessionProvider` | 06 | OpenAI Realtime, ElevenLabs, and so on |
| `injectContext` on the relay | 06 | Workspace events fed to the persona |
| `assessment_eval_run.checks` | 10 | Rubric checks for any exercise |
| `U:` evidence keys | 10 | Chat turns reuse them; new prefixes for emails and tickets |

## Candidates (roughly in the order we'd expect to build them)

### 1. Chat modality (and the accessibility alternative)

The same scenario and persona, over text: a live-chat widget instead of a phone call.

- **Why first.** It is the accommodation for candidates who can't take a voice call (07), and live chat is itself a core support channel. It reuses almost everything.
- **Runtime.**
  - `simulation_modality.text`.
  - The relay gains a text adapter: a streaming chat completion with the same compiled persona prompt, minus the `[phone]` section and plus a `[chat]` section (short messages, typos allowed, no voice cues).
  - Turns are the same table, `U:` keys the same.
  - No audio recording.
  - Could reuse the copilot's streaming plumbing server-side, but it stays on the simulation hub for caps and ending.
- **Exercise.** Either a `modality` field on `voice_call` (renamed `customer_contact`), or a sibling `chat` type sharing the persona schema. Prefer a shared `personaSchema` plus two thin exercise variants, so each keeps its own limits.
- **Eval.** `customer_conversation` works as is. Chat adds typing-speed and response-time metrics as context (never scored against the candidate without a disclosure update).
- **Accommodation wiring.** A recruiter can swap an issued voice attempt to chat for one candidate (it pins a modality override on the assessment).

### 2. Email reply

The candidate reads a customer email thread (optionally the transcript of an earlier call) and writes a reply.

- Static inputs, so no live runtime. The exercise holds `thread[]` (from, sent at, body) plus a candidate brief with policies.
- The candidate UI is a mail-client pane (thread on the left, a rich-text reply on the right) with autosave. Draft keystroke telemetry is out of scope.
- Evidence: a new `R:<paragraph>` prefix into the submitted reply.
- The eval is `written_reply`: tone, accuracy to policy, resolution, structure and clarity, with must-dos in `checks`.

### 3. Ticket queue / mock helpdesk

A small simulated helpdesk: a queue of 3–6 tickets with different urgency, a customer record panel, a knowledge base the candidate searches, and macros.

- This is the "workspace" in its fullest sense, and where Kismet's differentiation is strongest.
- **Workspace state** is a per-attempt server-side document (`simulation_workspace_state`: tickets, statuses, notes, KB search log) plus append-only `simulation_workspace_event`s (opened ticket, searched KB, applied macro, set priority, replied).
- **Evidence.** `W:<event ordinal>` keys. The judge sees the *process*: triage order and KB use, not only outputs.
- **Combined with voice.** A call arrives *while* the candidate works the queue. The relay's `injectContext` tells the persona what the agent just did ("[call note] The agent has opened your account record"), so the caller can react ("Can you see the two charges?"). This is the reason the relay sits server-side (06). Workspace events go to the hub through Redis pub/sub.
- **Content** comes from structured templates (a company, products, policies, KB articles, tickets), later AI-drafted (item 7).

### 4. Multi-exercise sequences

A "day in the life": a voice call, then the follow-up email to the same customer, then a ticket.

- Relax `.length(1)` to `.min(1).max(SIMULATION_MAX_EXERCISES)`.
- Per-exercise progress: `simulation_exercise_attempt` (assessment, exercise id, status, started, ended), or state on the conversation and workspace rows. It decides whether exercises are strictly ordered and whether time is shared or per exercise.
- The candidate workspace gains a step rail. Collect runs after the last exercise or at the deadline.
- One recording take per exercise (`assessment_recording.exercise_id`, 08).
- Evals run per exercise (`assessment_eval_run.exercise_id`) plus an optional roll-up.
- **Continuity.** Later exercises can reference earlier ones: the email exercise includes the call transcript as its thread.

### 5. AI interviewer persona

The same relay with a different persona compiler: an interviewer asking structured questions with follow-ups (the micro1/Alex/Ribbon category).

- It could be a new kind (`interview`) or an exercise type inside simulation.
- Heavier regulatory weight: the camera is already recorded (07 treats the Illinois AI Video Interview Act as in scope), but an interviewer persona makes the "AI interview" framing explicit. It still evaluates the transcript only.
- It would also replace the code kind's follow-up questions with a spoken follow-up: "Walk me through why you chose this data structure", grounded in their repo.

### 6. Camera, identity and integrity

For orgs that need proctoring-style assurance.

- **Camera: built (PR 2).** Every simulation records the entire screen and the camera from Start, shown to the hiring team only, with a Screen/Face swap in the player. It is **never analysed** for emotion or faces, and never sent to any model (07's invariant). A reviewer judges who is speaking.
- **Still future:** identity would be an explicit, separately consented ID check through a vendor, never inferred from voice or face (BIPA). Automated integrity signals (a second voice, a face leaving the frame) are out too: they would analyse the footage.
- The honest position ("we measure the conversation that happened, and you can watch it") stays the default.

### 7. Scenario authoring with AI, grounded in company context

- **"Draft a scenario from this job description":** a structured completion that emits a full `voice_call` exercise for the recruiter to edit.
- **Grounding in the org's own policies and products** via `searchCompanyContext` (company context 02). The candidate brief's policies are pulled from real docs, cited, and approved by the recruiter before saving.
- Copilot write tools for scenarios (02 refuses them in v1) come with this, through the existing confirm-before-run action proposals.

### 8. Multilingual

Gemini Live supports ~99 languages.

- A `language` field on the exercise; the persona speaks it; the candidate brief is authored in it.
- The judge prompt is told the language. Evals and rationales stay in the reviewer's language.
- It needs per-language calibration (10) before it is offered, and the disclosure must exist in the candidate's language.

### 9. Scenario library and sharing

- A curated Kismet library of reviewed scenarios by role and industry, beyond the three starters.
- Org-private libraries, cloned into role assessments.
- Library scenarios carry calibration results, so orgs get a scored-and-checked starting point.

### 10. Other personas and roles

The persona schema is customer-shaped, but the runtime isn't. The same machinery covers:
- sales discovery calls (prospect persona, objection handling);
- collections;
- a patient calling a clinic front desk;
- an internal stakeholder escalation for customer-success roles.

Each needs its own templates and its own eval dimensions, as a new eval or configurable dimensions.

## Not planned

- Real phone numbers or PSTN (Twilio, SendBlue). The call happens in the browser, where we control recording, consent and the workspace. Candidates don't need to give us a phone number.
- Scoring voice qualities of any kind.
- Auto-reject or ranking without a human decision.
