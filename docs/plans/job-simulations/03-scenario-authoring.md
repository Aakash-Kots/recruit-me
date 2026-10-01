# 03 — Scenario authoring

Series: [README](README.md)

## As built

Landed in PR2. Where this section and the design below disagree, this section is true:

- **Draft-permissive schema.** Text fields keep only their `max` caps, with no `min(1)`, so a half-written scenario autosaves. Completeness is a pure check instead: `listSimulationExerciseGaps` (title, caller name, an acceptable resolution, and a call that leaves `SIMULATION_MIN_READING_MINUTES` to read). Publishing refuses on the first gap (`findRoleAssessmentPublishBlocker`, as `RoleAssessmentNotActiveError`), and issuing refuses again through `assertSimulationExercisesIssuable` (`SimulationScenarioIncompleteError`).
- **Saving goes through the existing content path**, not a new `updateRoleAssessmentExercises` action. `exercises` rides along with the brief draft through autosave, `updateRoleAssessmentContent` (which bumps `version` once issued) and `publishRoleAssessment`. The services live in `src/server/services/roles/`, not `role-assessments/`.
- **Voices are provisional**, pending 01's shortlist. There are six, stored under our own names and mapped in `SIMULATION_VOICE_PROVIDER_NAMES`:

  | Our name | Gemini voice |
  |---|---|
  | `firm_female` | Kore |
  | `bright_female` | Aoede |
  | `young_female` | Leda |
  | `calm_male` | Charon |
  | `excitable_male` | Fenrir |
  | `firm_male` | Orus |

- **Samples are `.wav`**, rendered by `bun run dev:render-voice-samples` (Gemini TTS, PCM wrapped in a WAV header, so no encoder dependency).
- **Readiness** is `assessSimulationReadiness`. Its items are title, case notes, caller name, a hidden fact, an acceptable resolution, a must-do and reading time; the gap items are the ones publishing refuses on.
- **Policies** are edited with a generic `markdown-field.tsx`, pulled out of `brief-body-editor.tsx`. The wizard's Caller section is `simulation-caller-section.tsx` in `src/app/org/[orgSlug]/components/`, shared with the studio.


## Context

02 lands an empty `exercises` container and a Type step. This doc defines *what the recruiter writes* into it, and gives them the screens to write it:

- the `voice_call` exercise schema;
- voices;
- starter templates, so nobody authors from a blank page;
- the studio editor and the wizard's Scenario step;
- the case-notes panel, shared with the candidate workspace (04), so "Preview as candidate" shows exactly what the candidate will see.

It is the first of two **UI-first** docs. Nothing here needs the voice runtime, so it lands straight after 02. What does need the runtime moves later:
- the persona prompt compiler, guardrails and tools: 05;
- the recruiter's **Test call**, and the readiness item that depends on it: 06.

A scenario has two audiences who must never mix. The **candidate** sees the brief: the case notes an agent would have. The **persona** sees its own situation, secrets and goals (05 compiles them). The **judge** (10) sees both.

## Depends on

- 02: `role_assessment.exercises`, `simulationExerciseSchema`, candidate projection, `AssessmentSetupStep.Scenario`, `SIMULATION_KIND_ENABLED`.
- 01 findings: the voice shortlist.
- Studio: `src/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/` (`role-assessment-studio-editor.tsx`, `brief-body-editor.tsx`, `brief-readiness-checklist.tsx`, `brief-preview-dialog.tsx`).

## Design

### Switching the kind on in dev

`SIMULATION_KIND_ENABLED` becomes `process.env.NODE_ENV !== "production"`. From here on the Type step, the Scenario step and the studio editor are reachable in dev, and production is unchanged. 09 makes it `true`, gated on 07's legal review.

Until 04 lands, a simulation issued in dev reaches 02's candidate stubs. Shipping 03 and 04 in one PR avoids that window.

### The `voice_call` exercise

In `src/lib/schemas.ts` (zod v4). The limits are constants, so the editor and the schema agree.

