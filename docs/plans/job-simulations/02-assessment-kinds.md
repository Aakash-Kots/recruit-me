# 02 — Assessment kinds

Series: [README](README.md)

## As built

PR1 landed only this doc's schema and migration (`0085`). Everything else here landed in PR2, recovered from the uncommitted PR1 work. Where this section and the design below disagree, this section is true:

- **Helper locations**: `requireCodeAssessment`, `requireCodeLifecycle`, `toAssessmentKindFields` and `listAssessmentSetupSteps` live in `src/lib/helpers/assessments/`. `listAssessmentSetupSteps({ kind, mode })` drops the Type step while the kind is off, and drops Type, Name and Scenario in edit mode.
- **Refusing the kind**: creating or issuing a simulation while `SIMULATION_KIND_ENABLED` is false throws `SimulationUnavailableError` (`src/lib/errors/simulations.ts`). A kind change on an existing role assessment throws `AssessmentKindMismatchError`.
- **No Evals step for a simulation** until 10 adds `customer_conversation`. A simulation's create steps are Type → Name → Scenario → Timing → Review, and its policy `evals` is empty.
- **Moved to 10**: `evals.requested.headSha` becoming nullable and the kind guard in `resolve-eval-eligibility.ts`. Nothing emits an eval for a simulation before then.
- **Cancel** skips the freeze event for a simulation, because the freeze workflow reads the environment.
- **`customer_support`** was added to `role_category` in migration `0086`.


## Context

Today every assessment is a coding task. That is not a column; it is an assumption spread across the lifecycle:

- `accept-assessment.ts` hard-requires a linked GitHub account (L149–156) and sends the provision event.
- `start-assessment.ts` upgrades a GitHub collaborator.
- `collect-assessment.ts` reads HEAD via Octokit `getBranch` (L218–228). `buildCollectionEvents` (L87–149) emits freeze, reconcile, `evals.requested{headSha}`, prompt scoring, follow-up and recording finalize.
- `role_assessment.environment` and `assessment.environment` are NOT NULL, so every row claims a place where code is written.
- `enabledEvals` / `evals` default to `enum_range(null::assessment_eval)`, so every new eval value is switched on for every existing row.
- The setup wizard always walks Name → Format → Timing → Environment → Evals → AiKeys → FollowUp → Review.
- The answer board always renders Delivered, Working with AI, Recording, Follow-up and Evals.

This doc adds one explicit axis, **kind**, and makes each of those places ask it. The behaviour of `code` assessments must not change. A simulation must get a clean path that never reaches the code-only machinery.

It adds no voice, scenario or call code. It lands the container, the gates and a stub `simulation` kind that cannot be issued until the kind is switched on (`SIMULATION_KIND_ENABLED` is false). 03 switches it on outside production so the UI docs are reachable in dev; 09 switches it on everywhere.

## Depends on

- `src/server/db/schema.ts`: `role_assessment` (~L1245), `assessment` (~L1567), enums (L280–513).
- `src/lib/enums/assessments.ts`, `src/lib/constants/assessments.ts` (`ROLE_ASSESSMENT_DEFAULT_SETTINGS` :181, `ASSESSMENT_CREATE_SETUP_STEPS` :202).
- `src/lib/schemas.ts`: `roleAssessmentSettingsSchema` (:1422–1504).
- `src/lib/helpers/assessments/resolve-assessment-transition.ts`: the state machine. `accepted → ready` is already allowed.
- `src/server/services/assessments/transition-assessment.ts`: the single write gate.

## Design

### The axis

```text
kind         what it is          code | simulation              (new; immutable)
format       the clock policy    take_home | timed              (existing; simulation ⇒ timed)
environment  where code is typed local | workbench | own_harness (existing; code-only ⇒ null for simulation)
```

- New pgEnum `assessment_kind` = `["code", "simulation"]` and TS enum `AssessmentKind` in `src/lib/enums/assessments.ts`, with identical values.
- `role_assessment.kind`: NOT NULL, default `code`. It is chosen at creation and **immutable**, because the update action and service reject a change. A kind change would orphan every setting and snapshot that hangs off it.
- `assessment.kind`: NOT NULL, default `code`, pinned from the role assessment at issue like `environment` and `format`.
- The `code` default backfills every existing row, so no data migration is needed.

### Environment becomes code-only

