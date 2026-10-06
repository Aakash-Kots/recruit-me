# PR 4 — Session record, frozen metrics, `prompt_intent`

`feat(capture): L2 session record, frozen metrics and prompt intent`

Part of [pr-plan](pr-plan.md). Builds [04](04-session-record.md), and from [05](05-annotations.md) the frozen rule rows, `capture_annotation_run` and the first model kind, `prompt_intent`. Checked against `main` @ `deffc89` (PR 3 merged). Line numbers refer to that tree.

After this PR, every submitted attempt gets one frozen `session_record` built from its L1 rows once ingest closes. A frozen copy of every rule metric is stored beside it, and every prompt in it gets an intent label. As in PRs 2 and 3, **nothing reads L2 or the labels yet**: evals, pages and the copilot are unchanged ([dual-write](pr-plan.md#before-you-start)). The first readers are PR 4b (recording observations), PR 5 (query API) and eval-chain 11 (Approach).

**Status: merged 2026-10-05.** Migration `0100_luxuriant_serpent_society`. Checked end to end on the dev stack ([Verified](#verified)).

## Decisions

| Decision | Detail |
|---|---|
| **Two checkpoints, one PR** | One branch, one migration, one merge, reviewed as two commit groups that each pass `bun run check`: [1, record + frozen metrics](#checkpoint-1--session-record--frozen-metrics) and [2, labelling runs + `prompt_intent`](#checkpoint-2--labelling-runs--prompt_intent). If [05's open question 2](05-annotations.md#open-questions) (defer `prompt_intent`) is settled as "defer", checkpoint 2 drops out whole, apart from the `run_id`/`quote` columns, which 4b needs anyway |
| **Live rule rows stay** | 05's open question 1, decided 2026-10-05: the projector keeps writing live rows after every projection. Frozen rows are written beside them. Revisit at PR 6, once every reader has switched and it's clear whether anything reads metrics before a record exists. **Superseded:** PR 6 drops live rows; the in-progress view reads L1 counts instead ([pr6](pr6-cut-over.md#decisions)) |
| **Projector version in the record key** | 04's open question 1, taken as recommended: unique on `(scope_id, head_sha, version, projector_version)`. A projector fix reaches the next record build; old records stay for lineage |
| **No shorter settle** | 04's open question 2 stays open. The build waits the full `CAPTURE_LATE_GRACE_MS` (15 min) after `ended_at` |
| **Readers land with their first caller** | `loadSessionRecordSummary`, `indexSessionRecord` (active spans, first landed edit, first check), the detail-page strip, and `E:`/`D:` key parsing and resolving have no caller in this PR. They ship with PR 4b, PR 5 or eval-chain 11, whichever reads them first. This PR only *writes* `E:` keys (as `subject_key`) |
| **Follow-up scopes get no record** | As in 04's Out of scope. The build resolves the attempt's `assessment` scope only |

## Corrections to 04, 05 and the pr-plan

Places where the code, or a closer look, differs from 04, 05 or the pr-plan. For this build, these win.

- **The projector would delete every frozen and model row.** `loadCurrentRows` (`load-scope-projection-input.ts:120-123`) loads every `capture_annotation` row for the scope. `diffScopeProjection` then deletes whatever this run's `computeCaptureFeatures` didn't produce. So the first projection after a record was built (a late commit, a replay) would delete its frozen metrics and its `prompt_intent` rows. The load filters to live rows: `session_record_id is null`. The diff then never sees frozen or model rows.
- **Frozen rows need their own ids.** A live row's id is UUIDv5 over `[scopeId, kind, name, version]` (`compute-capture-features.ts:63`). A frozen row adds the record id: `[scopeId, kind, name, version, sessionRecordId]`. Live ids don't change, so existing live rows are still upserted in place.
- **The model-row check can't name `model`.** 05's check is "`run_id` set iff `producer = model`". `model` is added to `capture_annotation_producer` in this migration, and `drizzle-kit migrate` runs every pending migration in one transaction. Postgres rejects a new enum value used in the transaction that added it. The check is `(run_id is not null) = (producer <> 'rule')`, which names only the existing value (the same trick as 4b's range check).
- **`quote` doesn't exist yet.** PR 2 shipped `capture_annotation` without it (`schema.ts:4330`). It's added here, with `session_record_id` and `run_id`.
- **Recording isn't a capability.** `CaptureFeature.requires` is one `CaptureCapability` (`types/capture.ts:698`). The three recording metrics need "a scope that records", and no stream has that capability. The recording features go in their own list, `RECORDING_FEATURES`. They're computed only when the rows have at least one `media_coverage` row. The projector writes those rows once the coverage stamp exists, so a scope that never records writes no recording metric ("couldn't see"), never 0. They run live too, like every feature.
- **`agent_lines_unknown` is the null-retention lines.** `code_change.kept_lines` is null "when the content is unknown" (`schema.ts:4219`). The four retention metrics sum, over agent-origin changes that landed: `kept_lines`, `rewritten_lines`, `reverted_lines`, and `lines_added` where `kept_lines` is null. All four need `edits`.
- **The record's dates survive jsonb as strings.** L1 row types carry `Date`s (`AgentTurnRow.startedAt`…). Stored in jsonb they come back as ISO strings, so `$type<SessionRecord>` alone would be a lie. The column is typed `StoredSessionRecord` (the same shape with dates as strings). `toSessionRecord` in `src/lib/helpers/session-record/` revives each part's date fields from a per-part list of keys. It isn't a zod schema: our own code wrote the record, and a schema would duplicate all eight row types.
- **The build calls the projection service directly.** 04's Done when asks whether `step.invoke` of the debounced projector waits out the debounce. That question goes away: the `project` step calls `projectCaptureScope` inside `step.run`. It runs after ingest has closed, so a debounced run racing it reads the same events and writes the same rows. A late external input (a commit, a recording stamp) can still land between the two loads. The older run then only upserts rows the newer one also wrote, because its deletes come from its own older snapshot. Either way, the freeze reads whatever has committed.
- **Eager labelling fans out per kind.** 05 has the label function triggered by `capture/session-record.ready` *and* keyed by `(session_record_id, kind)`, but the ready event carries no kind. Instead, the build's `announce` step sends one `capture/annotation.requested` per kind in `CAPTURE_EAGER_ANNOTATION_KINDS`, `{ sessionRecordId, kind }`, with no event id ([below](#found-while-building)). Consumers `step.invoke` the same function with the same data. `capture/session-record.ready` isn't added until something else listens to it. 4b then only adds `recording_observation` to the eager list. [11's Trigger](11-recording-observations.md#trigger) now says so.
- **`llm_call_stage` needs a value.** Usage rows are stamped with a stage, and `llm_call_stage` is a pgEnum (`schema.ts:216`). This PR adds `capture_annotation` (TS: `LlmCallStage.CaptureAnnotation`).
- **`awaitRecordingEvalStamp` throws on timeout.** It's unused on `main` today (`workers/activities/assessment-evals/await-recording-eval-stamp.ts`), and it raises `NonRetriableError` when no stamp arrives. The build needs it to carry on, and it's the only caller, so the throw goes: on timeout the helper returns the unstamped stamp and the record says `isStamped: false`. A later caller that must fail adds the throw at its own call site.
- **The rule unique key will block 4b.** Widened here to `(scope_id, session_record_id, kind, metric_name, version, subject_key)`, `NULLS NOT DISTINCT`, it also constrains model rows. `prompt_intent` rows are safe: there is one run per record, kind and version, and each has a distinct `subject_key`. 4b's `recording_observation` rows all have a null `subject_key`, though, so its second item would collide. When 4b adds `item_key` to the model unique key, it must add it to this one too. [pr-plan, PR 4b](pr-plan.md#pr-4b--recording-observations) now says so.

### Found while building

Further differences found while building this PR. The code follows these.

- **Live recording metrics are provisional before the stamp.** `project-media-coverage.ts` writes covered rows and gaps from uploaded segments before finalize stamps the recording; the stamp only replaces the screen gaps. So the `media_coverage` gate lets live recording metrics run early, on partial coverage. That's acceptable: live values are provisional anyway, and the frozen build waits for the stamp before it projects.
- **Not every part has a `startedAt`.** Code changes sort by `proposedAt ?? resolvedAt` (the key `apply-edit-retention.ts` uses), commits by `committedAt`, and rows with no start sort last. `unrecorded_edit_count` uses the same start.
- **Nothing `step.invoke`s yet.** The repo has no `step.invoke` anywhere, and this PR adds no consumer. Both functions are triggered by events only; the invoke path is declared by the shared `data` shape and gets exercised by its first consumer.
- **`announce` is in checkpoint 2.** In checkpoint 1 the eager list would be empty: a no-op step and an event with no consumer.
- **`announce` runs for a ready record too, with no event id.** If the announce were lost after a successful build, a resend of `assessment/evals.requested` would find the record ready and return before labelling. Announcing on both paths lets a resend recover it. An event id would dedupe that resend away for 24 hours; without one, a duplicate request costs one claim, which finds the completed run and stops.
- **Quotes are verified in each batch step.** The batch step already holds the prompt texts, so it verifies there and the final step is a plain write. Step history carries turn ids, labels and quotes, never prompt text.
- **No `CAPTURE_ANNOTATION_KINDS` registry yet.** One kind would make it a dead indirection. The event's `kind` is `z.literal(prompt_intent)` until 4b widens it.
- **A blocked prompt is skipped as context too.** The reply a prompt answers is the last non-blocked turn's `final_reply` in the same session, since a blocked prompt never reached the agent.
- **`unclear_count` counts `intent = unclear`.** Scope can be unclear on its own; intent is what the label is for.
- **`failSessionRecord` is keyed like the claim**, by `assessmentId` and `headSha`, because `onFailure` sees only the event, never the claimed row's id.
- **The record's `recording` holds the stamp** (`RecordingEvalStamp`: `isStamped`, `settleReason`), not separate `stamped` and settle-reason fields.
- **`sources` is `{ streams, recordingSegments, commits }`**, and the meta versions are read from the claimed row, so a record states the versions it was claimed at.
- **Input digests include `previousPath`.** Otherwise a rename and an add of the same blob at the same path would digest alike.
- **Coverage is measured from Start, not accept.** A timed scope opens at accept, but the stamp measures from the clock's start. Live projection reads `assessment.started_at` (or the follow-up's) as the scope's `workStartedAt`; the frozen build reads the `started` milestone. Measured from accept, the dead time before Start counted as uncovered: 0.978 instead of the stamp's 0.998.
- **union-alpha is retired.** OpenRouter 404s it, so `createStructuredCompletion` no longer tries a shared primary first: every stage calls its own `MODEL_*` directly.
- **Approvals take the intent of what they approve** (prompt version 2). Version 1 told the model "yes after a plan is implement", so "ok" after "I can fix the 4 bugs" came back `implement`, `whole_task`. Approach names phases from intents, so that unit would read `build`, not `debug`. Version 2: an approval or a permission reply takes the intent and scope of what the reply offered, and its quote is the approval itself.
- **Revival is per part.** `toSessionRecord` revives each part with its own function and looks each enum value up, throwing `SessionRecordUnreadableError` on an unknown one, rather than a generic list of date keys.

## Scope

### Checkpoint 1 — Session record + frozen metrics

#### 1.1 `session_record`

As [04, Storage](04-session-record.md#storage): `id` (random), `scope_id` (fk, cascade), `head_sha`, `version`, `projector_version`, `status` (`session_record_status`: `building`, `ready`, `failed`), `cutoff_at`, `record` (jsonb `StoredSessionRecord`, nullable), `part_counts` (jsonb `SessionRecordPartCounts`, nullable), `byte_size`, `built_at`, `created_at`. Unique on `(scope_id, head_sha, version, projector_version)`.

#### 1.2 Contents

`SessionRecord` in `src/lib/types/session-record.ts`, as [04, Contents](04-session-record.md#contents):

| Part | From |
|---|---|
| `meta` | `capture_scope` (ids, `started_at`, `ended_at`, `disclosure_version`) and `assessment` (environment, kind, timed or take-home, due and submitted times), plus `cutoffAt`, `SESSION_RECORD_VERSION`, `CAPTURE_PROJECTOR_VERSION`, and the `T:` milestones |
| `sources` | Per stream: source, provider, `source_key`, capabilities, `eventCount`, `projectedEventCount`, `inputDigest`. Plus the scope's projected and live recording-segment and commit counts |
| `sessions`, `turns`, `spans`, `codeChanges`, `commits`, `mediaCoverage`, `humanActions` | The scope's L1 rows, verbatim, as `CaptureRowSet` (`types/capture.ts:402`), ordered by `startedAt` then id |
| `recording` | `required`, `stamped`, the stamp's settle reason (`readRecordingEvalStamp`), and the takes (status, start, end, end reason) |

The parts use `CaptureRowSet`'s names (`sessions`, not 04's `agentSessions`), so `computeCaptureFeatures` and 07's `CaptureView` take the record's rows unchanged.

#### 1.3 Building it

`session-record-build` in `workers/workflows/session-record/build.ts`:

- **Triggers:** `assessment/evals.requested` (sent by `collect-assessment.ts:110` for every collected submission, beside `assessment-evals-run`), and `step.invoke` with the same `{ assessmentId, headSha }`.
- **Concurrency:** `event.data.assessmentId`, limit 1.
- **Steps:**
  1. **`read-or-claim`.** Resolve the attempt's `assessment` scope. No scope (an attempt accepted before scopes existed) → return `null`, build nothing, and log once. A `ready` row for `(scope, head, SESSION_RECORD_VERSION, CAPTURE_PROJECTOR_VERSION)` → return its id. Otherwise insert, or reopen a `failed`/`building` row, as `building`, with `cutoff_at = resolveCaptureIngestCloseAt(scope)`. If `ended_at` is still null, throw and let the retry find it set.
  2. **`await-ingest-close`.** `step.sleepUntil(cutoffAt)`. A build that starts after the cutoff skips straight on.
  3. **`await-recording`.** `awaitRecordingEvalStamp`, which returns the unstamped stamp on timeout. An attempt with no recording, or whose consent predates analysis, settles at once.
  4. **`project`.** `step.run` → `projectCaptureScope({ scopeId })` ([Corrections](#corrections-to-04-05-and-the-pr-plan)).
  5. **`build`.** Load, freeze and store, then write the frozen metrics, all in the one transaction described in [1.4](#14-freezing).
  6. **`announce`.** Send `capture/annotation.requested` for each kind in `CAPTURE_EAGER_ANNOTATION_KINDS`. Added in checkpoint 2, and run for a record that was already ready too ([below](#found-while-building)).
- **Returns** `{ sessionRecordId }` only. The record never crosses a step.
- **`onFailure`** sets the row `failed`. Nothing reads it yet, so no consumer settles.

`resolveCaptureIngestCloseAt(scope)` (**new**, `src/lib/helpers/capture/`) returns `ended_at + CAPTURE_LATE_GRACE_MS`. `isCaptureIngestOpen` uses it for its closed branch, so the two can't drift.

#### 1.4 Freezing

`buildSessionRecord({ sessionRecordId })` in `src/server/services/session-record/`:

1. **Load**, in one repeatable-read, read-only transaction (`loadSessionRecordInputs`):
   - the scope and assessment fields `meta` needs;
   - each stream's `event_count` and `projected_event_count`;
   - the scope's L1 rows: `loadCurrentRows` moves out of `load-scope-projection-input.ts` into its own exported file, `load-scope-l1-rows.ts`, and both callers use it;
   - for the digests: each stream's event ids up to its watermark in `ingest_ordinal` order, with `body_refs` and, for snapshot events, the manifest's blob shas. Ids and hashes only, no payloads;
   - the recording takes and stamp.
2. **Freeze**: the pure `freezeSessionRecord(inputs)` sorts and copies the rows and fills `meta` and `sources`. It computes each stream's `inputDigest` as [04, Input digests](04-session-record.md#input-digests) describes. No projection rule runs here.
3. **Compute** the frozen metrics: `computeCaptureFeatures({ scopeId, sessionRecordId, rows: record, scopeSpan: { startedAt, endedAt }, capabilities })`. The span runs from the `started` milestone (the candidate's Start, not accept) to `meta.endedAt`, the same start live projection and the coverage stamp use; the capabilities are the union of `sources`.
4. **Store**, in one transaction: set `record`, `part_counts`, `byte_size`, `built_at` and `ready`, guarded on `status <> 'ready'`, and insert the metric rows with `session_record_id` set and `onConflictDoNothing`. If the guard matches no row, another build won the race, so return its id and write nothing.

A stream whose `projected_event_count` trails `event_count` (an ingest that started before the close but committed after step 4) is recorded as it is, and logged. The build doesn't wait for it.

#### 1.5 Seven new metrics

From [04, Derived values](04-session-record.md#derived-values). They're computed live and frozen like every feature:

| Metric | Rule | Gate |
|---|---|---|
| `agent_lines_kept` | Σ `kept_lines` over landed agent-origin changes | `edits` |
| `agent_lines_rewritten` | Σ `rewritten_lines`, same rows | `edits` |
| `agent_lines_reverted` | Σ `reverted_lines`, same rows | `edits` |
| `agent_lines_unknown` | Σ `lines_added` where `kept_lines` is null, same rows | `edits` |
| `recording_coverage_ratio` | Covered ms over the work span (Start to scope end), from `media_coverage` | `RECORDING_FEATURES` |
| `unrecorded_prompt_count` | Turns whose start falls in a gap | `RECORDING_FEATURES` |
| `unrecorded_edit_count` | Landed code changes whose start falls in a gap | `RECORDING_FEATURES` |

"Landed" means status `applied` or `modified`. The retention metrics go in `code-change-features.ts`; the recording ones in a new `recording-features.ts`.

### Checkpoint 2 — Labelling runs + `prompt_intent`

#### 2.1 `capture_annotation_run` and the annotation columns

`capture_annotation_run` as in [05, Storage](05-annotations.md#capture_annotation_run): `id`, `scope_id`, `session_record_id` (fk, cascade), `kind`, `version`, `status` (`capture_annotation_run_status`: `running`, `completed`, `failed`), `model_id`, `item_count`, `unclear_count`, `started_at`, `completed_at`. Unique on `(session_record_id, kind, version)`.

`capture_annotation` gains `session_record_id` (fk → `session_record`, cascade), `run_id` (fk → `capture_annotation_run`, cascade) and `quote`. The schema comment changes from "One live rule value…" to cover all three row types.

#### 2.2 `capture-annotation-label`

`workers/workflows/capture-annotations/label.ts`. Triggered by `capture/annotation.requested` `{ sessionRecordId, kind }` and invokable with the same data. Concurrency 1 per `sessionRecordId + kind`. Steps, as [05, How a labelling run works](05-annotations.md#how-a-labelling-run-works):

1. **`read-or-claim`.** If a `completed` run exists for `(record, kind, current version)`, return it. Otherwise insert one, or reclaim a `failed` or stale `running` one (with concurrency 1, nothing else can be running it) and set it to `running`. It has no rows to delete, since rows are only written with completion.
2. **`label-batch-<first turn id>`**, one step per batch of `CAPTURE_ANNOTATION_BATCH_SIZE` (40) items. Each step loads the record and the item texts itself. It verifies its own quotes while the texts are loaded, and returns only the verified labels and the serving model.
3. **`write`.** In one transaction: insert the rows, and set the run to `completed` with `model_id` (the `servingModel` of the last batch) and its counts. A run is either complete or has no rows.
4. **`onFailure`** sets `failed`.

Each kind will be one entry in `CAPTURE_ANNOTATION_KINDS`: `version`, `listItems(record)`, `buildMessages(items)`, `schema`, and `verify(item, label)`. With only `prompt_intent`, the registry would have one caller, so this PR calls `prompt_intent`'s helpers directly and 4b adds the registry ([below](#found-while-building)). 4b adds `recording_observation`, which doesn't fit text batches. The entry shape is what's shared, not the batch loop: 4b supplies its own steps.

#### 2.3 `prompt_intent`

As [05, `prompt_intent`](05-annotations.md#prompt_intent):

- **Items:** the record's turns except `blocked` ones, in record order. `subject_key` is `E:<turn id>`, written by a new `toCaptureEvidenceKey`.
- **Context:** `prompt_text`, plus the previous turn's `final_reply` in the same session (by `ordinal`), cut to its last `CAPTURE_ANNOTATION_REPLY_CONTEXT_CHARS` (1,000) characters. Both are read from `capture_body` by `loadCaptureBodies({ scopeId, sha256s })` (**new**; nothing loads bodies by hash outside the projector today).
- **Output:** `promptIntentBatchSchema` in `src/lib/schemas.ts`: `{ labels: { item: number, intent: PromptIntent, scope: PromptScope, quote: string }[] }`. `PromptIntent` and `PromptScope` are TS-only enums in `src/lib/enums/capture.ts`; their values are 05's.
- **Verify:** after collapsing whitespace, the quote must be a non-empty substring of `prompt_text`. Otherwise the row is written with `intent` and `scope` set to `unclear` and `quote` null. An item the model skipped gets the same treatment, so `item_count` always equals the number of items. If the model labels the same item twice, the first label wins.
- **Model:** `createStructuredCompletion` on `MODEL_CAPTURE_ANNOTATION = "z-ai/glm-5.3-flash"` (**new** in `models.ts`, `MODEL_COMMIT_SUMMARY`'s tier), stage `LlmCallStage.CaptureAnnotation`, low reasoning effort. The call carries `OPENROUTER_PROVIDER_PREFERENCES` (ZDR), as every stage's does. union-alpha, once every stage's primary, was retired by OpenRouter and is gone. Never a `:free` model.
- `CAPTURE_PROMPT_INTENT_VERSION = 2` (approvals, [above](#found-while-building)); `CAPTURE_EAGER_ANNOTATION_KINDS = [PromptIntent]`.

## Schema and enums

All in `src/server/db/schema.ts`, each with its matching TS enum, edited together:

| pgEnum | Change |
|---|---|
| `capture_annotation_kind` | + `prompt_intent` |
| `capture_annotation_producer` | + `model` |
| `capture_metric_name` | + `agent_lines_kept`, `agent_lines_rewritten`, `agent_lines_reverted`, `agent_lines_unknown`, `recording_coverage_ratio`, `unrecorded_prompt_count`, `unrecorded_edit_count` |
| `llm_call_stage` | + `capture_annotation` |
| `session_record_status` | **New**: `building`, `ready`, `failed` (TS `SessionRecordStatus`, `src/lib/enums/session-record.ts`) |
| `capture_annotation_run_status` | **New**: `running`, `completed`, `failed` |

| Table | Change |
|---|---|
| `session_record` | **New** ([1.1](#11-session_record)) |
| `capture_annotation_run` | **New** ([2.1](#21-capture_annotation_run-and-the-annotation-columns)) |
| `capture_annotation` | + `session_record_id`, `run_id`, `quote`. `capture_annotation_rule_unique` gains `session_record_id`. New `capture_annotation_model_unique` on `(run_id, subject_key)`, nulls distinct (rule rows all have a null `run_id`). New checks: `(run_id is not null) = (producer <> 'rule')`, and `run_id is null or session_record_id is not null` |

`CaptureAnnotationRow` gains `sessionRecordId`, `runId` and `quote`. Live rows carry `null` for all three. `CaptureAnnotationValue` gains the `{ intent, scope }` arm.

## Migration

Generated. It uses `ADD VALUE` on four existing enums. The checks name only `rule`, so nothing in the migration uses a value it adds. The rest is new types, new tables, nullable columns, and one unique key dropped and recreated wider. No hand fix and no rename prompt. Existing live rows get `session_record_id = null`, which is what they are.

## After merge

1. `bun run db:generate` from this branch, rebased onto the latest `main`.
2. Merge.
3. `bun run db:migrate`.

No wipe and no replay: capture data from PR 3 stays valid. Any attempt submitted after the deploy gets a record about 15 minutes after submission. To get a record for an attempt submitted before the deploy, resend its `assessment/evals.requested` from the Inngest dashboard with a fresh event id. That also re-runs its evals, which are idempotent per head.

## Tests

New:

| File | Covers |
|---|---|
| `tests/unit/session-record/freeze-session-record.test.ts` | A fixture's L1 rows → a hand-written record, every row unchanged; parts ordered by `startedAt` then id; `sources` keeps a trailing watermark as it is |
| `tests/unit/session-record/to-session-record.test.ts` | A `JSON.parse(JSON.stringify(record))` round trip revives to an equal record |
| `tests/unit/session-record/input-digest.test.ts` | Same events → same digest; an event past the watermark leaves it unchanged; a changed `body_refs` hash changes it |
| `tests/unit/capture/resolve-capture-ingest-close-at.test.ts` | `ended_at + grace`; `isCaptureIngestOpen` agrees at the boundary |
| `tests/unit/capture-annotations/verify-prompt-intent.test.ts` | A quote present after whitespace collapse passes; an absent or empty one, or one quoting only the previous reply, → `unclear`; a skipped item → `unclear`; a duplicate label → first wins |
| `tests/unit/capture-annotations/list-prompt-intent-items.test.ts` | Blocked turns excluded; the previous reply comes from the same session, cut to its tail; the first turn gets null |

Updated:

- `compute-capture-features.test.ts`: the seven new metrics; a scope without `media_coverage` writes no recording metric; frozen ids differ from live ids, and live ids are unchanged from today.

## Done when

- `bun run check` passes after each checkpoint.
- 04's Done when, minus its `D:` resolver item (the resolver moves to its first reader) and its AI-collaboration re-run item (paused until eval-chain 07).
- 05's Done when for frozen rows and `prompt_intent`.
- On the dev stack (you run it), submitting a fresh V9/V10 attempt:
  - gives one `ready` record about 15 minutes later, with `sources` counts equal to its streams';
  - has frozen metric rows that equal the live ones;
  - leaves the record's frozen and `prompt_intent` rows in place after one more projection (a replay, or a late commit sync);
  - gives a `completed` `prompt_intent` run whose `item_count` is the number of non-blocked turns, with every non-`unclear` quote found in its prompt;
  - builds no second record and no second run when `assessment/evals.requested` is re-sent;
  - builds a second record and leaves the first when `CAPTURE_PROJECTOR_VERSION` is bumped and the build re-invoked.

## Verified

On the dev stack, 2026-10-05, a seeded own-harness timed attempt (Evalio, 14 Claude Code prompts, one sub-agent, recording on):

- One `ready` record about 15 minutes after submit, built once the finalize stamp landed.
- 24 frozen metric rows, equal in value to the 24 live ones, with their own ids.
- A `completed` `prompt_intent` run (version 1): 14 items, 0 unclear, every quote found in its prompt. Hand-checked against each prompt's purpose: 13 right, and "ok" labelled `implement` where `fix` fits, which prompt version 2 addresses.
- A second `assessment/evals.requested` built nothing and labelled nothing.
- Live `recording_coverage_ratio` equals the stamp (0.998) after the coverage fix. The test record's frozen row (0.978) predates it.

Not exercised by hand: the projector-version bump building a second record. Two issues showed up that predate this PR and are left open: a 36-line `human` change on a file the candidate never edited, and prompts blocked in the first minute while recording was live.

## Docs updated with this PR

- 05's open question 1 is marked decided; 04, 05, 11 and the pr-plan point at `capture/annotation.requested`; the pr-plan links this doc, and its PR 4b migration widens the rule unique key too.
- [eval-chain 10](../eval-chain/10-session-record.md) and [eval-chain pr-plan](../eval-chain/pr-plan.md): the rows of [04, Eval-chain docs to update](04-session-record.md#eval-chain-docs-to-update) for 10 and the pr-plan. The others land with the PRs that implement them.

## Out of scope

- **PR 4b:** `recording_observation`, `CaptureView`, `getWindow`, `renderCaptureRows`, and `O:` keys.
- **PR 5:** every reader: the query API, copilot tools, `loadScopeMetrics`, `indexSessionRecord`, and evidence-key parsing and resolving.
- **PR 6:** switching the Working with AI card and evals to frozen rows, lineage columns on L4, and renaming `WORKBENCH_PROMPT_TEXT_MAX_CHARS`.
- Records for follow-up scopes, and simulation call turns.
- The workbench.