```ts
/** A live phone call with an AI persona. */
export const voiceCallExerciseSchema = z.object({
  type: z.literal(SimulationExerciseType.VoiceCall),
  id: z.string(),                                   // minted at issue (02); drafts use a local uuid
  title: z.string().min(1).max(120),                // "Double-charged subscription"
  maxCallMinutes: z.number().int().min(SIMULATION_CALL_MIN_MINUTES).max(SIMULATION_CALL_MAX_MINUTES),

  // What the candidate sees: an agent's case notes.
  candidateBrief: z.object({
    role: z.string().max(400),                      // "You're a Tier 1 support agent at Lumen, a meal-kit subscription."
    situation: z.string().max(1_500),               // what the ticket/CRM shows before they pick up
    policies: z.string().max(4_000),                // markdown: refunds, credits, escalation, identity checks
    canOffer: z.array(z.string().max(200)).max(10), // "Refund of the duplicate charge", "One free box"
    cannotOffer: z.array(z.string().max(200)).max(10),
  }),

  // What only the persona knows.
  persona: z.object({
    name: z.string().max(60),                       // "Dana Ortiz" (candidate sees this as caller ID)
    background: z.string().max(1_200),              // who they are, why they called, what happened
    temperament: z.enum(SimulationPersonaTemperament),   // frustrated | angry | irate
    speakingStyle: z.string().max(400),             // "Talks fast, interrupts, repeats 'this is ridiculous'"
    voice: z.enum(SimulationPersonaVoice),
    openingLine: z.string().max(300).optional(),    // else the model improvises from background
    wants: z.string().max(600),                     // their real goal ("money back today and an apology")
    hiddenFacts: z.array(z.object({
      id: z.string(),
      fact: z.string().max(400),                    // "Order number is LM-48213"
      revealWhen: z.string().max(300),              // "Only if the agent asks for it or for the email on file"
    })).max(8),
    calmsWhen: z.string().max(600),                 // "The agent acknowledges the double charge and states a concrete fix"
    escalatesWhen: z.string().max(600),             // "Scripted apologies, being put on hold, blame"
    hangsUpWhen: z.string().max(400),               // "Called a liar, or three dismissive answers in a row"
  }),

  // What the judge scores against (10); never shown to the persona or candidate.
  resolution: z.object({
    acceptable: z.array(z.string().max(300)).min(1).max(6),
    unacceptable: z.array(z.string().max(300)).max(6),
  }),
  mustDos: z.array(z.object({ id: z.string(), text: z.string().max(240) })).max(SIMULATION_MUST_DO_MAX),
});
```

- TS enums in `src/lib/enums/simulations.ts`:
  - `SimulationPersonaTemperament` { Frustrated, Angry, Irate }
  - `SimulationPersonaVoice`: the shortlist from 01, stored by *our* name ("warm_female_1") and mapped to the provider voice name in `SIMULATION_VOICE_PROVIDER_NAMES`. Changing provider then changes one table, not every saved scenario.
- There is deliberately no free-form "system prompt" field. Recruiters describe a *customer*, and we write the prompt (05). That keeps guardrails and prompt-injection defences in one place, and makes scenarios portable across providers.
- The limits below are v1 values and are expected to move after the first real scenarios.

| Constant (`src/lib/constants/simulations.ts`) | Value |
|---|---|
| `SIMULATION_CALL_MIN_MINUTES` / `_MAX_MINUTES` / `_DEFAULT_MINUTES` | 3 / 15 / 8 |
| `SIMULATION_MUST_DO_MAX` | 6 |
| `SIMULATION_MIN_READING_MINUTES` | 3 |

A cross-field refinement at issue: `maxCallMinutes` ≤ the role assessment's `timeLimitMinutes` − `SIMULATION_MIN_READING_MINUTES`.

### Voices

`SIMULATION_PERSONA_VOICES` is a constant array of `{ voice, label, description }` from 01's shortlist (at least 4, across genders and ages). The editor's voice picker plays a short pre-rendered sample per voice from `public/simulation-voices/<voice>.mp3`, generated once by a script. It never makes a live call just to audition. The candidate's speaker check (04) plays the same files.

### Starter templates

`SIMULATION_SCENARIO_TEMPLATES` in `src/lib/constants/simulation-templates.ts`: complete, reviewed `voice_call` exercises the recruiter starts from and edits.