`role_assessment.environment` and `assessment.environment` drop NOT NULL and their defaults. New checks:

- `role_assessment_kind_environment_check`: `(kind = 'code') = (environment is not null)`
- `assessment_kind_environment_check`: the same.

About 40 files read `.environment` today. Many are workbench and harness services that only code assessments can reach. The type change to `AssessmentEnvironment | null` makes the compiler list every one of them. Each gets one of two treatments:

- **Code-only paths** (harness, workbench, provisioning, AI-collab inputs, copilot write tools) narrow with `requireCodeAssessment(row)` from `src/server/services/assessments/helpers.ts`. It throws `AssessmentKindMismatchError` (new, `src/lib/errors/assessments.ts`) when the kind is not code and returns the row narrowed to a non-null environment. Its narrowing type `CodeAssessmentEnvironment` lives in `src/lib/types/assessments.ts`.
- **Display paths** (cards, detail body, person page, setting rows) switch on kind first and render environment only for code.

We rejected a sentinel `AssessmentEnvironment.Browser`. Every environment switch would sprout a meaningless branch, and "where the code is written" would stop meaning what it says.

### Format and time limits by kind

- `role_assessment_simulation_timed_check` / `assessment_simulation_timed_check`: `kind <> 'simulation' or format = 'timed'`. A simulation is always a clock you start.
- The existing `*_timed_time_limit_check` stays generic (a timed row has a limit). Kind-specific bounds are enforced in zod and the service, not in SQL, so they can move without a migration:

