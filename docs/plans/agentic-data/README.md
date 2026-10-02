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
L3  Annotations   features (numbers) + labels (model, video, rules)
                  on an evidence key or on a time range
                        ▲
L2  Snapshots     frozen session record per (scope, head, builder version)
                  reproducible input for evals; not where you query
                        ▲
L1  Canonical     session → turn → span, code_change, verification_run,
                  human_action, commit, media_coverage
                  typed rows, server clock, deterministic, rebuildable
                        ▲
L0  Raw capture   capture_stream + append-only capture_event envelopes;
                  large payloads in Storage; expires on a retention window
```

| Layer | Written by | Deterministic | Retained | Queried by |
|---|---|---|---|---|
| L0 raw | ingest routes only | n/a (it is the source) | **Expires** after the raw retention window | L1 projectors only |
| L1 canonical | projector functions over L0 | **Yes** | Lives as long as the assessment | L2 builder, analytics, query API |
| L2 snapshots | session record builder over L1 | **Yes** | Lives as long as the assessment | evals and L4 consumers that need a frozen input |
| L3 annotations | feature functions (rules) and labellers (models) | Features yes, labels no | Lives as long as the assessment | L4, analytics, query API |
| L4 insights | evals, incidents, Approach, copilot | No | Lives as long as the assessment | UI |

Rules that hold across layers:

- **Only L0 is written by the outside world.** Ingest routes never write L1+ directly.
- **Consent is enforced at ingest.** L0 is source-faithful in shape, not in scope: what the accepted disclosure doesn't allow, or what redaction removes, is never written, as the hook mapper does today.
- **L1 is a pure function of L0.** A projector change bumps a version and replays L0 into fresh L1 rows. While L0 is still retained, L1 can always be rebuilt. Nothing a projector reads may change after ingest, so a replay gives the same answer (see [Clock](#clock)).
- **No model writes L1 or L2.** Model output is L3 (labels) or L4 (insights), always beside the facts, never inside them.
- **Every L1 row's id is its evidence key, and the id is deterministic.** It's derived from the L0 identity of the event that opens the row, so a replay recreates the same id and every stored citation still resolves (see [Evidence keys](#evidence-keys)).
- **L1 never points into L0.** Anything L1 or L3 needs to keep is copied into L1 when projected, because L0 expires (see [Retention](#retention)).
- **Every L4 row records what it read.** Session record id, the annotation rows read, prompt version, model. A disputed score can be traced back to the exact facts.

## Scope

Today every capture table has an `assessment_id` foreign key. The layer introduces a **capture scope**: the unit of work a stream belongs to.

| Scope kind | What it is | Today |
|---|---|---|
| `assessment` | One candidate attempt at a technical assessment | `assessment` |
| `follow_up` | The recorded follow-up session after submission | `assessment_follow_up` |
| `simulation` | A job-simulation voice call | `simulation_conversation` |

`capture_scope` is a small table (`id`, `kind`, `candidate_profile_id`, `organization_id`, consent and disclosure version, `started_at`, `ended_at`). Every L0–L3 table hangs off `scope_id`, so the follow-up and simulation calls use the same model as the main attempt instead of growing their own tables.

The subject is **typed nullable foreign keys, not a polymorphic `subject_id`**: `assessment_id`, `follow_up_id`, `simulation_conversation_id`, each cascading, with a check that exactly one is set and matches `kind`. A polymorphic id has no foreign key, so deleting an assessment would leave its capture data behind. Whether `follow_up` and `simulation` move in the first PR or later is an [open question](#open-questions).

Agentic-profile capture (candidates' own projects outside an assessment) was **removed on 2026-10-02** and is not a scope.

## L0 — Raw capture

Two tables plus Storage.

**`capture_stream`**: one source within one scope.

| Column | Notes |
|---|---|
| `scope_id` | fk → `capture_scope`, cascade |
| `source` | pgEnum: `claude_code_hooks`, `claude_code_transcript`, `claude_code_otel`, `editor_extension`, `working_tree_snapshot`, `copilot`, `screen_recorder`, `camera_recorder`, `github`, `voice_call`, `server` |
| `provider_session_id` | e.g. the Claude session id; null for sources without one |
| `capabilities` | What this stream *could* observe (e.g. `prompts`, `edits`, `tool_results`, `human_saves`). Lets every consumer tell "didn't happen" from "couldn't see". Replaces the nullable-by-disclosure columns in `assessment_activity_metrics` |
| `first_event_at`, `last_event_at` | Cheap counters |
| `event_count` | Events accepted on this stream. Incremented in the same transaction as the insert, by the number actually inserted (duplicates don't count). The ingest side of the [watermark](#projection-watermark) |
| `projected_event_count`, `projected_version`, `projected_at` | How many of this stream's events the last projection read, with which projector version, and when. The projection side of the watermark |

Unique on `(scope_id, source, provider_session_id)` with `NULLS NOT DISTINCT`, so two concurrent first events for a source with no session id find one stream instead of creating two.

**`capture_event`**: the append-only envelope.

| Column | Notes |
|---|---|
| `stream_id` | fk → `capture_stream`, cascade |
| `seq` | Per-stream ordinal or client event id; unique per stream, so a replayed batch conflicts instead of doubling (the rule every ingest already follows) |
| `kind` | pgEnum, **source-faithful** (what the source called it), not our vocabulary. Workbench-only kinds are dropped |
| `payload_version` | Schema version of `payload` for this kind |
| `payload` | jsonb, small. Large bodies (transcript ranges, patches, media) go to Storage and are referenced by `blob_key` + `blob_sha256` |
| `emitter_occurred_at` | Emitter clock, as sent. Kept for audit; projectors never read it |
| `sent_at` | Emitter clock when the batch left, as sent. Null for sources that don't batch (hooks) |
| `received_at` | Server clock |
| `occurred_at` | Server clock, corrected once at ingest and never changed (see [Clock](#clock)). The only time projectors read |

**What stays outside L0:** recording media (segments are already blobs with server-clock bounds; they become a stream whose events are segments), and GitHub data we pull rather than receive (commits, pull requests, check runs stay in their tables and are projected into L1 `commit`). These are L0-equivalent inputs: projectors read them like L0, and they keep their own retention (footage is deleted on its own schedule).

### Clock

Every source's times have to land on one clock, or agent activity can't be joined to video. The correction happens **once, at ingest**, and its result is stored:

- **Batched sources** (editor extension, recorder): the batch carries `sentAt`; the server notes `receivedAt`. Their difference is the emitter's skew. Each event's `occurred_at` is its emitter time shifted by that skew, clamped between the candidate's acceptance and `receivedAt`. This is today's `correctEventOccurredAt` rule, unchanged.
- **Hooks**: already stamped with the server's `receivedAt`, so `occurred_at = received_at`.

There's no stream-level offset that's refined over time. A mutable offset would make a replay next week produce different times from the original projection, and L1 would stop being a pure function of L0.

### Retention

L0 rows and blobs are deleted after a raw retention window. L1 and above survive. This mirrors recording footage today, where `assessment_recording_coverage` outlives the deleted segments. **Decided 2026-10-02.**

Because L0 expires, **L1 copies in what it keeps**: prompt text, final assistant text, plan text, patches and verification output tails are stored on the L1 row (or in an L1-owned Storage prefix with L1's lifetime), never as a pointer into an L0 blob. Otherwise every quote, citation and annotation on those rows would dangle the day L0 is deleted.

## L1 — Canonical model

The vocabulary, defined once, as typed rows. Projector functions read L0 and write L1. Every timestamp here is on the **server clock**: L0's corrected `occurred_at`, copied as-is.

The vocabulary borrows the OpenTelemetry GenAI semantic conventions (session, operation, tool call, token usage) for naming. We don't adopt OTel infrastructure.

| Table | One row per | Key fields | Evidence key |
|---|---|---|---|
| `agent_session` | Agent session or sub-agent | provider, model, effort, permission mode, `parent_session_id`, `parent_span_id`, token and cost totals | `S:<id>` |
| `agent_turn` | User prompt to next prompt or turn end | prompt text (copied in, never an L0 blob ref), permission mode at the time, outcome (`completed`, `interrupted`, `failed`), start, end, final assistant text, plan text if it exited plan mode | `E:` for the prompt event |
| `agent_span` | Tool call, permission decision, compaction, task, sub-agent launch inside a turn | `turn_id`, `parent_span_id`, kind, tool name, target paths, outcome, start, end | `M:<sessionId>#<ordinal>` or `E:` |
| `code_change` | File touched by one edit (today's ledger) | origin (`agent_tool`, `agent_shell`, `human`), status, path, patch, proposed patch, lines, `turn_id`, `span_id` | `D:<id>` |
| `verification_run` | Test, build, lint or typecheck run | who ran it (agent or candidate), command, pass/fail, output tail, `turn_id` | `V:<id>` |
| `human_action` | Candidate-side action | kind (file opened, saved, diff viewed, terminal command, idle span), path, duration | `E:` |
| `commit` | Counted candidate commit | sha, message, size, `after_deadline` | `C:<sha>` |
| `media_coverage` | Covered or gap span of a recording | kind, start, end, gap reason | `R:<id>` |

Normalisation done once, here, and nowhere else:

- **Turn boundaries.** Sub-agent work belongs to the turn that launched it.
- **Permission pairing.** Each permission request is paired with the edit or command it gated.
- **Verify commands.** Identified by one pattern constant and the tool result.
- **Edit outcome.** `proposed` → `applied` / `modified` / `rejected` / `failed`, with retention (kept, rewritten, reverted lines) computed per change.
- **Clock.** Server clock everywhere, already corrected in L0.

L1 columns that analytics filters on are **typed columns, never inside jsonb**, so the tables can be exported to a columnar store unchanged (see [Analytics](#analytics)).

### Projection

A projector is ordinary deterministic code, no model: sort the scope's events by `(occurred_at, stream, seq)`, walk them, and emit rows. Same events in, same rows out.

- **Full recompute per scope, not incremental.** A turn's end, a permission's pairing and an edit's outcome depend on events that arrive later and on other streams (hooks live, editor batches late, snapshots on their own schedule). Recomputing the whole scope from L0 every run makes arrival order irrelevant. A scope is a few thousand events, so this is cheap. Today's metrics rollup already works this way.
- **Triggering.** Ingest sends `capture/scope.appended` after commit. The projector is debounced on it, keyed by `scope_id`, concurrency limit 1. During a live session L1 trails L0 by about the debounce period.
- **Writing.** One transaction per run: upsert every row the run produced (by deterministic id), delete the scope's rows the run didn't produce, then set the [watermark](#projection-watermark).

### Evidence keys

Keys name **L1 rows, never L0 rows**, because L0 expires. An L1 row's id is derived from the L0 identity of the event that opens it, so a replay recreates the same id:

- `agent_turn` and `human_action` take the id of their opening event, which keeps today's `E:<eventId>` keys valid. The resolver looks `E:` up in L1, not in L0.
- `agent_span` takes `M:<sessionId>#<ordinal>` or the opening event's id.
- `code_change` takes the edit's client key (session + tool use, as `client_edit_id` is today).
- `agent_session` takes its stream plus the provider's session or sub-agent id.
- `commit` is its sha; `verification_run` and `media_coverage` take their opening event or segment.

No L1 id is ever a fresh random UUID. Otherwise a replay would orphan every citation stored in evals and incidents.

### Projection watermark

A projector runs a little after ingest, so L1 can trail L0. The watermark says whether it's caught up, exactly:

- `capture_stream.event_count` is bumped in the **same transaction** that inserts the events.
- The projector reads a stream's events and its `event_count` in **one snapshot**, so it sees both or neither of any in-flight insert. It stores what it read as `projected_event_count`, with `projected_version`.
- A stream is **caught up** when `projected_event_count = event_count` and `projected_version` is the current projector version. A scope is caught up when every stream is.

Counts, not timestamps. An ingest can stamp `received_at = 10:04:30` but commit at `10:04:33`. A projector reading at `10:04:32` misses it, yet a "projected through 10:04:32" mark would claim it's covered.

**Projector versioning.** Each L1 table carries `projector_version`. A projector change ships with a version bump and a replay job that rebuilds L1 for scopes whose L0 is still retained. Because ids are deterministic, the replay updates rows in place and citations keep resolving. Scopes past retention keep their old L1 rows, marked with the version that built them, so cross-candidate analytics either filters on `projector_version` or accepts the mix.

## L2 — Snapshots

The session record from [eval-chain 10](../eval-chain/10-session-record.md), unchanged in purpose: one frozen, LLM-free timeline per `(scope, head_sha, version)`, built once after telemetry settles, read by every eval so a re-run reproduces.

What changes: **it's built from L1, not from the raw tables.** The builder becomes a selection and freeze over L1 rows, not a second normaliser. Its types (`SessionRecord`) are the L1 row types, so there's one vocabulary.

**The cutoff is a watermark, not a time.** After the late-telemetry grace, the builder `step.invoke`s the scope's projector, which queues behind any running projection and then projects everything committed so far. The builder freezes the resulting L1 and stores the per-stream `projected_event_count` it froze at. A record is then exact about what it covers ("812 of the 815 events on this stream; 3 arrived later"). It never silently misses events still waiting for projection.

## L3 — Annotations

One table for everything derived about the facts, whether by rule or by model. It generalises eval-chain 10's `assessment_session_annotation`.

**`capture_annotation`**

| Column | Notes |
|---|---|
| `scope_id` | fk → `capture_scope`, cascade |
| `subject_key` | An evidence key (`E:…`, `D:…`, `S:…`), or null for a scope-level value |
| `range_start`, `range_end` | Server-clock range, for annotations on a stretch of time. Null when the subject is a key |
| `kind` | pgEnum: e.g. `prompt_intent`, `metric`, `recording_observation`, `incident_tag` |
| `producer` | pgEnum: `rule`, `model`, `human` |
| `version` | The kind's rule or prompt version; a new version writes new rows |
| `name` | For `metric`: the metric name. Otherwise null |
| `value_numeric` | For numeric features, so they're filterable and aggregatable |
| `value` | jsonb, typed per kind, for categorical labels |
| `quote`, `confidence`, `model_id` | For model labels: the quoted span the verifier checked, and what served it |

What moves here:

- **`assessment_activity_metrics` becomes `metric` rows** (`producer = rule`). Long format, one row per metric per scope per version, so adding a metric is a constant and a function, not a migration.
- **Recording analysis becomes `recording_observation` rows on a time range.**
- **`prompt_intent`** from eval-chain 10, unchanged in its rules (narrow, unprimed, quote-checked, versioned, not graded until validated).

**This is how video mixes with agent data.** A video label is an annotation on `[t0, t1]`, and an agent turn is an L1 row on the same clock. Joining them is a range overlap: "turns where the agent changed auth code and the recording shows the candidate never opened the diff".

## L4 — Insights

Evals, incidents, Approach and copilot answers. They read L2 and L3, cite L1 keys, and store their inputs:

- `session_record_id` (the frozen L2 row);
- the annotation rows read (ids, or the labelling run that wrote them). Kind and version alone don't pin them: a model labeller re-run at the same version writes different rows;
- prompt version and model.

`assessment_eval_run` gains the input columns. The incident record from [eval-chain 05](../eval-chain/05-incidents.md) is L4. `assessment_ai_collaboration_digest` is deleted, as eval-chain 07 already plans.

## Query API

LLM consumers (incident finders, the recording check, Approach's writer, the copilot) never get a whole session in context. They get a small read API over L1 and L3, as service functions and as copilot tools:

- `listTurns({ scopeId, filter })`: by intent, outcome, time range, path touched, plan mode, failed verification after;
- `getWindow({ scopeId, from, to })`: every L1 row and L3 annotation in a range, including recording observations;
- `listChanges({ scopeId, path })`: the edit history of a file with who wrote each line and the prompt before;
- `resolveEvidence({ keys })`: the existing resolver, extended with the new key kinds.

The pattern: query the annotations to find what matters, then fetch only that evidence.

## Analytics

Cross-candidate analytics (percentiles per brief or role, cohort comparisons) stay in **Postgres for now**. The layer is shaped so moving them out later is mechanical:

- L1 and `metric` annotations are flat, typed and append-mostly;
- every row carries `scope_id`, and scope carries organisation, candidate and brief ids;
- an export (DuckDB over Parquet in Storage, or ClickHouse) is a nightly copy of L1 + L3, not a redesign.

We add no analytics infrastructure until a concrete query is too slow in Postgres.

## Where today's tables go

| Today | Becomes |
|---|---|
| `assessment_session_event` | L0 `capture_event` (workbench-only kinds dropped); projected into L1 `agent_turn`, `agent_span`, `human_action` |
| `assessment_agent_session` | L0 `capture_stream` + L1 `agent_session` (no `worktree_id`) |
| `assessment_agent_message` | L0 `capture_event` (transcript entries; bodies in Storage); projected into `agent_turn` and `agent_span` |
| `assessment_code_edit` | L1 `code_change` (no `worktree_id`); its ingest becomes L0 events |
| `assessment_commit`, `assessment_pull_request`, `assessment_check_run` | Stay as GitHub mirrors; projected into L1 `commit` and `verification_run` (CI) |
| `assessment_activity_metrics` | L3 `metric` annotations |
| `assessment_recording`, `assessment_recording_segment` | L0 recorder stream (segments are its events) |
| `assessment_recording_coverage` | L1 `media_coverage` |
| `assessment_ai_collaboration_digest` | Deleted (eval-chain 07) |
| `assessment_eval_run`, `assessment_eval_run_event` | L4, gaining input-lineage columns |
| `simulation_conversation_turn`, `simulation_conversation_event` | L0 voice-call stream, if `simulation` becomes a scope |
| `assessment_sandbox`, `assessment_worktree` | Untouched: workbench infrastructure, not capture data |
| `agentic_capture_*` | **Deleted 2026-10-02** with the agentic profile |

## Docs

To be written, organised by area, not by PR. The PR split comes after.

| Doc | Area |
|---|---|
| 01 — Scope and streams | `capture_scope` (typed subject FKs), `capture_stream`, capabilities, consent and disclosure on the scope |
| 02 — Raw capture (L0) | The envelope, source-faithful kinds, consent gate, clock correction at ingest, blob storage, idempotency, ingest route changes, raw retention |
| 03 — Canonical model (L1) | Every L1 table, the normalisation rules, deterministic ids and evidence keys, projectors, the watermark, versioning and replay |
| 04 — Session record on L1 (L2) | How eval-chain 10's builder changes to read L1; what the eval-chain docs need updating |
| 05 — Annotations (L3) | `capture_annotation`, metrics in long format, `prompt_intent`, recording observations on time ranges |
| 06 — Insight lineage (L4) | Input columns on eval runs and incidents |
| 07 — Query API | The read functions, the copilot tools, context budgets |
| 08 — Migration from today's tables | Backfill or cut over, dual-write window, what's dropped, the hand-fixed migrations |
| 09 — Analytics export | Shape constraints now; the export when it's needed |

## Sequencing

1. **This series is planned and its foundation ships first:** scope, streams, L0, L1, projectors (docs 01–03, 08).
2. **Eval-chain docs are updated to build on it.** PR 3a (session record) becomes doc 04 here: a builder over L1. PRs 3–7 read L1, L2 and L3 instead of the raw tables.
3. **Annotations (05) ship before the eval-chain annotation work** (`prompt_intent`, Approach).
4. **Lineage (06) and the query API (07) ship with the first eval-chain consumer that needs them.**
5. **The analytics export (09) waits for a real need.**

Eval-chain PRs 1 and 2 are already merged and unaffected.

## Decisions

| Decision | Status |
|---|---|
| Agentic-profile capture is removed entirely (tables, routes, CLI commands, UI, docs) | Decided 2026-10-02 |
| Raw capture (L0) expires on a retention window; L1 and above survive | Decided 2026-10-02 |
| This layer ships before eval-chain PR 3a onward; eval-chain docs are updated to build on it | Decided 2026-10-02 |
| Five layers, each built only from the one below; only L0 is written by ingest | Proposed |
| No model writes L1 or L2; model output is L3 or L4 | Proposed |
| `capture_scope` replaces `assessment_id` as the parent of capture data | Proposed |
| All times are corrected to the server clock once at ingest and stored on L0; projectors never re-derive them | Proposed |
| L1 ids are deterministic (derived from L0 identity) and are the evidence keys; keys never name L0 rows | Proposed |
| L1 copies in any body it keeps; nothing above L0 points into an L0 blob | Proposed |
| Projectors do a full recompute per scope, debounced; caught-up is a count watermark per stream | Proposed |
| L2's cutoff is the projection watermark, reached by invoking the projector before freezing | Proposed |
| `capture_scope` uses typed nullable FKs per subject, not a polymorphic id | Proposed |
| One annotation table for rule features, model labels and video observations, keyed by evidence key or time range | Proposed |
| Metrics move to long-format annotations; `assessment_activity_metrics` is dropped | Proposed |
| Stay on Postgres for analytics until a concrete query needs more | Proposed |

## Open questions

1. **Raw retention window.** How long L0 lives. Tie it to recording footage retention, or longer so projector bugs can be fixed by replay?
2. **Follow-up and simulation as scopes.** Move them in the first cut, or ship with `assessment` only and add them later?
3. **Cut over or backfill.** Backfill L0/L1 from today's tables for existing assessments, or cut over at a date and leave older assessments on the old tables until they age out? Dev data was wiped for the brief consolidation; is that acceptable again?
4. **Transcript capture.** Hooks carry no assistant text or token usage. Whether own-harness 08e (transcript sync) is required for L1 `agent_turn` to be complete, or an enrichment that fills fields when present.
5. **L1 storage shape for spans.** One `agent_span` table with a kind column, or a table per kind (tool call, permission, task). One table is simpler to query as a timeline; per-kind tables get typed columns.
