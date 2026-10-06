# 06 — Insight lineage (L4)

Part of [README](README.md). Reads L2 ([04](04-session-record.md)) and L3 ([05](05-annotations.md)). Ships with [eval-chain PR 3](../eval-chain/pr-plan.md#pr-3--chain--incidents), the first eval to write its column. It was planned for the cut over, but no eval reads the record in [PR 6](pr6-cut-over.md#decisions): AI collaboration is [paused](08-migration.md#ai-collaboration-paused-until-eval-chain-07) until then. Applies to every L4 row: eval runs, incidents ([eval-chain 05](../eval-chain/05-incidents.md)), Approach ([eval-chain 11](../eval-chain/11-approach.md)) and copilot answers.

An insight is model output about a candidate. When someone disputes one ("it says they never ran the tests"), we need to answer from what the model actually read, not from what the data says today. L1 changes under a projector replay, and live metrics change with every projection, so "today" isn't good enough. This doc says what each L4 row records about its inputs, and how its citations resolve against them.

## What an L4 row records

| Input | Recorded as | Pins |
|---|---|---|
| The frozen session record | `session_record_id` | Every L1 row the analysis could see, and every frozen metric (frozen metrics are keyed by record, [05](05-annotations.md#how-they-run)) |
| A model annotation kind | One typed column per kind the consumer reads: `<kind>_run_id` → `capture_annotation_run` | The exact labels: a labeller re-run at the same version writes different rows, so kind and version alone don't pin them ([05](05-annotations.md#capture_annotation_run)) |
| Another L4 row | Its run and attempt, e.g. `code_run_attempt` ([eval-chain 03](../eval-chain/03-chain-orchestration.md)) | Which version of a code review the incidents were traced against |
| The prompt and model | `prompt_version`, `model_id`, `provider_slug` (already on `assessment_eval_run`) | |

**Typed columns per kind, not a join table.** Each consumer reads a fixed set of annotation kinds, known when it's written: Approach reads `prompt_intent` and `recording_observation` ([11](11-recording-observations.md)); nothing else in eval-chain reads a model kind. A typed fk per kind keeps referential integrity and is readable in one row. A join table is worth it only once a consumer reads kinds chosen at run time, and nothing does.

**No lineage for rule metrics beyond the record.** A consumer that reads frozen metrics is pinned by its `session_record_id`. There are no live metrics from PR 6 on ([05](05-annotations.md#open-questions)).

## Per table

### `assessment_eval_run`

Adds:

| Column | Type | Notes |
|---|---|---|
| `session_record_id` | fk → `session_record`, set null, nullable | The record the current attempt read. Null for `code` and `engineering_process`: they read the repository and GitHub, not the record ([eval-chain 10](../eval-chain/10-session-record.md#what-it-isnt)) |

`code_run_attempt` (eval-chain 03) and the prompt version columns (eval-chain 06 and 07) are added by those docs and aren't repeated here.

The columns describe the **current attempt**. A run row is reused across attempts (unique on assessment, eval and head), so a manager re-run after a projector bump, which reads a newer record ([04](04-session-record.md#storage)), overwrites `session_record_id`. To keep each attempt traceable, the run writes an `inputs_pinned` event to `assessment_eval_run_event` at the moment it pins its inputs, with the record id, the run ids of any annotation kinds and `code_run_attempt` in the payload. `inputs_pinned` is a new value on `assessment_eval_run_event_kind`, added with `ADD VALUE`; nothing uses it in the migration that adds it.

**When it's pinned.** In the step that invokes the record build, before any model call ([04](04-session-record.md#reading-it)). A run that fails after pinning still shows what it would have read.

### `assessment_eval_incident`

Incidents ([eval-chain 05](../eval-chain/05-incidents.md)) belong to a run and attempt. They inherit the run's inputs and add none of their own. Their references to L1 (`agent_session_key`, `turn_key`, `code_change_keys`, [04](04-session-record.md#eval-chain-docs-to-update)) are evidence keys stored as text, [not foreign keys](#citations-resolve-against-the-record).

### `assessment_approach`

[Eval-chain 11](../eval-chain/11-approach.md) already has `session_record_id` (fk, set null). It gains `prompt_intent_run_id` and `recording_observation_run_id`, each → `capture_annotation_run`, set null. A null `recording_observation_run_id` with footage expected means the run was `unavailable` or failed, and Approach says so in its Limits.

### Copilot answers

The copilot reads the newest ready session record and its newest model labels through its tools, and only once the attempt is submitted ([07](07-query-api.md#one-implementation-one-source)). A newer record or label run can change its answers, so they aren't reproducible, and aren't meant to be. Its lineage already exists: every `copilot_message` stores each tool call's name, validated arguments and returned text (`CopilotMessagePayloadKind.Tool`). Nothing is added.

## Citations resolve against the record

L4 cites L1 rows by evidence key. A replay keeps ids stable, but it can also **delete** a row: a projector fix that stops treating `ls tests/` as a verify run clears that span's `verification_category`, and a pairing fix can remove a span outright. A citation of it would then dangle in live L1, while the record the eval read still holds the row as it was.

So:

- **Evidence keys stored on L4 rows are text, never foreign keys into L1.** An fk would either block the replay's delete or cascade it into the insight.
- **The resolver takes the record.** `resolveEvidence({ keys, sessionRecordId })` ([07](07-query-api.md#resolveevidence)) looks each key up in the frozen record first, then in live L1, then reports it missing. Without a record id, it reads live L1 only. The copilot passes the newest ready record its tools read from.
- **Judges validate against the record.** `resolveEvalEvidenceKeys`, which rejects a judgement citing a key that doesn't exist, checks the keys against the record the run pinned, not against live L1. Otherwise a judgement could be rejected for citing a row that existed in its input.
- **The eval report resolves with the run's `session_record_id`**, so the chips and snippets show what the model saw. A row that no longer exists in live L1 renders as it was, with a quiet "since corrected" marker when live L1 differs.

`C:`, `P:` and `T:` keys aren't capture keys and resolve as today.

## UI

The eval inspector ([A1](../timed-assessments/analytics/a1-answer-board-evals.md)) gains an **Inputs** line for runs with a record: record built at, projector version, stream coverage ("812 of 815 events") and, for Approach, the `prompt_intent` and `recording_observation` runs. It reads `loadSessionRecordSummary` ([04](04-session-record.md#reading-it)), never the record itself.

## Files

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `assessment_eval_run.session_record_id`; `inputs_pinned` on `assessment_eval_run_event_kind`; `assessment_approach.prompt_intent_run_id` and `recording_observation_run_id` (when eval-chain 11 lands) |
| `src/lib/enums/assessment-evals.ts` | `AssessmentEvalRunEventKind`, the missing TS mirror of `assessment_eval_run_event_kind` (`main` has only the pgEnum), with `InputsPinned` |
| `src/lib/schemas.ts` | The `inputs_pinned` payload |
| `src/server/services/assessment-evals/pin-eval-run-inputs.ts` | **new**: writes the columns and the event in one transaction |
| `src/server/services/assessment-evals/resolve-eval-evidence-keys.ts` | Checks against the pinned record |
| `src/server/services/capture-query/resolve-evidence.ts` | Resolves against the pinned record, with "since corrected" from live L1 ([07](07-query-api.md#resolveevidence)). PR 6 already trims the old resolver to GitHub keys (`resolveGithubEvidence`) |
| Eval inspector component | The Inputs line |

## Done when

- An eval that reads the record stores its `session_record_id` and an `inputs_pinned` event before its first model call. Eval-chain PR 3's AI-collaboration steps are the first such eval.
- After a projector bump and a manager re-run, the run row points at the new record, and the event log still names the old one for the earlier attempt.
- A citation of a row a replay deleted still resolves on the eval report, from the record, with the "since corrected" marker.
- A judgement citing a key that exists in the pinned record but not in live L1 is accepted; one citing a key in neither is rejected.
- `code` and `engineering_process` runs have a null `session_record_id` and no `inputs_pinned` record id.

## Open questions

1. **"Since corrected" in the UI.** Showing that live L1 now disagrees with what a model read is honest, but it invites "so is the score wrong?". The alternative is to show only what the model saw and leave the difference to the inspector. Recommendation: inspector only, until a recruiter asks.