| Constant (`src/lib/constants/assessment-kinds.ts`) | Value | Why |
|---|---|---|
| `SIMULATION_TIME_LIMIT_MIN_MINUTES` | 10 | The case brief plus a short call |
| `SIMULATION_TIME_LIMIT_MAX_MINUTES` | 45 | One exercise in v1. Longer invites idle clocks |
| `SIMULATION_TIME_LIMIT_DEFAULT_MINUTES` | 20 | About 5 min to read, a ≤ 12 min call, slack |
| `SIMULATION_KIND_ENABLED` | `false` here; on outside production from 03; `true` when 09 ships (gated on 07's legal review) | Hides the Type step and refuses issue |

`startWindowHours` is reused unchanged.

### Kind policy registry

All "what does this kind allow" knowledge lives in one typed record, so no component or service hand-codes kind lists:

```ts
/** What each assessment kind allows, in one place. */
export const ASSESSMENT_KIND_POLICIES: Record<AssessmentKind, AssessmentKindPolicy> = {
  [AssessmentKind.Code]: {
    label: "Coding task",
    description: "A repo the candidate builds in, with their own tools.",
    requiresGithub: true,
    formats: [AssessmentFormat.TakeHome, AssessmentFormat.Timed],
    evals: [CodeQuality, AiCollaboration, EngineeringProcess, Runnability, ObservedWorkflow],
    setupSteps: [Name, Format, Timing, Environment, Evals, AiKeys, FollowUp, Review],
    detailSections: [Delivered, WorkingWithAi, Recording, FollowUp, Evals],
    supportsFollowUp: true,
    supportsAiKeys: true,
  },
  [AssessmentKind.Simulation]: {
    label: "Job simulation",
    description: "A live role-play the candidate takes inside Kismet.",
    requiresGithub: false,
    formats: [AssessmentFormat.Timed],
    evals: [CustomerConversation],            // added in 10; empty until then
    setupSteps: [Name, Type, Scenario, Timing, Evals, Review],
    detailSections: [Call, Evals],            // Call added in 09
    supportsFollowUp: false,
    supportsAiKeys: false,
  },
};
```

- `AssessmentKindPolicy` goes in `src/lib/types/assessments.ts`, and the record in a new `src/lib/constants/assessment-kinds.ts`.
- `ASSESSMENT_CREATE_SETUP_STEPS` is replaced by `ASSESSMENT_KIND_POLICIES[kind].setupSteps`. `Type` becomes the first step *after* Name only when `SIMULATION_KIND_ENABLED` is on; otherwise it is filtered out and the wizard is byte-identical to today.
- Data comes from the registry. **Behaviour** does not: lifecycle services use exhaustive `switch (assessment.kind)` with a `never` default, so adding a third kind fails the typecheck everywhere it matters.

### Evals by kind

`enabledEvals` and `evals` keep their `enum_range` default, which means **every eval value, code or not**. Two fixes:

1. **Issue** intersects the pinned `evals` with `ASSESSMENT_KIND_POLICIES[kind].evals`. A code assessment never pins `customer_conversation` and a simulation never pins `code_quality`, whatever the role assessment says.
2. **Create** writes `enabledEvals` explicitly from the policy, so new rows stop relying on the column default. The default stays only for old rows.

The eval picker step renders only the kind's evals. `resolve-eval-eligibility.ts` gains a kind guard that settles a mismatched eval `not_assessable` as a belt-and-braces check (see 10).

### The exercise container

A simulation's content is data:

- `role_assessment.exercises`: jsonb, nullable. Checked by `role_assessment_kind_exercises_check`: `(kind = 'simulation') = (exercises is not null)`.
- `assessment.exercises`: jsonb, nullable, snapshotted at issue with the same check. Like `followUpQuestions`, the snapshot mints a stable `id` per exercise, so runtime rows (`simulation_conversation.exercise_id`, 06) never point at an array index.

The shape is a zod discriminated union in `src/lib/schemas.ts`:

```ts
/** One exercise inside a simulation; the `type` picks its runtime. */
export const simulationExerciseSchema = z.discriminatedUnion("type", [
  voiceCallExerciseSchema,          // 03 defines the body
]);

/** A simulation's exercises, in the order the candidate meets them. */
export const simulationExercisesSchema = z.array(simulationExerciseSchema).length(1);   // v1: exactly one
```

- TS enum `SimulationExerciseType { VoiceCall = "voice_call" }` goes in a new `src/lib/enums/simulations.ts`. It is TS-only, because it never backs a column.
- `.length(1)` is the v1 policy. 11 relaxes it to an ordered list. Keeping the column an array from day one means that change touches no schema.
- **Versioning.** Editing `exercises` on an already-issued role assessment bumps `version` exactly as a brief edit does (the `firstIssuedAt` rule). Old attempts keep their snapshot.
- The candidate-facing projection strips the persona and hidden facts. `toCandidateSimulationExercise` in `src/lib/helpers/simulations/` returns only the title, candidate brief, call cap and persona *display* name. Every candidate payload goes through it, and a unit test asserts no persona or hidden-fact key survives.

### Lifecycle seams

Each lifecycle service switches on kind. For `code` the branch is today's code, moved and unchanged. The `simulation` branches are *specified* here. 04 fills in the candidate-facing ones (accept, start, collect without a call), and 06, 08 and 10 add the call, recording and eval steps to collect.

| Service | code (unchanged) | simulation |
|---|---|---|
| `issue-assessment.ts` | pins environment, evals (filtered), follow-up, AI keys | pins kind + exercises snapshot; environment null; follow-up and AI keys refused (`AssessmentKindMismatchError` if set); evals filtered |
| `accept-assessment.ts` | GitHub gate → provision event | no GitHub gate; stamps simulation disclosure + call consent (04, copy in 07); `invited → accepted → ready` in one transaction, which sets `startBy` |
| `start-assessment.ts` | collaborator upgrade → `clock.started` | no Octokit; requires the audio recorder to be ready (08); sets `dueAt`; `clock.started` |
| `collect-assessment.ts` | HEAD via GitHub → `buildCollectionEvents` | no GitHub; ends the live call (06); `→ submitted`; emits `evals.requested` with no `headSha` and recording finalize, never freeze, reconcile, prompts or follow-up |
| `enforce-assessment-deadline.ts` | collect at `dueAt` | same, routed to the simulation collect branch |
| `cancel-`, `expire-unstarted-`, `decline-`, `complete-assessment.ts` | unchanged | a cancel also ends a live call. Otherwise identical, because these don't touch GitHub |
| `downgrade-collaborator` workflow | runs | never emitted for a simulation |

`collect-assessment.ts` is the biggest seam. Split it into `collectCodeAssessment` and `collectSimulationAssessment` (a new file, filled in by 04), with the exported `collectAssessment` switching on kind. `buildCollectionEvents` stays code-only.

The `assessment/evals.requested` event data makes `headSha` optional (`headSha: string | null`). The eval side of that is 10.

### Gating code-only surfaces

A simulation must never show a code affordance. Every one of these switches on kind or reads the policy:

- **Wizard**: the step list comes from the policy. The Type step (a two-card picker: *Coding task* / *Job simulation*) writes `kind`. Picking simulation pre-sets format to timed and the time limit to the simulation default.
- **Studio**: `template-repository-field.tsx`, the brief editor's repo hints and the readiness checklist's GitHub items are code-only. A simulation's studio shows the scenario editor (03) where the brief editor is. The readiness checklist gets kind-specific items (a scenario is valid, 03; a Test call has been made, 06).
- **Lists and cards**: a kind badge on role-assessment cards, the org assessments list and the person page, which show "Job simulation" in place of the environment line.
- **Copilot**: in v1 the write tools (`build-action-tools.ts`, the brief tools) refuse simulation role assessments with a clear message. Read tools show the kind. Authoring scenarios through the copilot is in 11.
- **Candidate**: `candidate-assessment-screen.tsx` switches on kind before status. The simulation branch renders the screens from 04 (until then it is unreachable because issue is refused).
- **Timed demo fixture** (`(shell)/assessments/timed-demo/`) stays code-only.

### Role category

`role_category` has no support value. Add `customer_support` to the pgEnum and the TS enum. It is useful for filtering and for suggesting the simulation kind, but **nothing keys behaviour off it**: the kind is always an explicit choice.

## Schema changes

- New pgEnum `assessment_kind`: `["code", "simulation"]`.
- `role_assessment`: add `kind` (NOT NULL, default `code`) and `exercises` jsonb nullable. `environment` drops NOT NULL and its default. Add checks `role_assessment_kind_environment_check`, `role_assessment_kind_exercises_check`, `role_assessment_simulation_timed_check`.
- `assessment`: the same four changes and three checks.
- `role_category`: add `customer_support`.

The user runs `bun run db:generate` and `bun run db:migrate`.

**Migration gotcha** (the `schema.ts` comment on `assessment`): Postgres refuses to *use* an enum value in the transaction that adds it. `customer_support` is only added here, never used by a default or backfill, so one migration is fine. If drizzle orders the checks before the `assessment_kind` type creation, split the generate.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `assessment_kind` enum; kind, exercises, nullable environment, checks on both tables; `customer_support` |
| `src/lib/enums/assessments.ts` | `AssessmentKind`; `AssessmentSetupStep.Type` + `.Scenario`; `AssessmentDetailSection.Call` (09 fills it) |
| `src/lib/enums/simulations.ts` | New: `SimulationExerciseType` |
| `src/lib/enums/roles.ts` (wherever `RoleCategory` lives) | `CustomerSupport` |
| `src/lib/constants/assessment-kinds.ts` | New: `ASSESSMENT_KIND_POLICIES`, simulation time-limit bounds, `SIMULATION_KIND_ENABLED` |
| `src/lib/constants/assessments.ts` | `ASSESSMENT_CREATE_SETUP_STEPS` removed in favour of the policy |
| `src/lib/types/assessments.ts` | `AssessmentKindPolicy`, `CodeAssessmentEnvironment` |
| `src/lib/schemas.ts` | `kind` on create and settings schemas; kind-aware refinements (time bounds, no environment for simulation); `simulationExerciseSchema` / `simulationExercisesSchema` (body in 03) |
| `src/lib/errors/assessments.ts` | `AssessmentKindMismatchError` |
| `src/lib/helpers/simulations/to-candidate-simulation-exercise.ts` | New: candidate-safe projection |
| `src/server/services/assessments/helpers.ts` | `requireCodeAssessment` |
| `src/server/services/assessments/{issue,accept,start,collect,cancel}-assessment.ts` | Kind switches; code branch unchanged |
| `src/server/services/assessments/collect-simulation-assessment.ts` | New (stub until 04) |
| `src/lib/constants/inngest-events.ts` | `evals.requested` `headSha` nullable |
| ~40 `.environment` readers | Narrow via `requireCodeAssessment` or switch on kind |
| `src/app/org/[orgSlug]/components/assessment-setup-wizard.tsx` + `assessment-type-step.tsx` (new) | Policy-driven steps; Type step |
| Studio readiness checklist, role-assessment cards, org assessment list, person page | Kind-aware rendering and badge |
| `src/server/services/copilot/build-action-tools.ts` and the brief tools | Refuse simulation targets |
| `tests/unit/assessments/*` | Kind policy exhaustiveness; eval filtering at issue; candidate projection strips secrets; code-path snapshots unchanged |
