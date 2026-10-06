# Agentic data layer — one layered store for how candidates work with agents

Base plan for re-architecting how we store agent-use data, so every analysis of a candidate's work (Code, AI collaboration, Approach, the recording, the copilot, future cross-candidate analytics) reads one model instead of loading scattered tables its own way.

This is the **base doc**. Area docs (below) hold the detail. Where an area doc and this README disagree, the area doc wins.

**Ships before everything else in [eval-chain](../eval-chain/README.md) from PR 3a on.** The eval-chain docs are updated to build on this layer, not the other way round (see [Sequencing](#sequencing)).

## Why

Agent-use data is spread over peer tables with no layering:

- **Raw facts, derived numbers and model outputs sit side by side.** `assessment_session_event`, `assessment_agent_message` and `assessment_code_edit` (raw) sit next to `assessment_activity_metrics` (a rollup whose columns are null or not by disclosure version) and `assessment_ai_collaboration_digest` and `assessment_eval_run` (model output). Nothing records which inputs produced which output.
- **Everything is keyed to `assessment`, and partly to the workbench.** `assessment_agent_session.worktree_id` and `assessment_code_edit.worktree_id` are `NOT NULL`. `assessment_session_event_kind` has 45 values, about half of them workbench browser and sandbox events. The workbench is deprioritised.
- **Every analysis re-derives the vocabulary.** "A turn", "a verify command", "a landed edit" and "a permission decision" are each computed in several loaders (`load-ai-collaboration-inputs.ts`, `summarize-ai-collaboration-turns.ts`, `summarize-agent-edit-retention.ts`, the old observed-workflow loaders). Two analyses of one submission can disagree about what happened.
- **Clocks are not reconciled.** Events carry the emitter's `occurred_at`, recording segments carry the server clock. Joining agent activity to video means guessing.
- **Nothing is queryable across candidates.** The planned session record ([eval-chain 10](../eval-chain/README.md)) is a jsonb blob, which fixes reproducibility for one submission but can't answer "how does this candidate compare with everyone else on this brief?".

## The idea

Five layers. Each is built only from the one below it, and each has one job.

```text
L4  Insights      evals, incidents, Approach, copilot answers
                  cite evidence keys; record the exact inputs they read
                        ▲
L3  Annotations   rule features (numbers) + model labels
                  on an evidence key or on the whole scope
                        ▲
L2  Snapshots     frozen session record per (scope, head, builder version)
                  reproducible input for evals; not where you query
                        ▲
L1  Canonical     session → turn → span, code_change,
                  human_action, commit, media_coverage
                  typed rows, server clock, deterministic, rebuildable
                        ▲
L0  Raw capture   capture_stream + append-only capture_event envelopes;
                  large texts in capture_body, by hash; kept for now, no expiry
```

| Layer | Written by | Deterministic | Retained | Queried by |
|---|---|---|---|---|
| L0 raw | ingest routes only | n/a (it is the source) | Lives as long as the scope, for now (see [Retention](#retention)) | L1 projectors only |
| L1 canonical | projector functions over L0 | **Yes** | Lives as long as the assessment | L2 builder, analytics, query API |
| L2 snapshots | session record builder over L1 | **Yes** | Lives as long as the assessment | evals and L4 consumers that need a frozen input |
| L3 annotations | feature functions (rules) and labellers (models) | Features yes, labels no | Lives as long as the assessment | L4, analytics, query API |
| L4 insights | evals, incidents, Approach, copilot | No | Lives as long as the assessment | UI |

Rules that hold across layers:

- **Only L0 is written by the outside world.** Ingest routes never write L1+ directly.
- **Consent is enforced at ingest.** L0 is source-faithful in shape, not in scope: what the accepted disclosure doesn't allow, or what redaction removes, is never written, as the hook mapper does today.
- **L1 is a pure function of L0.** A projector change bumps a version and replays L0 into fresh L1 rows. While L0 is retained, L1 can always be rebuilt. Nothing a projector reads may change after ingest, so a replay gives the same answer (see [Clock](#clock)).
- **No model writes L1 or L2.** Model output is L3 (labels) or L4 (insights), always beside the facts, never inside them.
- **Every L1 row's id is its evidence key, and the id is deterministic.** It's derived from the L0 identity of the event that opens the row, so a replay recreates the same id and every stored citation still resolves (see [Evidence keys](#evidence-keys)).
- **L1 never points into an L0 event.** Large texts live in `capture_body`, which belongs to the scope rather than to any event, and L1 rows reference bodies, never events. So L0 events can be given an expiry later without breaking anything (see [Retention](#retention)).
- **Every L4 row records what it read.** Session record id, the annotation rows read, prompt version, model. A disputed score can be traced back to the exact facts.

## Scope

Today every capture table has an `assessment_id` foreign key. The layer introduces a **capture scope**: the unit of work a stream belongs to.

| Scope kind | What it is | Today |
|---|---|---|
| `assessment` | One candidate attempt at an assessment, code or simulation | `assessment` |
| `follow_up` | The recorded follow-up session after submission | `assessment_follow_up` |

`capture_scope` is a small table (`id`, `kind`, `candidate_profile_id`, `organization_id`, `role_assessment_id`, consent and disclosure version, `started_at`, `ended_at`). Every L0–L3 table hangs off `scope_id`, so the follow-up uses the same model as the main attempt instead of growing its own tables. Detail in [01](01-scope-and-streams.md).

The subject is **typed nullable foreign keys, not a polymorphic `subject_id`**: `assessment_id`, `follow_up_id`, each cascading, with a check that exactly one is set and matches `kind`. A polymorphic id has no foreign key, so deleting an assessment would leave its capture data behind.

**Simulations are not a separate kind.** Every captured `simulation_conversation` already belongs to an assessment (only a recruiter's Test call has none, and it isn't captured), so a simulation attempt is an `assessment` scope and its call is an external input ([01](01-scope-and-streams.md#scope-kinds)). This replaces the earlier `simulation` kind.

Agentic-profile capture (candidates' own projects outside an assessment) was **removed on 2026-10-02** and is not a scope.

## L0 — Raw capture

Three tables: streams, their events, and the bodies the events name.

**`capture_stream`**: one source within one scope.

| Column | Notes |
|---|---|
| `scope_id` | fk → `capture_scope`, cascade |
| `source` | pgEnum: `agent_hooks`, `agent_transcript`, `editor_extension`, `working_tree_snapshot` ([01](01-scope-and-streams.md#sources)) |
| `provider` | `agent_provider` (`claude_code`, `copilot`); null for sources that aren't one agent's |
| `source_key` | What splits a source into streams: the Claude session id for hooks and transcripts, the checkout's `worktreeKey` for snapshots, null for the extension ([01](01-scope-and-streams.md#sources)) |
| `capabilities` | What this stream *could* observe (e.g. `prompts`, `edits`, `tool_results`, `human_saves`). Lets every consumer tell "didn't happen" from "couldn't see". Replaces the nullable-by-disclosure columns in `assessment_activity_metrics` |
| `first_event_at`, `last_event_at` | Cheap counters |
| `event_count` | Events accepted on this stream. Incremented in the same transaction as the insert, by the number actually inserted (duplicates don't count). The ingest side of the [watermark](#projection-watermark) |
| `projected_event_count`, `projected_version`, `projected_at` | The highest `ingest_ordinal` the last projection read, with which projector version, and when. The projection side of the watermark |
| `projected_unmatched_count` | Events the last projection couldn't place in L1 ([10](10-claude-code-transcript.md#projection)) |

Unique on `(scope_id, source, source_key)` with `NULLS NOT DISTINCT`, so two concurrent first events for a source with no key find one stream instead of creating two.

**`capture_event`**: the append-only envelope.

| Column | Notes |
|---|---|
| `stream_id` | fk → `capture_stream`, cascade |
| `seq` | Per-stream ordinal or client event id; unique per stream, so a replayed batch conflicts instead of doubling (the rule every ingest already follows) |
| `kind` | pgEnum, **source-faithful** (what the source called it), not our vocabulary. Workbench-only kinds are dropped |
| `payload_version` | Schema version of `payload` for this kind |
| `payload` | jsonb, small. Large texts (prompts, replies, tool output, edit content, patches) go to `capture_body`, one row per distinct text per scope keyed by sha256, and are named in the event's `body_refs` ([02](02-raw-capture.md#capture_body)) |
| `emitter_occurred_at` | Emitter clock, as sent. Kept for audit; projectors never read it |
| `sent_at` | Emitter clock when the batch left, as sent. Null for sources that don't batch (hooks) |
| `received_at` | Server clock |
| `occurred_at` | Server clock, corrected once at ingest and never changed (see [Clock](#clock)). The only time projectors read |

**What stays outside L0:** recording segments (already blobs with server-clock bounds), GitHub data we pull rather than receive (commits, pull requests, check runs), and a simulation's voice-call turns and events. These are **external inputs**: they stay in their own tables with their own retention (footage is deleted on its own schedule), and projectors read them beside L0 ([02](02-raw-capture.md#external-inputs)).

### Clock

Every source's times have to land on one clock, or agent activity can't be joined to video. The correction happens **once, at ingest**, and its result is stored:

- **Batched sources** (editor extension, recorder): the batch carries `sentAt`; the server notes `receivedAt`. Their difference is the emitter's skew. Each event's `occurred_at` is its emitter time shifted by that skew, clamped between the candidate's acceptance and `receivedAt`. This is today's `correctEventOccurredAt` rule, unchanged.
- **Hooks**: already stamped with the server's `receivedAt`, so `occurred_at = received_at`.

There's no stream-level offset that's refined over time. A mutable offset would make a replay next week produce different times from the original projection, and L1 would stop being a pure function of L0.

### Retention

**No raw retention window for now.** L0 rows and bodies live as long as their scope, so every scope can be replayed after a projector fix. **Decided 2026-10-02**, replacing the earlier decision that L0 expires.

L1 is still built as if L0 events could expire, so a window can be added later (for cost or privacy) without a redesign. **Bodies live for the scope's lifetime**: prompt text, final assistant text, plan text and patches sit in `capture_body`, keyed by `(scope_id, sha256)` and referenced from L0 events and L1 rows alike. Expiring L0 means deleting events, never a body an L1 row names, so no quote, citation or annotation dangles, and L1 copies no text to stay safe. Verification output tails are short and stay inline on the span.

## L1 — Canonical model

The vocabulary, defined once, as typed rows. Projector functions read L0 and write L1. Every timestamp here is on the **server clock**: L0's corrected `occurred_at`, copied as-is.

The vocabulary borrows the OpenTelemetry GenAI semantic conventions (session, operation, tool call, token usage) for naming. We don't adopt OTel infrastructure.

| Table | One row per | Key fields | Evidence key |
|---|---|---|---|
| `agent_session` | Agent session or sub-agent | provider, model, effort, permission mode, `parent_session_id`, `parent_span_id`, token and cost totals | `S:<id>` |
| `agent_turn` | User prompt to next prompt or turn end | prompt (a `capture_body` ref, shared with the L0 prompt body), permission mode at the time, outcome (`completed`, `interrupted`, `failed`), start, end, final assistant text, plan text if it exited plan mode | `E:` for the prompt event |
| `agent_span` | Tool call, permission decision, compaction, task, sub-agent launch, intermediate reply, API error inside a turn | `turn_id`, `parent_span_id`, kind, tool name, target paths, outcome, verification category (set when a Bash call runs a check), start, end | `E:` |
| `code_change` | File touched by one edit (today's ledger) | origin (`agent_tool`, `agent_shell`, `human`, `unattributed`), attribution basis, status, path, patch, proposed patch, lines, `turn_id`, `span_id` | `D:<id>` |
| `human_action` | Candidate-side action | kind (file opened, saved, diff viewed, terminal command, idle span), path, duration | `E:` |
| `commit` | Counted candidate commit | sha, message, size, `after_deadline` | `C:<sha>` |
| `media_coverage` | Covered or gap span of a recording | kind, start, end, gap reason | `R:<id>` |

Normalisation done once, here, and nowhere else:

- **Turn boundaries.** Sub-agent work belongs to the turn that launched it.
- **Permission pairing.** Each permission request is paired with the edit or command it gated.
- **Verify commands.** Identified by one pattern constant, matched per command segment, and stored as a `verification_category` label on the Bash span or terminal command that ran them. Not a table of their own.
- **Edit outcome.** `proposed` → `applied` / `modified` / `rejected` / `failed`, with retention (kept, rewritten, reverted lines) computed per change.
- **Clock.** Server clock everywhere, already corrected in L0.

L1 columns that analytics filters on are **typed columns, never inside jsonb**, so the tables can be exported to a columnar store unchanged (see [Analytics](#analytics)).

### Projection

A projector is ordinary deterministic code, no model: sort the scope's events by `(occurred_at, stream, seq)`, walk them, and emit rows. Same events in, same rows out.

- **Full recompute per scope, not incremental.** A turn's end, a permission's pairing and an edit's outcome depend on events that arrive later and on other streams (hooks live, editor batches late, snapshots on their own schedule). Recomputing the whole scope from L0 every run makes arrival order irrelevant. A scope is a few thousand events, so this is cheap. Today's metrics rollup already works this way.
- **Triggering.** Ingest sends `capture/scope.appended` after commit. The projector is debounced on it, keyed by `scope_id`, concurrency limit 1. During a live session L1 trails L0 by about the debounce period.
- **Writing.** One transaction per run: upsert every row the run produced (by deterministic id), delete the scope's rows the run didn't produce, then set the [watermark](#projection-watermark).

### Evidence keys

Keys name **L1 rows, never L0 rows**, so they survive any future L0 expiry. An L1 row's id is derived from the L0 identity of the event that opens it, so a replay recreates the same id:

- `agent_turn` and `human_action` take the id of their opening event, which keeps today's `E:<eventId>` keys valid. The resolver looks `E:` up in L1, not in L0.
- `agent_span` takes the opening event's id. Today's ordinal key `M:<sessionId>#<ordinal>` is dropped: a late event landing earlier would shift every ordinal after it and repoint stored citations ([03](03-canonical-model.md#deterministic-ids)).
- `code_change` takes the edit's client key (session + tool use, as `client_edit_id` is today).
- `agent_session` takes its stream plus the provider's session or sub-agent id.
- `commit` is its sha; `media_coverage` takes its segment.

No L1 id is ever a fresh random UUID. Otherwise a replay would orphan every citation stored in evals and incidents.

### Projection watermark

A projector runs a little after ingest, so L1 can trail L0. The watermark says whether it's caught up, exactly:

- `capture_stream.event_count` is bumped in the **same transaction** that inserts the events.
- The projector reads a stream's events and its `event_count` in **one snapshot**, so it sees both or neither of any in-flight insert. Each event takes the stream's next `ingest_ordinal` under the stream row's lock, so ordinals have no gaps. The projector stores the highest ordinal it read as `projected_event_count`, with `projected_version`: a position, so it also says *which* events the run saw.
- A stream is **caught up** when `projected_event_count = event_count` and `projected_version` is the current projector version. A scope is caught up when every stream is.

Counts, not timestamps. An ingest can stamp `received_at = 10:04:30` but commit at `10:04:33`. A projector reading at `10:04:32` misses it, yet a "projected through 10:04:32" mark would claim it's covered.

**Projector versioning.** Each L1 table carries `projector_version`. A projector change ships with a version bump and a replay job that rebuilds L1 for every scope (all L0 is retained for now). Because ids are deterministic, the replay updates rows in place and citations keep resolving. If a retention window is added later, scopes past it keep their old L1 rows, marked with the version that built them, so cross-candidate analytics either filters on `projector_version` or accepts the mix.

## L2 — Snapshots

The session record from [eval-chain 10](../eval-chain/10-session-record.md), unchanged in purpose: one frozen, LLM-free timeline per `(scope, head_sha, version, projector_version)` ([04](04-session-record.md)), built once after telemetry settles, read by every eval so a re-run reproduces.

What changes: **it's built from L1, not from the raw tables.** The builder becomes a selection and freeze over L1 rows, not a second normaliser. Its types (`SessionRecord`) are the L1 row types, so there's one vocabulary.

**The cutoff is a watermark, not a time.** After the late-telemetry grace, the builder `step.invoke`s the scope's projector, which queues behind any running projection and then projects everything committed so far. The builder freezes the resulting L1 and stores the per-stream `projected_event_count` it froze at. A record is then exact about what it covers ("812 of the 815 events on this stream; 3 arrived later"). It never silently misses events still waiting for projection.

## L3 — Annotations

One table, `capture_annotation`, for every derived fact about a scope, whether computed by code or labelled by a model. It replaces `assessment_activity_metrics` and eval-chain 10's planned `assessment_session_annotation`. Detail in [05](05-annotations.md).

Two producers:

- **`rule`: pure functions over L1 row types.** They run **live** at the end of every projection (upserted in place) and **frozen** once when the session record is built (tied to that record). Evals read the frozen rows. `assessment_activity_metrics` becomes `metric` rows in long format: one row per metric per scope per version. A missing row means no stream could see it; a null value means an empty denominator.
- **`model`: narrow labellers over a frozen session record.** Each runs once per `(record, kind, version)` as a `capture_annotation_run`, right after the record is built, and its rows are kept. The first kind is `prompt_intent` from eval-chain 10, unchanged in its rules (narrow, unprimed, quote-checked, versioned, not graded until validated).

Every annotation is on an L1 evidence key (`E:…`, `D:…`, `S:…`) or on the whole scope.

**Video is a second model kind.** `recording_observation` watches every recorded minute once, after the record is built, and stores neutral time-ranged facts: which app, what activity, AI used outside the harness, what was said aloud. It's what lets Approach count docs, browser and manual testing as work instead of idle time. Eval-chain 06's incident check stays L4: it asks questions chosen by incident kind. Agent activity and footage share one clock, so joining them is a range overlap. Detail in [11](11-recording-observations.md).

## L4 — Insights

Evals, incidents, Approach and copilot answers. They read L2 and L3, cite L1 keys, and store their inputs:

- `session_record_id` (the frozen L2 row);
- the `capture_annotation_run` id of each model kind read. Kind and version alone don't pin them: a model labeller re-run at the same version writes different rows. Frozen metrics are pinned by the session record id;
- prompt version and model.

`assessment_eval_run` gains the input columns, and each attempt logs what it pinned. Evidence keys on L4 rows are text, resolved against the record the insight read before live L1. Detail in [06](06-insight-lineage.md). The incident record from [eval-chain 05](../eval-chain/05-incidents.md) is L4. `assessment_ai_collaboration_digest` is deleted, as eval-chain 07 already plans.

## Query API

LLM consumers (incident evidence, the recording check, Approach's writer, the copilot) never get a whole session in context. They get a small read API over L1 and L3: pure functions over a frozen session record, exposed to the copilot as tools. Evals read the record they pin; the copilot reads the newest ready record, so it answers only about submitted attempts. Detail in [07](07-query-api.md).

- `listTurns({ scopeId, filter })`: by intent, outcome, time range, path touched, plan mode, failed verification after;
- `getWindow({ scopeId, from, to })`: every L1 row in a range, with the L3 annotations on those rows;
- `listChanges({ scopeId, path })`: the edit history of a file, who wrote each change and the prompt before;
- `resolveEvidence({ keys })`: the existing resolver, extended with the new key kinds.

The pattern: query the annotations to find what matters, then fetch only that evidence.

## Analytics

Cross-candidate analytics (percentiles per brief or role, cohort comparisons) stay in **Postgres for now**. The layer is shaped so moving them out later is mechanical:

- L1 and `metric` annotations are flat, typed and append-mostly;
- every row carries `scope_id`, and scope carries organisation, candidate and brief ids;
- an export (DuckDB over Parquet in Storage, or ClickHouse) is a nightly copy of L1 + L3, not a redesign.

We add no analytics infrastructure until a concrete query is too slow in Postgres. Detail in [09](09-analytics-export.md).

## Where today's tables go

| Today | Becomes |
|---|---|
| `assessment_session_event` | Own-harness capture becomes L0 `capture_event`, projected into L1 `agent_turn`, `agent_span`, `human_action`. Dropped in PR 6 with the workbench ([08](08-migration.md#removed-with-the-workbench)) |
| `assessment_agent_session` | L0 `capture_stream` + L1 `agent_session` (no `worktree_id`). Dropped in PR 6 with the workbench |
| `assessment_agent_message` | L0 `capture_event` (transcript entries; bodies in `capture_body`); projected into `agent_turn` and `agent_span`. Dropped in PR 6 with the workbench |
| `assessment_code_edit` | L1 `code_change` (no `worktree_id`); its ingest becomes L0 events |
| `assessment_commit`, `assessment_pull_request`, `assessment_check_run` | Stay as GitHub mirrors; commits projected into L1 `commit`, check runs read in place |
| `assessment_activity_metrics` | L3 `metric` annotations |
| `assessment_recording`, `assessment_recording_segment` | Stay; read by the projector as an external input |
| `assessment_recording_coverage` | Stays as the recording's finalize stamp, minus the unrecorded counts (frozen metrics, [04](04-session-record.md#derived-values)); projected into L1 `media_coverage` ([08](08-migration.md#stays-unchanged)) |
| `assessment_ai_collaboration_digest` | Deleted in PR 6 with the AI-collaboration pause |
| `assessment_eval_run`, `assessment_eval_run_event` | L4, gaining input-lineage columns with eval-chain PR 3 ([06](06-insight-lineage.md)) |
| `simulation_conversation_turn`, `simulation_conversation_event` | Stay; an external input to the simulation attempt's `assessment` scope |
| `assessment_sandbox` | Stays for the follow-up, minus `purpose` (PR 6) |
| `assessment_worktree`, `candidate_agent_credential` | Dropped in PR 6 with the workbench |
| `agentic_capture_*` | **Deleted 2026-10-02** with the agentic profile |

## Docs

Organised by area, not by PR. The PR split comes after.

| Doc | Area |
|---|---|
| [01 — Scope and streams](01-scope-and-streams.md) | `capture_scope` (typed subject FKs), `capture_stream`, sources, capabilities, consent and disclosure on the scope |
| [02 — Raw capture (L0)](02-raw-capture.md) | The envelope, source-faithful kinds, consent gate, clock correction at ingest, capture bodies, idempotency, ingest route changes, external inputs |
| [03 — Canonical model (L1)](03-canonical-model.md) | Every L1 table, the normalisation rules, deterministic ids and evidence keys, projectors, the watermark, versioning and replay |
| [04 — Session record on L1 (L2)](04-session-record.md) | The record as a frozen copy of L1, keyed by scope, head and both versions; the build steps; what happens to PR 3a; the eval-chain doc updates |
| [05 — Annotations (L3)](05-annotations.md) | `capture_annotation` and `capture_annotation_run`, live and frozen rule metrics, `prompt_intent` |
| [06 — Insight lineage (L4)](06-insight-lineage.md) | What each insight records about its inputs, per-attempt pinning, citations resolved against the frozen record |
| [07 — Query API](07-query-api.md) | Pure read functions over a session record, rendering budgets, the copilot tools that replace today's |
| [08 — Cut over from today's tables](08-migration.md) | One cut over for the whole series: what's dropped, what's removed with the workbench, every reader that switches, the AI-collaboration pause, the migration, the purge script, the build order |
| [09 — Analytics export](09-analytics-export.md) | Shape rules 01–05 keep now; when and how to export; free text stays in Postgres |
| [10 — Claude Code transcript sync](10-claude-code-transcript.md) | The `agent_transcript` source end to end: committed-script upload, ingest, projection into L1, disclosure. Moved from own-harness 08e |
| [11 — Recording observations (L3)](11-recording-observations.md) | The `recording_observation` model kind: whole-session Gemini windows, neutral schema, time-ranged rows, `O:` keys, model and cost, retention |
| [PR plan](pr-plan.md) | How 01–08, 10 and 11 ship: six stacked PRs plus 4b, dual-write until the cut over |
| [PR 1 — Scope + raw capture](pr1-scope-and-raw-capture.md) | Build doc for PR 1, checked against the code |
| [PR 6 — Cut over](pr6-cut-over.md) | Build doc for PR 6: readers switch, live rule rows dropped, the workbench removed (follow-up kept), drops and the purge |

## Sequencing

1. **Six stacked PRs ship the series** (01–08 and 10), one layer each, checked on real sessions before the next is built ([pr-plan](pr-plan.md)). PR 4b (11, recording observations) goes between PRs 4 and 5. Today's tables are written beside L0 until PR 6, the one hard cut. There, the AI-collaboration eval is paused until eval-chain 07, the copilot's old tools go, and the in-attempt workbench is removed ([pr6](pr6-cut-over.md)).
2. **Eval-chain PR 3 onward build on it.** PR 3a (session record) is doc 04 here and is folded into the cut over. PRs 3–7 read L1, L2 and L3 instead of the raw tables, and pin their inputs as 06 says; PR 3 ships 06's lineage columns.
3. **The analytics export (09) waits for a real need.**

Eval-chain PRs 1 and 2 are already merged and unaffected.

## Decisions

| Decision | Status |
|---|---|
| Agentic-profile capture is removed entirely (tables, routes, CLI commands, UI, docs) | Decided 2026-10-02 |
| No raw retention window for now; L0 lives as long as its scope. ~~L1 still copies in what it keeps~~ Bodies outlive events instead (next row) | Decided 2026-10-02 |
| Cut over, no backfill: today's capture tables and their data are deleted | Decided 2026-10-02 |
| `follow_up` is a scope in the first cut, beside `assessment`. Simulations are `assessment` scopes, not a kind of their own | Proposed |
| This layer ships before eval-chain PR 3a onward; eval-chain docs are updated to build on it | Decided 2026-10-02 |
| ~~The whole series (01–08, 10) ships as one cut over~~ Superseded: six stacked PRs, today's tables dual-written until PR 6's cut over ([pr-plan](pr-plan.md)) | Decided 2026-10-02 |
| The capture CLI (`harness-cli/`, `@telos/cli`) is deleted in PR 1 | Decided 2026-10-02 |
| The editor extension stores nothing until V9/V10 disclose it (PR 3); no own-harness disclosure mentions it today | Decided 2026-10-02 |
| The AI-collaboration eval is paused (settles `BeingRebuilt`) from the cut over until eval-chain 07, rather than ported to L1 | Decided 2026-10-02 |
| Model labels run eagerly after each session record is built, so the copilot can filter by them | Decided 2026-10-02 |
| The copilot answers only about submitted attempts, from the newest ready session record; there's no live query view ([07](07-query-api.md#one-implementation-one-source)) | Decided 2026-10-05 |
| Five layers, each built only from the one below; only L0 is written by ingest | Proposed |
| No model writes L1 or L2; model output is L3 or L4 | Proposed |
| `capture_scope` replaces `assessment_id` as the parent of capture data | Proposed |
| All times are corrected to the server clock once at ingest and stored on L0; projectors never re-derive them | Proposed |
| L1 ids are deterministic (derived from L0 identity) and are the evidence keys; keys never name L0 rows | Proposed |
| ~~L1 copies in any body it keeps; nothing above L0 points into an L0 blob~~ Superseded: each large text is stored once per scope in `capture_body`, keyed by sha256, and L0 events, L1 rows and L2 records all reference it ([02](02-raw-capture.md#capture_body)). Storage blobs, their cache and sweep are gone | Decided 2026-10-04 |
| Projectors do a full recompute per scope, debounced; caught-up is a count watermark per stream | Proposed |
| L2's cutoff is the projection watermark, reached by invoking the projector before freezing | Proposed |
| `capture_scope` uses typed nullable FKs per subject, not a polymorphic id | Proposed |
| One annotation table for rule features and model labels, keyed by evidence key | Proposed |
| ~~Video answers stay on incidents (L4) until an incident-independent video question exists~~ Resolved: "how did they get to their submission?" is that question; `recording_observation` is an L3 kind ([11](11-recording-observations.md)) | Decided 2026-10-04 |
| Recording observations watch every recorded minute, not a sample, and keep no roll-up or score; consumers compute structure by rule | Decided 2026-10-04 |
| `capture_annotation` gains `range_start`, `range_end` and `item_key`, set only for `recording_observation`; observations are cited as `O:<annotation id>` | Proposed |
| `MODEL_RECORDING_OBSERVATION` returns to `gemini-3.8-flash` on a paid key (flash-lite was a free-tier quota workaround); `gemini-3.1-pro-preview` if calibration shows misreading | Proposed |
| Metrics move to long-format annotations, computed live per projection and frozen per session record; `assessment_activity_metrics` is dropped | Proposed |
| Model labels run once per `(session record, kind, version)` and are cited by run id | Proposed |
| Stay on Postgres for analytics until a concrete query needs more | Proposed |
| Transcript sync ships as optional enrichment ([10](10-claude-code-transcript.md)); without it L1's token and intermediate-text columns are null and the scope lacks those capabilities | Proposed |
| Recordings, GitHub data and voice calls are external inputs read by the projector, not L0 streams | Proposed |
| The session record is a frozen copy of L1 rows, keyed by projector version as well, so a projector fix reaches the next eval run ([04](04-session-record.md#storage)) | Proposed |
| ~~`assessment_session_event`, `assessment_agent_session` and `assessment_agent_message` stay as the workbench's own tables~~ Superseded: PR 6 removes the in-attempt workbench and drops them; the follow-up sandbox stays ([pr6](pr6-cut-over.md#decisions)) | Decided 2026-10-05 |
| One `agent_span` table with a `kind` column, not a table per kind | Proposed |
| L0 is source-faithful: every mapping into our vocabulary (turns, edits, snapshot classification) moves from ingest routes into the projector | Proposed |
| Snapshot streams are keyed by checkout (`worktreeKey`), not session: the snapshot chain belongs to the folder ([01](01-scope-and-streams.md#sources)) | Proposed |
| A change no single writer explains is `unattributed`, never folded into human or agent; metrics report attribution coverage ([03](03-canonical-model.md#snapshot-attribution), [05](05-annotations.md#seen-nothing-vs-couldnt-see)) | Proposed |
| From V9/V10 the agent's Bash calls are bracketed by working-tree snapshots, so shell changes are attributed per command ([pr-plan, PR 3](pr-plan.md#pr-3--transcript--editor-extension)) | Proposed |

## Open questions

Each area doc keeps its own. The ones that cut across the series:

1. ~~**Retire the capture CLI**~~ Resolved 2026-10-02: `harness-cli/` is deleted in PR 1 ([pr-plan](pr-plan.md#pr-1--scope--raw-capture-l0)).
2. **Can a brief require transcript sync, or turn it off** ([10](10-claude-code-transcript.md#open-questions)).
3. ~~**Keep the workbench's tables, or remove the workbench with the cut over** ([08](08-migration.md#open-questions)). Recommendation: keep them; remove the workbench in its own plan.~~ **Decided 2026-10-05: removed in PR 6**, follow-up kept.