| Template | Temperament | What it tests |
|---|---|---|
| Double-charged subscription | angry | Verification before billing talk, owning the mistake, a concrete refund timeline, not over-offering |
| Late delivery, special occasion | frustrated → irate if dismissed | Empathy under time pressure, setting realistic expectations, offering the right goodwill without promising what the policy forbids |
| B2B outage, account admin | angry, professional | Calm technical triage, not speculating on cause, escalation path, commitment to follow up |

Templates use a fictional company. Picking one pre-fills the whole exercise, and the recruiter swaps in their own company name and policies.

AI-drafting a scenario from a job description or the company's context library is future work (11).

### Case notes (shared)

`SimulationCaseNotes` in `src/shared-components/simulation-case-notes.tsx` renders a `toCandidateSimulationExercise` (02) projection: role, situation, policies (markdown), can and can't offer. It lives in `shared-components` because two routes use it: the studio's Preview as candidate here, and the candidate workspace in 04. It takes the projection only, so it cannot render persona internals.

### Authoring UI

In the studio, a simulation's editor replaces the brief editor (`role-assessment-studio-editor.tsx` switches on kind) with `simulation-scenario-editor.tsx` and named sub-components:

1. **Template picker** (empty state only): three cards plus "Start blank".
2. **Candidate brief**: role, situation, policies (the markdown editor used by `brief-body-editor.tsx`), can/can't-offer lists. A **Preview as candidate** button reuses the brief preview dialog pattern and renders `SimulationCaseNotes`.
3. **Caller**: name, voice picker with samples, temperament segmented control, background, speaking style, opening line.
4. **What they know**: hidden-fact rows (fact + reveal condition).
5. **How they react**: calms / escalates / hangs-up fields.
6. **What good looks like**: acceptable and unacceptable resolutions, must-dos. Labelled "Used to evaluate the call. Neither the caller nor the candidate sees this."
7. **Call length**: `maxCallMinutes` slider.

- Saving uses the existing studio save pattern (optimistic, `refreshRouter: true`) via a new `updateRoleAssessmentExercises` action → service, validated by `simulationExercisesSchema`.
- Editing an issued role assessment bumps `version` (02).
- The **readiness checklist** gets simulation items:
  - candidate brief has policies and at least one can-offer;
  - at least one acceptable resolution;
  - at least one hidden fact;
  - at least one must-do.
  - 06 adds a fifth, soft item: a Test call made since the last edit.
- The wizard's Scenario step (02) is the template picker plus the Caller section. Everything else is edited in the studio after creation, as the brief body is today.
- The studio header has no Test call button yet; 06 adds it.

### Copilot

In v1 the copilot can *read* a simulation role assessment's title, kind and candidate brief (never persona internals in a shared thread, since other members may see it; managers can open the studio). It cannot write scenarios. 11 covers drafting.

## Schema changes

None. Exercise bodies are jsonb from 02.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/schemas.ts` | `voiceCallExerciseSchema` (plugged into 02's union) |
| `src/lib/enums/simulations.ts` | `SimulationPersonaTemperament`, `SimulationPersonaVoice` |
| `src/lib/constants/simulations.ts` | Limits, voices, provider voice-name map |
| `src/lib/constants/assessment-kinds.ts` | `SIMULATION_KIND_ENABLED` on outside production |
| `src/lib/constants/simulation-templates.ts` | Three starter scenarios |
| `src/server/services/role-assessments/update-role-assessment-exercises.ts` | Save, version bump |
| `src/app/org/[orgSlug]/actions.ts` | `updateRoleAssessmentExercises` |
| `src/shared-components/simulation-case-notes.tsx` | Case notes, shared with 04 |
| `.../[roleAssessmentId]/components/simulation-scenario-editor.tsx` + section sub-components | Editor |
| `.../[roleAssessmentId]/components/role-assessment-studio-editor.tsx` | Kind switch |
| `.../[roleAssessmentId]/components/brief-readiness-checklist.tsx` | Simulation items |
| `src/app/org/[orgSlug]/components/assessment-scenario-step.tsx` | Wizard step |
| `public/simulation-voices/*.mp3`, `scripts/dev/render-simulation-voice-samples.ts` | Voice samples |
| `tests/unit/simulations/*` | Templates validate against the schema; the call-length refinement; the case-notes projection never carries persona, resolution or must-do keys |
