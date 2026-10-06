# 05 — Annotations (L3)

Part of [README](README.md). Reads L1 ([03](03-canonical-model.md)) and the L2 session record ([04](04-session-record.md)). Read by L4: evals, incidents, Approach, the copilot ([06](06-insight-lineage.md), [07](07-query-api.md)). The second model kind, `recording_observation`, has its own doc: [11](11-recording-observations.md).

An **annotation** is one derived fact about a scope, stored beside the facts it was derived from, never inside them. L3 is where every derived fact lives: numbers computed by code, and labels written by a model. Nothing above L3 computes its own numbers or labels from L1 rows.

This replaces `assessment_activity_metrics` and the `assessment_session_annotation` table that [eval-chain 10](../eval-chain/10-session-record.md#annotations) planned. That table is never built.

## Two producers

| Producer | What it is | Deterministic | When it runs | Example |
|---|---|---|---|---|
| `rule` | A pure function over L1 row types | Yes | Live after every projection, and once frozen when the session record is built | `prompt_count = 23` |
| `model` | A narrow labeller over items in a frozen session record | No, so it runs once per version and its output is kept | After each session record is built, and on demand by a consumer | `prompt_intent` on prompt `E:evt_812` = `fix` |

`human` (hand labels) is not a producer in this cut. [eval-chain 09](../eval-chain/09-validation.md) adds it if it stores its hand labels in the database.

## Storage

### `capture_annotation`

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | Rule rows: derived from `(scope_id, session_record_id, metric_name, version, subject_key)`, so a recompute upserts in place. Model rows: random, since they're never rewritten |
| `scope_id` | fk → `capture_scope`, cascade | |
| `session_record_id` | fk → the L2 session record, cascade, `NOT NULL` from PR 6 | The record the row was computed from. Until PR 6 it was null for **live** rule rows, which PR 6 drops ([pr6](pr6-cut-over.md#decisions)) |
| `run_id` | fk → `capture_annotation_run`, cascade, nullable | Set exactly when `producer = model` |
| `subject_key` | text, nullable | An L1 evidence key (`E:…`, `D:…`, `S:…`). Null for a scope-level value |
| `kind` | `capture_annotation_kind` pgEnum + TS enum `CaptureAnnotationKind` | `metric`, `prompt_intent`; `recording_observation` from PR 4b ([11](11-recording-observations.md)) |
| `producer` | `capture_annotation_producer` pgEnum + TS enum `CaptureAnnotationProducer` | `rule`, `model` |
| `version` | integer | The metric's rule version, or the kind's prompt version. A new version writes new rows |
| `metric_name` | `capture_metric_name` pgEnum + TS enum `CaptureMetricName`, nullable | Set exactly when `kind = metric` |
| `value_numeric` | numeric, nullable | For metrics. Null means "observable, but nothing to divide by" |
| `value` | jsonb, nullable, typed per kind | For labels and for metric breakdowns |
| `quote` | text, nullable | For model labels: the span the verifier checked. Null when `unclear` |
| `range_start`, `range_end` | timestamp, nullable | From PR 4b. Server clock. Set exactly when `kind = recording_observation` ([11](11-recording-observations.md#storage)) |
| `item_key` | text, nullable | From PR 4b. A row's identity within its run when it isn't an L1 row (`W3.2`, the second item of window 3). Null for every other kind |
| `created_at` | timestamp | |

Checks:

- `run_id` is set if and only if `producer = model`.
- `metric_name` is set if and only if `kind = metric`.
- `range_start` and `range_end` are both set or both null, with `range_start <= range_end` (PR 4b). The check doesn't name `recording_observation`: a new enum value can't be used in the migration transaction that adds it. The writer keeps ranges to that kind.

Unique, all `NULLS NOT DISTINCT`:

- rule rows: `(scope_id, session_record_id, kind, metric_name, version, subject_key)`;
- model rows: `(run_id, subject_key)`, widened to `(run_id, subject_key, item_key)` in PR 4b. `prompt_intent` rows have a null `item_key`, so its rule is unchanged.

**Adding a metric** means adding a `CaptureMetricName` value (a generated one-line migration), a constant and a function. No column changes. The README's earlier "not a migration" was wrong under the pgEnum rule.

**Time-range columns arrive in PR 4b**, with the first kind that writes a range ([Recording observations](#recording-observations)).

**No `confidence` column.** No labeller produces one. A categorical label plus a checked quote is the trust mechanism.

### `capture_annotation_run`

One row per labelling run of one model kind over one frozen record. It records what a model did, and gives L4 one id to cite instead of every row it read.

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | |
| `scope_id` | fk → `capture_scope`, cascade | |
| `session_record_id` | fk → the L2 session record, cascade | |
| `kind` | `capture_annotation_kind` | |
| `version` | integer | The kind's prompt version |
| `status` | `capture_annotation_run_status` pgEnum + TS enum `CaptureAnnotationRunStatus` | `running`, `completed`, `failed` |
| `model_id` | text, nullable | The model that served the run, not the one requested. Set on completion |
| `item_count`, `unclear_count` | integer | How many items were labelled, and how many came back `unclear` |
| `started_at`, `completed_at` | timestamp | |

- **Unique** on `(session_record_id, kind, version)`. A record is labelled once per kind and version.
- **A failed run is retried in place**: its rows are deleted, it's set back to `running` and rerun. This is the same rule eval-chain 10 uses for a failed record build.

## Rule features

### How they run

A feature is a pure function in `src/lib/helpers/capture-features/`, declared as:

- `name`: a `CaptureMetricName`;
- `version`: bumped when the function changes;
- `requires`: the stream capabilities ([01](README.md#l0--raw-capture)) it needs to see anything;
- `compute(rows)`: L1 rows in, a value out.

Because the session record's types are the L1 row types ([04](04-session-record.md)), the same function runs over live L1 and over a frozen record. Until PR 6 it ran at two moments; PR 6 drops the live one, so only frozen rows exist:

- ~~**Live**~~ (removed in PR 6), at the end of every projection run ([03](03-canonical-model.md#writing)): compute every feature over the scope's L1 rows, upsert them with `session_record_id = null`, and delete live rows the run didn't produce. It runs in the projector's transaction, so live metrics never trail L1. This replaces today's debounced rollup (`recompute-activity-metrics.ts`) and its call at freeze.
- **Frozen**, as the last step of the session record build: compute every feature over the record and insert the rows with `session_record_id` set. They're never recomputed for that record. A rule version bump writes new frozen rows the next time a record is built.

Evals read frozen rows, so a re-run sees the same numbers. The UI reads frozen rows; before a record exists it shows live L1 counts, not metrics ([pr6, 1.1](pr6-cut-over.md#11-the-working-with-ai-loader)). The copilot reads frozen rows only: it answers only about submitted attempts, from their record ([07](07-query-api.md#one-implementation-one-source)).

### Seen nothing vs. couldn't see

Today this is a nullable column per disclosure version. Here:

- **No row:** no stream in the scope has the feature's `requires` capabilities. The feature couldn't see anything, so it isn't written.
- **A row with `value_numeric = null`:** the scope could observe it, but the denominator is empty (a review rate with no agent turns).
- **A row with a number, including 0:** the value.

Consumers render "couldn't see" from a missing row, never from a zero.

**Unattributed changes are partly "couldn't see".** A `code_change` with origin `unattributed` ([03](03-canonical-model.md#snapshot-attribution)) is never folded into the human or the agent side. Line counts and shares by origin are computed over attributed lines only, and `attributed_line_coverage` is reported beside them: "94% of changed lines attributed; 6% unattributed (two agents' commands overlapped)". Evals get the `unattributed` rows and their candidate spans as they are.

### Today's metrics

Every column of `assessment_activity_metrics` either becomes a metric or is dropped.

| Metric | Computed from L1 | Needs a stream that sees |
|---|---|---|
| `prompt_count` | `agent_turn` rows. Absorbs `agent_turn_count`, since L1 has one turn per prompt | prompts |
| `median_prompt_gap_ms` | Gaps between consecutive turn starts | prompts |
| `median_prompt_chars` | Turn prompt text length | prompts |
| `interrupt_count`, `failed_turn_count` | Turn `outcome` | prompts |
| `plan_mode_prompt_count` | Turn permission mode | prompts |
| `tool_use_count` | Tool-call spans | tool calls |
| `permission_prompt_count` | Permission spans | tool calls |
| `compaction_count` | Compaction spans | tool calls |
| `session_count` | Top-level `agent_session` rows | prompts |
| `subagent_count`, `subagent_tool_call_count` | Sub-agent sessions and their tool-call spans | sub-agents |
| `subagent_type_counts` | Sub-agent sessions by type. `value` holds the `{ type: count }` map; `value_numeric` is null | sub-agents |
| `rejected_edit_count`, `modified_edit_count` | `code_change` status | edits |
| `manual_save_count` | `human_action` saves | saves |
| `manual_lines_changed` | `code_change` rows with origin `human`. Never includes `unattributed` | saves |
| `attributed_line_coverage` | **New.** Lines in `code_change` rows not `unattributed`, over all changed lines. `value_numeric` is null when nothing changed | working tree |
| `terminal_command_count` | `human_action` terminal commands | terminal |

**Dropped:**

- `worktree_count`, `workbench_commit_share`: workbench only.
- `first_activity_at`, `last_activity_at`: `capture_stream` carries first and last event times.
- `computed_through_received_at`: replaced by the projection watermark ([03](03-canonical-model.md#versioning-and-replay)).

**Kept, from the editor extension:** `active_ms`, `idle_ms`, `diff_review_ms`, `diff_review_count` and `review_after_turn_rate` came from workbench browser events. The editor extension emits the same idle and diff-view events, so L1 `human_action` has `idle` and `diff_viewed` rows and these become metrics ([03](03-canonical-model.md#human-activity)). They need a stream that sees idle or diff review.

**Added by [04](04-session-record.md#derived-values)**, replacing the session record's `derived` section: `agent_lines_kept`, `agent_lines_rewritten`, `agent_lines_reverted`, `agent_lines_unknown` (summed from `code_change` retention; need edits), and `recording_coverage_ratio`, `unrecorded_prompt_count`, `unrecorded_edit_count` (from `media_coverage` with turns and changes; need a scope that records).

New metrics are added by the consumer that needs them (for example, [eval-chain 05](../eval-chain/05-incidents.md) or [11](../eval-chain/11-approach.md)), not up front.

## Model labels

### Rules every model kind follows

Carried from [eval-chain 10](../eval-chain/10-session-record.md#annotations), unchanged:

- **Narrow.** A fixed categorical schema about one item, never a free summary of the session.
- **Unprimed.** The prompt never names a grading dimension.
- **Quote-checked.** Every label quotes the span it relies on, and code checks that the span is present in the item. A failed check becomes `unclear`. Video has no text to check, so `recording_observation` checks each item's clip time against its window and each cited `E:` key against the window's context, and earns trust by calibration on hand-labelled fixtures instead ([11](11-recording-observations.md#verification)).
- **Versioned.** Each kind has its own prompt version. A new version means a new run and new rows; old rows stay so stored insights can still be traced.
- **Not graded until validated.** A scoring path may read a kind only after [eval-chain 09](../eval-chain/09-validation.md) measures its agreement with hand labels. Descriptive consumers (Approach) can read it from day one.

### How a labelling run works

One Inngest function, `capture-annotation-label`, keyed by `(session_record_id, kind)`, concurrency 1, `queue` mode. Two triggers:

- **`capture/annotation.requested`** `{ sessionRecordId, kind }`, sent by the record build after it stores a `ready` row, once per kind in `CAPTURE_EAGER_ANNOTATION_KINDS` ([04](04-session-record.md#the-function), [pr4](pr4-session-record.md#corrections-to-04-05-and-the-pr-plan)) (`prompt_intent`; `recording_observation` joins in PR 4b). Eager, because the copilot's `list_turns` intent filter ([07](07-query-api.md#listturns)) reads labels inside a chat reply, which can't wait on a model.
- **`step.invoke`** by a consumer with the record id, which gets back the run id. If the eager run already finished, that's immediate; if it's running, the invoke queues behind it.

1. `read-or-claim`: if a `completed` run exists for this record, kind and current version, return it. Otherwise insert one, or reset a `failed` one, as `running`.
2. `label`: send the record's items for this kind, in record order, in batches of `CAPTURE_ANNOTATION_BATCH_SIZE` (default 40) per structured call. Each kind defines its items and the context each one carries.
3. `verify-and-write`: check each label's quote against the item's text, turn failures into `unclear`, and insert the rows.
4. `complete`: set `completed`, `model_id` and the counts.

`onFailure` sets `failed`. Consumers carry on without the kind. Approach, for example, falls back to rules that don't need intents.

Regenerating a consumer (an Approach regenerate, an eval re-run) reuses the completed run. Only a prompt version bump labels again.

### Model

Every kind calls a new constant, `MODEL_CAPTURE_ANNOTATION`, through OpenRouter, like every other production stage. It lives in `src/lib/constants/models.ts`. Picking a category from a fixed list is easy work, so it sits on the flash tier (`MODEL_COMMIT_SUMMARY`'s), not the eval judges' tier.

Items are candidate data, so calls send `OPENROUTER_PROVIDER_PREFERENCES` (ZDR). A `:free` model is never used here, because free endpoints log prompts.

At flash prices a session's prompts take one or two calls and cost about a cent. Long pasted prompts raise the input, but it stays in cents.

### `prompt_intent`

The first model kind. One label per user prompt, with `subject_key` = the turn's `E:` key.

**Items.** Every `agent_turn` in the record except `blocked` ones. A blocked prompt never reached the agent ([03](03-canonical-model.md#turns)), so it gets no row and doesn't count in `item_count`. Sub-agent prompts aren't turns, so they're never labelled.

**Context.** Each item carries:

- `prompt_text`, the text that's labelled;
- the previous turn's `final_reply` in the same session, clipped to its last `CAPTURE_ANNOTATION_REPLY_CONTEXT_CHARS` (1,000) characters. It's null for a session's first turn.

The reply is there because short prompts ("yes", "no, the other one", "continue") carry their intent in what they answer. An approval takes the intent and scope of what it approves: "yes" after a plan for the whole task is `implement`, `whole_task`; "ok" after "I can fix the 4 bugs" is `fix`, `one_part`, quoting "ok". Without it, those prompts would come back `unclear`. The quote check runs against `prompt_text` only, so a label can't rest on the agent's words.

The schema is [eval-chain 10's](../eval-chain/10-session-record.md#prompt_intent), unchanged:

| Field | Values |
|---|---|
| `intent` | `explore`, `plan`, `implement`, `fix`, `verify`, `refactor`, `redirect`, `other`, `unclear` |
| `scope` | `whole_task`, `one_part`, `small_tweak`, `unclear` |

`PromptIntent` and `PromptScope` stay TS-only enums, because the values live in jsonb.

## Not in this cut

### Recording observations

Moved to its own doc and PR: [11](11-recording-observations.md), [PR 4b](pr-plan.md#pr-4b--recording-observations). "How did they get to their submission?" is the incident-independent video question this section was waiting for. [Eval-chain 06](../eval-chain/06-targeted-recording-check.md)'s incident answers still stay **on the incident (L4)**: incidents are L4, and those questions are chosen by incident kind, so their answers aren't neutral facts another consumer could reuse.

### `incident_tag`

Dropped from the kind list. Incidents and anything tagged onto them are L4 ([eval-chain 05](../eval-chain/05-incidents.md)).

## Reading annotations

Service functions in `src/server/services/capture-annotations/`:

- `loadRecordMetrics({ sessionRecordId })` (PR 6, in `capture-query/`): a typed `CaptureMetricName` → value map. Missing names mean "couldn't see". There's no live arm.
- `loadAnnotationRun({ runId })`: the run and its rows, keyed by `subject_key`.

**Lineage** ([06](06-insight-lineage.md)): an L4 row records its `session_record_id` (which pins every frozen metric it read, by version) and the `run_id` of each model kind it read.

## Effects on eval-chain

- [10](../eval-chain/10-session-record.md)'s `assessment_session_annotation` and `SESSION_ANNOTATION_BATCH_SIZE` are replaced by this doc. Its annotation rules and `prompt_intent` schema carry over unchanged.
- [11](../eval-chain/11-approach.md)'s `prompt-intent` step invokes `capture-annotation-label` instead, and a `recording-observation` step invokes it for the video kind ([agentic-data 11](11-recording-observations.md)).
- [04](04-session-record.md#eval-chain-docs-to-update) lists the matching updates to the eval-chain docs.

## Open questions

1. ~~**Live rule rows.** Their only readers are the Working with AI card and the copilot, in the ~15 min between submission and the frozen record, plus anything shown mid-session. If nothing needs metrics before the record exists, drop live rows and compute frozen ones only.~~ **Decided 2026-10-05: keep live rows**, frozen rows beside them. Revisit at PR 6, once every reader has switched ([pr4](pr4-session-record.md#decisions)). Since then the copilot stopped reading live rows (also 2026-10-05, [pr5](pr5-query-api.md#decisions)), which leaves the Working with AI card and anything shown mid-session. **Superseded at PR 6: live rows are dropped**; mid-session shows live L1 counts ([pr6](pr6-cut-over.md#decisions)).
2. **Defer `prompt_intent`.** At the cut over its only reader is the copilot's `list_turns` intent filter ([07](07-query-api.md#listturns)). It affects no score, and every reader carries on without it. Approach ([eval-chain 11](../eval-chain/11-approach.md)) is the reader it's built for. Shipping L3 with rule metrics only, and adding `prompt_intent` with Approach, removes the only model call from the cut over.

## Done when

- Every metric in the table reproduces today's value on a fixture scope, apart from `agent_turn_count` (absorbed) and the dropped metrics.
- A fixture scope with no editor stream writes no `manual_save_count` row, and the Working with AI card shows "couldn't see" for it, not 0.
- ~~A projection run upserts live rows in place: ids are unchanged and no duplicates appear.~~ From PR 6 a projection writes no annotation rows.
- Building a session record writes frozen rows; rebuilding the same record version writes none.
- Building a record triggers a `prompt_intent` run without any consumer asking.
- Two consumers invoking `capture-annotation-label` at once, or one racing the eager run, produce one run.
- A failed run, re-invoked, completes in place with no duplicate rows.
- Every non-`unclear` `prompt_intent` row carries a quote present in its prompt.
- A blocked turn gets no `prompt_intent` row, and the run's `item_count` excludes it.
- On a fixture, a "yes" prompt answering a proposed plan is labelled `implement`, not `unclear`.
- Bumping a metric's version writes new rows beside the old ones.
