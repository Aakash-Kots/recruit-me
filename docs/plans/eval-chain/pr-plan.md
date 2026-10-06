# PR plan

Part of [README](README.md). How docs 01–11 ship: six build PRs for the chain, one validation PR that waits on hand-recorded fixtures, and the Approach PR beside them.

The area docs hold the detail: file lists, schemas and rules. This doc says what each PR takes from them, what state the product is in after it merges, and how to check it. Where this doc and an area doc disagree on **scope**, this doc wins. On **design**, the area doc wins.

## Overview

| # | PR | Docs | Migration | Needs |
|---|---|---|---|---|
| 1 | Eval catalog cleanup | [01](01-eval-catalog-changes.md), and the deletions in [06](06-targeted-recording-check.md) and [08](08-incident-report-ui.md) | **Hand-fixed** | — |
| 2 | Mandatory recording for timed | [02](02-mandatory-recording.md) | Generated | — |
| 3a | Session record | Folded into [agentic-data PR 4](../agentic-data/pr4-session-record.md) ([below](#pr-3a--session-record)), merged 2026-10-05 | — | — |
| 3 | Chain + incidents | [03](03-chain-orchestration.md), [05](05-incidents.md), and the read side of [04](04-code-eval-output-contract.md) | Generated | 1, 3a |
| 4 | Recording check + judge, flagged | [06](06-targeted-recording-check.md), [07](07-ai-collaboration-judge.md) | Generated | 2, 3 |
| 5 | Incident report UI | [08](08-incident-report-ui.md) | None | 4 |
| 6 | Validation + flag off | [09](09-validation.md) | None | 4, plus recorded fixtures |
| 7 | Approach | [11](11-approach.md); `prompt_intent` already ships with agentic-data PR 4 | Generated | 1, 3a |

```text
1 ──┬───────► 3 ──► 4 ──► 5
    │         ▲     ▲     │
    │   3a ───┤     │     └──► 6   (fixtures can be recorded once 2 lands)
    │         ▼     │
    └───────► 7     │                (7 runs in parallel with 3–6)
                    │
2 ──────────────────┘
```

- **1, 2 and 3a** are independent and can be built in parallel. 3a is agentic-data PR 4, not a PR of this series.
- **3** needs 1, because the `after-code` trigger filters on `eval == 'code'`. It needs 3a, because the incident finders read the session record.
- **7** needs 3a for the record, and 1 because PR 1 decides which recording primitives survive. It doesn't touch the chain, so it can ship before, during or after 3–6.
- **4** needs 2, for the unrecorded-activity counts and the take-home rule.

Every PR with a migration: the agent edits `schema.ts` only. You run `db:generate`, hand-fix if the PR says so, then `db:migrate`.

## Before you start

- **Demo timing.**
  - PR 1 removes the Observed workflow tile.
  - From PR 4 until PR 6, recruiters see "In calibration" and no AI-collaboration level.
  - Hold either PR if a demo depends on what it removes.
- **04 is unbuilt.** Nothing is on the code-eval branch yet. PR 3 takes the contract's read side, so the chain isn't blocked (see [Decisions](#decisions)).
- **Approach is the demo-friendly piece.** PR 7 adds something recruiters can see without waiting for the chain or the calibration flag. It only needs 1 and 3a.

---

## PR 1 — Eval catalog cleanup

`refactor(evals): rename code_quality to code, drop runnability and observed_workflow`

### Scope

All of [01](01-eval-catalog-changes.md):

- the `code_quality` → `code` rename, including the Inngest function id and file;
- removing `runnability`;
- retiring `observed_workflow` as an eval;
- `normalizeLegacyEvalList` on the two copilot jsonb fields.

Also pulled forward, because they have no caller once `observed_workflow` is gone:

- **06's "Dropped" list:**
  - `build-recording-observation-windows`, `select-recording-observation-windows`;
  - the timeline set: `roll-up-recording-timeline`, `record-recording-timeline`, `build-recording-timeline-messages`, `build-fallback-recording-timeline`, `verify-recording-timeline`;
  - `summarize-observed-workflow`, `render-observed-workflow-metrics`;
  - `build-decision-points`;
  - their activities in `workers/activities/assessment-evals/`.
- **The window-observation store:** `store-recording-observation`, `record-window-observation` (service and activity), `load-recording-observation-window` and `list-recording-observation-windows` (service and activity). Their table goes in this migration.
- **08's "Removed" list:** `eval-report-observed-workflow.tsx`, the three `observed-workflow-*` components, and the observed-workflow branches in `queueable-eval.tsx` and `eval-run-state-card.tsx`. The eval-review tour loses its observed-workflow steps. PR 5 rewrites the rest.
- **The recording calibration script:** `run-recording-observation-calibration.ts` and `load-recording-calibration-fixtures.ts`. PR 6 replaces them with `eval:chain`.

### Kept on purpose

These have no caller between PR 1 and PR 4, an accepted exception to the no-dead-code rule. Deleting them and re-adding them in PR 4 would be churn:

- the Gemini client (`src/server/ai/gemini.ts`, `video-completion.ts`, `to-gemini-error.ts`);
- clip building (`build-window-video-parts.ts`, `with-uploaded-window-clips.ts`);
- the window observer (`observe-recording-window.ts`, `build-window-observation-request.ts`, `normalize-window-observation.ts`);
- moments and context (`to-clip-time-label.ts`, `list-recording-observation-moments.ts`, `render-window-context.ts`);
- `score-recording-calibration.ts`;
- the finalize handshake. Move it out of `evaluate-observed-workflow.ts` into a named helper, so PR 4 can call it;
- the recording settle reasons in `AssessmentEvalSettleReason`;
- `src/lib/enums/recording-observations.ts`.

Anything not named in either list follows its only caller: delete it if its caller goes.

### Migration (hand-fixed)

The generated SQL fails as-is. Apply the fix in [01 → The migration](01-eval-catalog-changes.md#the-migration):

1. `RENAME VALUE`;
2. clean the arrays;
3. delete the `observed_workflow` runs;
4. drop the defaults;
5. recreate the type;
6. restore the defaults.

The `assessment_recording_observation` drop rides the same file. Delete its rows before step 3 if the FK isn't `ON DELETE CASCADE`.

Push the fixed migration to main before running `db:migrate`, or it gets overwritten (see the `migrate-syncs-from-main` lesson). The PR description says that observed_workflow runs are deleted.

### After merge

- Recruiters see three tiles: Code, AI collaboration and Engineering process.
- AI collaboration still runs the digest judge, in parallel with Code, as today.
- Recordings stay fully watchable, but nothing analyses them until PR 4.

### Done when

01's "Done when", plus:

- `evaluate-observed-workflow.ts` is gone, and no window-observation or timeline identifier remains.
- The recording sheet renders gaps, takes, and commit and prompt markers, with no timeline.
- Deploy with no code runs in flight (01 → Deploy notes).

---

## PR 2 — Mandatory recording for timed

`feat(assessments): always record timed assessments`

Build plan, checked against the code after PR 1: [pr2-mandatory-recording.md](pr2-mandatory-recording.md).

### Scope

All of [02](02-mandatory-recording.md):

- drop `role_assessment.screen_recording_required` and everything built on it: schemas, copilot tools, settings normalisation, defaults, the step mapping;
- issue sets `assessment.screen_recording_required = format === Timed`;
- the disclosure version is chosen by format;
- wizard copy: static lines for timed and take-home, and "Recorded ·" follows the format. The Gemini provider note moves here. PR 1 left it as a constant, or inline it if PR 1 dropped it;
- **unrecorded agent activity**: `unrecordedPromptCount` and `unrecordedEditCount` on `assessment_recording_coverage`, and the line on the Recording card.

**Prompt blocking** (approved 2026-10-01, in scope):

- `decision: "block"` on an http `UserPromptSubmit` hook is verified on Claude Code 2.1.286;
- a Redis "take is live" key, set when a take starts and refreshed by segment uploads, with a 4 min TTL;
- the block applies to timed attempts' committed-capture hooks only and fails open on any error.

### Migration

Generated: one column drop, and two integer columns on the coverage table.

### After merge

- New timed assessments are always recorded; take-homes never are.
- Unrecorded prompts are counted and shown.
- Nothing about the evals changes yet.

### Done when

02's "Done when".

---

## PR 3a — Session record

**Folded into the agentic-data series** (2026-10-05), and **merged** with agentic-data PR 4 the same day. The record is built on L1 by [agentic-data PR 4](../agentic-data/pr4-session-record.md), following [agentic-data 04](../agentic-data/04-session-record.md) and [05](../agentic-data/05-annotations.md): `session_record` keyed by scope, frozen rule metrics, and `prompt_intent` labels in `capture_annotation`. PR 3 onward read that record. The scope below is the original plan, kept for history; where it differs from agentic-data 04, 04 wins.

`feat(evals): build a frozen session record per submission`

### Scope

All of [10](10-session-record.md) except annotations:

- `SessionRecord` and `buildSessionRecord`, pure, with the fixture rows in `tests/unit/eval-chain/fixtures/`. PR 3 reuses the same fixtures;
- `loadSessionRecordRows` and `loadSessionRecord`;
- the `assessment_session_record` table and the `session_record_status` pgEnum with `SessionRecordStatus`;
- the `assessment-session-record-build` function, triggered by `evals.requested` and invokable, with `queue` concurrency per assessment;
- the normalisation [10](10-session-record.md) moves into the builder:
  - `VERIFY_COMMAND_PATTERN` moves to `src/lib/constants/eval-chain.ts`;
  - permission pairing, rebuilt from PR 1's deleted `build-decision-points.ts`, which is in git history. If 3a lands first, extract it before PR 1 deletes it;
  - the retention pool walk, extracted from `summarize-agent-edit-retention.ts` so PR 3's attribution shares it;
- `D:<codeEditId>` keys: the enum, `toEvalEvidenceKey` / `parseEvalEvidenceKey`, the resolver, and a patch chip.

**In the AI-collaboration run:** `read-settle-state-0` and `await-late-telemetry` are replaced by a `session-record` invoke right after `claim`. `read-ai-collaboration-settle-state.ts` is deleted. The digest steps still read their own tables until PR 4 deletes them.

**Inspector:** `eval-inspector.tsx` shows the record's id, version, cutoff, byte size and per-part counts.

### Migration

Generated: the record table and its enum.

### After merge

- Nothing recruiter-visible changes.
- Every submission gets a `ready` record ~15 min after submit.
- AI collaboration waits on the record, not on its own sleep, so its timing is unchanged.

### Done when

10's "Done when", minus the `prompt_intent` item.

---

## PR 3 — Chain + incidents

`feat(evals): run AI collaboration after Code and build incidents`

### Scope

**Orchestration**, all of [03](03-chain-orchestration.md):

- the `eval-run.finished` event, its schema and its id;
- `announceEvalRunFinished`, called by all six terminal writers;
- `isAiCollaborationReady`;
- `workers/workflows/assessment-evals/after-code.ts`;
- the `run-evals` and `rerunEvalRun` gates;
- `code_run_attempt` and `rerun_requested_at`, including the clear-and-rerun on terminal write.

The staleness UI copy (tile and re-run menu) waits for PR 5.

**The code contract, read side** ([04](04-code-eval-output-contract.md)):

- `codeEvalIssueSchema`, `StoredCodeEvalIssue`;
- the three issue enums;
- the `issues` jsonb column;
- `loadCodeEvalIssues`;
- the `EVAL_CHAIN_TRACED_ISSUE_*` thresholds.

The code-eval branch **writes** `issues` (reviewer output, verification, `headLines`) against this. Until it does, `issues` is always empty and no `shipped_issue` incidents are built.

**Incidents**, all of [05](05-incidents.md):

- the `assessment_eval_incident` table, with the `eval_incident_kind` pgEnum and `EvalIncidentKind`;
- `attribute-head-lines.ts`, sharing the projector's pool walk (`capture-projector/apply-edit-retention.ts`); agentic-data PR 6 deletes `summarize-agent-edit-retention.ts`;
- the six finders and the caps;
- `isTestFilePath` and the test patterns;
- the computed `resolved` and `revertedLater` facts from [07](07-ai-collaboration-judge.md) also land here, because they're telemetry-only;
- the finders read the session record from agentic-data PR 4. Permission pairing, verify checks (spans by `verification_category`) and the shared pool walk are already in L1.

**In the AI-collaboration run:** [agentic-data PR 6](../agentic-data/pr6-cut-over.md#21-ai-collaboration-paused) deleted the digest steps and left the run as claim → settle `BeingRebuilt`. Add `load-code-issues` and `build-incidents` before that settle, after the session record is ready. The run still settles `BeingRebuilt` until PR 4's judge. Incidents are stored and nothing reads them yet.

**Lineage**, all of [agentic-data 06](../agentic-data/06-insight-lineage.md), moved here from agentic-data PR 6 because this is the first eval that reads the session record:

- `assessment_eval_run.session_record_id` and `inputs_pinned` on `assessment_eval_run_event_kind`, with the `AssessmentEvalRunEventKind` TS mirror;
- `pinEvalRunInputs`, called before the incident steps;
- `resolveEvidence` against the pinned record, with the "since corrected" marker from live L1;
- the inspector's Inputs line.

**Inspector:** `eval-inspector.tsx` gets a raw incident list (kind, times, edit ids, evidence). This is the only way to check incidents on real sessions before PR 4 grades on them.

### Migration

Generated:

- two columns on `assessment_eval_run`, plus `issues` and `session_record_id`;
- `inputs_pinned` added to `assessment_eval_run_event_kind` (`ADD VALUE`, unused in the migration);
- the incident table and its enum.

### After merge

- AI collaboration lands ~17–20 min after submit, once Code is terminal and the record is ready. That's about the same as today, because the telemetry grace was already the long pole.
- Re-running Code re-runs AI collaboration.
- It still settles `BeingRebuilt`; the level comes with PR 4's judge.
- Incidents are visible in the inspector.

### Done when

- 03's "Done when".
- 05's "Done when": the fixture ledgers in `tests/unit/eval-chain/fixtures/` each yield exactly the expected incidents.
- `loadCodeEvalIssues` has a unit test for each run status.
- A real dev assessment's incidents look right in the inspector, and their keys survive a step retry.

---

## PR 4 — Recording check + judge, flagged

`feat(evals): judge AI collaboration from incidents`

### Scope

**Recording check**, all of [06](06-targeted-recording-check.md):

- the incident windows and the clip merge;
- `incidentRecordingObservationSchema` and the per-kind questions;
- the `O:X3:01` moment keys;
- the no-footage rules, including the new `TakeHome` settle reason;
- `inUnrecordedStretch`, read from PR 2's counts;
- `INCIDENT_RECORDING_PROMPT_VERSION`.

It reuses the primitives PR 1 kept, and the finalize handshake moves into the AI-collaboration function.

**Judge**, all of [07](07-ai-collaboration-judge.md):

- the three new `AiCollaborationDimension` values;
- `incidentAnswersSchema` and the answer call with quote checks;
- `score-incident.ts` and `computeAiCollaborationLevels`;
- `TooLittleAgentWork`;
- the narrative call on `runEvidenceKeyJudge`, with no level fields;
- `X` and `O:X` keys in `resolve-eval-evidence-keys.ts`;
- prompt version 3, storing both prompt versions.

**Deleted:** nothing left. Agentic-data PR 6 already deleted 07's "Deleted" list, including `assessment_ai_collaboration_digest`.

**The flag:** `AI_COLLABORATION_LEVEL_RELEASED = false` in `src/lib/constants/eval-chain.ts`. No flag mechanism exists today, and a constant is enough for one switch PR 6 flips.

- While it's off, the tile and report show "In calibration" in place of the level, but still show the narrative and per-dimension counts.
- The inspector always shows the level.

**Report:** the existing report frame renders the new dimensions, narrative and `X` and `O:` chips. Incident cards wait for PR 5.

### Migration

Generated, if the judge adds anything. The digest table drop already shipped in agentic-data PR 6.

### After merge

- AI collaboration is judged from incidents and footage.
- Recruiters see "In calibration" with the narrative, but no level.
- The real level is visible in the inspector.

### Done when

- 06's and 07's "Done when".
- The deterministic chain (fixture ledgers → incidents → outcomes → levels) runs as unit tests in `bun run check`. This is 09's regression harness, in CI.
- One Gemini call per merged clip on a dev assessment.
- No digest identifier remains.

---

## PR 5 — Incident report UI

`feat(evals): show AI collaboration as an incident list`

### Scope

All of [08](08-incident-report-ui.md), minus what PR 1 already removed:

- `eval-report-incidents.tsx`, with kind labels, outcome pills, per-kind evidence, "What they did" and Watch buttons;
- the scorecard with counts, "Not enough evidence" and the partial-evidence badge;
- `X` chips that scroll to their card;
- the coverage additions;
- the Code report's "who wrote it" line and "How this happened →";
- incident markers on the recording scrubber;
- the tiles and radar with three dimensions;
- "Waiting for Code" and "Updating after the code re-run" on the tile, and "Will run after Code finishes" in the re-run menu ([03](03-chain-orchestration.md));
- the inspector's incident view with answers and outcomes, extending PR 3's raw list;
- the eval-review tour rewritten for incidents;
- an incident-card shape in `eval-report-skeleton.tsx`.

The level stays behind PR 4's flag. Cards and counts show either way.

### After merge

Recruiters see the incident list and the recording markers, still without a level.

### Done when

08's "Done when", including visual QA in light and dark mode.

---

## PR 6 — Validation + flag off

`feat(evals): calibrate the eval chain and release the AI-collaboration level`

Starts after PR 4, once the fixture sessions are recorded. **Recording them is manual**: six contrasting sessions plus the gaming probe, on two or three starter repos ([09 → 1](09-validation.md#1-contrasting-sessions)). Timed ones can be recorded as soon as PR 2 lands. Set a high `retention_days` on those assessments.

### Scope

All of [09](09-validation.md) that isn't already unit tests:

- the fixture JSON in `scripts/eval/fixtures/eval-chain/`;
- `scripts/eval/run-eval-chain-calibration.ts` (`bun run eval:chain`): per-stage accuracy, 3× repeatability, the three ablations and the gaming probe. Run files diff with `eval:diff`;
- threshold tuning of the `EVAL_CHAIN_*` constants, against fixtures only;
- `AI_COLLABORATION_LEVEL_RELEASED = true`, **only if** every 09 target passes. The run file and the tuning run go in the PR description.

If a target fails, the PR ships the script and fixtures with the flag still off, plus whatever change the failure points at.

### Done when

09's "Done when".

---

## PR 7 — Approach

`feat(assessments): show how the candidate approached the problem`

### Scope

All of [11](11-approach.md), plus [10](10-session-record.md)'s annotations:

- **Annotations:**
  - the `assessment_session_annotation` table, with the `session_annotation_kind` pgEnum and `SessionAnnotationKind`;
  - the annotation build function;
  - `prompt_intent`, with `PromptIntent` and `PromptScope`, the quote check and its prompt version.
- **Approach:**
  - the `assessment_approach` table (reusing `assessment_eval_run_status`);
  - the `assessment-approach` function and the `approach.requested` event;
  - `segmentWorkUnits`, `assignPhaseKind`, `listDecisionCandidates`, all pure;
  - the opening observation (`openingObservationSchema`, `O:OP:` moments). Whichever of PR 4 and PR 7 lands first moves the `O:` parser to `O:<clip>:<n>`;
  - the narrative call and `verifyApproachNarrative`;
  - the `NoCapturedActivity` settle reason;
  - constants in `src/lib/constants/approach.ts` and enums in `src/lib/enums/approach.ts`.
- **UI:**
  - the Approach answer card with its pending variant;
  - the `?section=approach` sheet and its skeleton;
  - `AssessmentDetailSection.Approach`;
  - Regenerate for managers;
  - the inspector's Approach view.
- **Incident links** ("Incident X3 →") render only when incident rows exist. Before PR 3 they never do, so nothing waits on the chain.

### Migration

Generated: the annotation table and its enum, and the approach table.

### After merge

- Every instrumented code submission gets an Approach card ~16–18 min after submit.
- It has no level and doesn't touch the eval tiles.

### Done when

- 11's "Done when".
- 10's `prompt_intent` item.
- Run `eval:chain`'s `prompt_intent` stage once PR 6's fixtures exist. Until then, hand-check the labels on one dev session in the inspector.

---

## Decisions

| Decision | Status |
|---|---|
| Five build PRs plus a validation PR, in the order above | Decided 2026-10-01 |
| PR 3 owns the 04 contract's read side (schema, enums, `issues` column, loader); the code-eval branch only writes `issues` | Proposed. Without it, PR 3 ships with no `shipped_issue` and 04 stays fully on the code branch |
| PR 1 keeps the Gemini, clip and moment primitives without callers until PR 4 | Proposed |
| The internal flag is a constant, not an env var or a per-org setting | Proposed |
| Prompt blocking goes in PR 2 | Decided 2026-10-01 |
| PR 1's hand-fixed enum migration | Open: approve when PR 1 is ready |
| The session record is its own PR (3a), ahead of the chain, so Approach doesn't wait on PR 1 → 3 | Proposed 2026-10-01 |
| Approach ships as PR 7, independent of the chain and the calibration flag | Proposed 2026-10-01 |
| PR 3a is folded into agentic-data PR 4, built on L1 | Decided 2026-10-05 |
