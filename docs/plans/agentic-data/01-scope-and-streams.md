# 01 — Scope and streams

Part of [README](README.md). Read by everything above: L0 ingest ([02](02-raw-capture.md)) writes into a stream, projectors ([03](03-canonical-model.md)) read a scope, and every L1–L4 row carries `scope_id`.

A **scope** is the unit of work that capture data belongs to: one candidate's attempt, or their follow-up session. A **stream** is one source of capture inside a scope: the Claude Code hooks of one session, the editor extension, the working-tree snapshots. Together they replace the `assessment_id` foreign key on every capture table today, and the per-disclosure-version null columns that `assessment_activity_metrics` uses to say "couldn't see".

## Scope kinds

| Kind | Subject | Starts | Ends |
|---|---|---|---|
| `assessment` | `assessment` | `assessment.accepted_at` | The later of `submitted_at` and `closed_at`, as `isTelemetryIngestOpen` reads it today |
| `follow_up` | `assessment_follow_up` | `assessment_follow_up.started_at` | `completed_at` |

**Simulations are not a scope kind.** The README listed `simulation` as a third kind. But every captured `simulation_conversation` already belongs to an assessment (`assessment_id` is null only for a recruiter's Test call, which is never captured). A job simulation is an assessment whose `kind` is `simulation`, so its scope is an ordinary `assessment` scope. The call's turns and events (`simulation_conversation_turn`, `simulation_conversation_event`) are an [external input](02-raw-capture.md#external-inputs) that the projector reads beside the scope's L0 streams. A third kind would add a second parent for the same attempt and nothing it could hold that the assessment scope can't.

**A follow-up is its own scope** because it is a separate session with its own disclosure (`follow_up_disclosure_version`), its own consent (`assessment_follow_up.consented_at`), its own recording, and it happens after the attempt's session record is frozen. Its L1 and L3 rows must not change the attempt's.

## `capture_scope`

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | Random. Scopes are created once, never replayed |
| `kind` | `capture_scope_kind` pgEnum + TS enum `CaptureScopeKind` | `assessment`, `follow_up` |
| `assessment_id` | fk → `assessment`, cascade, nullable, unique | Set iff `kind = assessment` |
| `follow_up_id` | fk → `assessment_follow_up`, cascade, nullable, unique | Set iff `kind = follow_up` |
| `organization_id` | fk → `organization`, cascade | Copied at creation |
| `candidate_profile_id` | fk → `candidate_profile`, cascade | Copied at creation |
| `role_assessment_id` | fk → `role_assessment`, cascade | Copied at creation. What "compare with everyone on this brief" filters on |
| `disclosure_version` | integer | The disclosure the candidate accepted for this scope: `assessment.disclosure_version`, or `follow_up_disclosure_version` for a follow-up. The [consent gate](02-raw-capture.md#consent-gate) reads it |
| `recording_consent_version` | integer, nullable | Null when the scope doesn't record |
| `started_at` | timestamp | The clock clamp's lower bound ([README](README.md#clock)). Nothing in the scope is earlier |
| `ended_at` | timestamp, nullable | Set when the subject ends. Ingest keeps accepting until the late-telemetry grace ([02](02-raw-capture.md#after-the-scope-ends)) |
| `created_at` | timestamp | |

Checks:

- exactly one of `assessment_id`, `follow_up_id` is set, and it matches `kind`;
- `ended_at` is null or not before `started_at`.

The subject is typed nullable foreign keys, not a polymorphic id, so deleting an assessment deletes its scopes and everything under them by cascade ([README](README.md#scope)).

**Why copy the subject's fields.** Disclosure, consent, candidate, organisation and brief are pinned when the scope starts and never change for the life of the attempt. Copying them once means:

- the ingest gate reads one row, not a join across `assessment`, `role_assessment` and the follow-up;
- analytics filters on `scope` columns directly ([README](README.md#analytics));
- nothing above L0 has to know which subject table a scope came from.

If a subject column were ever corrected after the fact (a support fix to `disclosure_version`, say), the scope must be corrected in the same transaction. No such path exists today.

### When a scope is created

In the same transaction that pins its disclosure:

- **`assessment`:** the accept service, where `accepted_at` and `disclosure_version` are stamped today. A timed assessment's Start doesn't create a second scope: acceptance is already the earliest moment capture can be legitimate, which is today's clamp too.
- **`follow_up`:** the follow-up start, where `started_at` is stamped (consent is stamped before it by the existing check).

An ingest request for a subject with no scope is rejected as unauthorised. It can only come from a client holding a push token for an assessment that was never accepted, which today's token minting already prevents.

`ended_at` is stamped by the same services that stamp `submitted_at`, `closed_at` and the follow-up's `completed_at`.

### Resolving the scope at ingest

The harness auth middleware already resolves the push token to an `assessmentId` and `acceptedAt`. It resolves the scope instead: `HarnessAuthEnv` gains `scopeId` and `disclosureVersion`, read from `capture_scope` by `assessment_id`. Every capture route uses those two and stops reading `assessment` for ingest.

Follow-up capture in the first cut is its recording, which already resolves the follow-up by id. No harness token is ever scoped to a follow-up.

## `capture_stream`

One source within one scope.

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | Random. Created on the stream's first event |
| `scope_id` | fk → `capture_scope`, cascade | |
| `source` | `capture_source` pgEnum + TS enum `CaptureSource` | See [Sources](#sources) |
| `provider` | `agent_provider` pgEnum (existing), nullable | Which agent emitted it: `claude_code` or `copilot`. Null for sources that aren't one agent's |
| `source_key` | text, nullable | What splits one source into streams. See [Sources](#sources) |
| `capabilities` | `capture_capability` pgEnum array + TS enum `CaptureCapability` | Fixed at creation. See [Capabilities](#capabilities) |
| `first_event_at`, `last_event_at` | timestamp | Server clock, corrected ([README](README.md#clock)) |
| `event_count` | integer | Ingest side of the [watermark](README.md#projection-watermark) |
| `projected_event_count` | integer | Projection side of the watermark |
| `projected_version` | integer, nullable | Projector version that last read this stream |
| `projected_at` | timestamp, nullable | |
| `projected_unmatched_count` | integer | Events the last projection couldn't place in L1. Only the transcript has any ([10](10-claude-code-transcript.md#projection)) |
| `created_at` | timestamp | |

Unique on `(scope_id, source, source_key)` with `NULLS NOT DISTINCT`. Index on `scope_id`.

**Created on first event.** Ingest upserts the stream inside the transaction that inserts the events (`ON CONFLICT DO NOTHING`, then select), so two concurrent first events find one row. Nothing creates streams ahead of time: a stream exists if and only if the source sent something.

### Sources

| `source` | Emitted by | `provider` | `source_key` | Events |
|---|---|---|---|---|
| `agent_hooks` | Claude Code's http hooks from the committed settings (own-harness 08a/08b/08c). Copilot and Cursor replaying the same settings land here too | `claude_code` or `copilot`, from `detect-hook-provider.ts` | The hook's `session_id` | One per hook delivery |
| `agent_transcript` | The committed script's `transcript` mode ([10](10-claude-code-transcript.md)) | `claude_code` | The top-level `session_id`. A sub-agent's transcript lines carry `agentId` and land on the parent's stream | One per kept transcript line |
| `editor_extension` | The VS Code / Cursor / Windsurf extension (own-harness 04) | null | null: one per scope | One per extension event |
| `working_tree_snapshot` | The committed script's snapshot mode (own-harness 08d) | null: any session's hook can fire it. The firing provider and session are in each event's payload | The upload's `worktreeKey`: one stream per checkout | One per snapshot window |

The hook stream and the transcript stream of one Claude session share a `source_key`, which is how the projector joins them ([10](10-claude-code-transcript.md#projection)).

**Snapshots are keyed by checkout, not session.** The snapshot chain (`prevTree` → `tree`) belongs to the folder on disk, and every session working in that folder extends the same chain. Keyed by session, one chain would be split across streams, and a lost upload would look the same as a link that lives in another stream. Keyed by checkout, each stream is one complete chain, and a missing link is a gap ([03](03-canonical-model.md#snapshot-attribution)).

**Changed from the README's list:**

- **`claude_code_hooks` → `agent_hooks` with a `provider` column.** Copilot's provenance hooks (own-harness 05a) share Claude Code's route and payload shape, so they are the same source from a different agent.
- **`copilot` is not a source.** It is a `provider`.
- **`claude_code_otel` is not added yet.** Own-harness 08f isn't built. It is added with 08f, as a value appended to `capture_source`.
- **`server` is dropped.** The only server-emitted events today are workbench sandbox lifecycle.
- **`screen_recorder`, `camera_recorder`, `github`, `voice_call` are not sources.** They are [external inputs](02-raw-capture.md#external-inputs): their data already lives in its own tables, with server-clock bounds and its own retention, so copying it into L0 would only duplicate it. The README's "they become a stream whose events are segments" is replaced by this.

**The capture CLI** (`harness-cli`, own-harness 03) posts transcript entries and sessions to `/api/harness/telemetry` from an on-device mapping. Whether it survives the cut over is an [open question](#open-questions). Until it is decided, it has no source.

### Capabilities

What a stream **could** observe, so every consumer can tell "it didn't happen" from "we couldn't see it". A missing metric row ([05](05-annotations.md#seen-nothing-vs-couldnt-see)) is decided by these, not by disclosure version.

| `capture_capability` | Meaning | Granted by |
|---|---|---|
| `prompts` | Every prompt, with text | `agent_hooks` |
| `final_reply` | The agent's last message of each turn | `agent_hooks` (`Stop.last_assistant_message`) |
| `tool_calls` | Every tool call, its input and outcome | `agent_hooks` |
| `permissions` | Permission prompts and decisions | `agent_hooks` |
| `subagents` | Sub-agent sessions and their tool calls | `agent_hooks`, from the V5 disclosure |
| `edits` | Proposed edits and their accept/change/reject | `agent_hooks`, from the V6 disclosure |
| `working_tree` | Every change to the checkout between two observations, including hand edits and the agent's shell commands. Observed at each prompt and turn end | `working_tree_snapshot` |
| `shell_diffs` | The working tree is also observed before and after each agent Bash call, so shell changes are attributed per command | `working_tree_snapshot`, at V9/V10 ([pr-plan, PR 3](pr-plan.md#pr-3--transcript--editor-extension)) |
| `token_usage` | Per-turn and per-message tokens, model per message | `agent_transcript`, at V9/V10 ([10](10-claude-code-transcript.md#disclosure)) |
| `intermediate_text` | The agent's replies between tool calls | `agent_transcript`, at V9/V10 |
| `saves` | The candidate's own saves | `editor_extension` |
| `terminal` | The candidate's terminal commands | `editor_extension` |
| `idle` | Idle and active spans | `editor_extension` |
| `diff_review` | Diff views and dwell | `editor_extension` |

One pure function, `resolveStreamCapabilities({ source, provider, disclosureVersion })` in `src/lib/helpers/capture/resolve-stream-capabilities.ts`, decides them when the stream is created. It is the one place that knows which disclosure version unlocked what (today that knowledge is spread across the null-by-version metric columns). It reads an explicit per-version table, not a `>=` comparison: versions stopped being a straight line when V8 became V7 plus screen recording, and the transcript adds a variant of each. A provider that doesn't emit an event Claude Code emits (Copilot has no sub-agent hooks, for example) loses that capability here; the table is filled from the own-harness 05a and 09 fixtures.

Capabilities are fixed for the stream's life. The disclosure they derive from is pinned on the scope, so they can't change.

A **scope's capabilities** are the union over its streams. That union, not any single stream, is what a consumer checks: a scope with hooks but no transcript has `prompts` and not `token_usage`.

### After the scope ends

Telemetry arrives late: the extension flushes on its own timer, the transcript lags the hook that triggers its upload, a candidate's machine reconnects. Ingest keeps accepting events for a scope after `ended_at` until `WORKBENCH_TELEMETRY_LATE_GRACE_MS` (15 minutes) has passed, the rule `isTelemetryIngestOpen` applies today. Both move to `src/lib/constants/capture.ts` and `src/lib/helpers/capture/` as `CAPTURE_LATE_GRACE_MS` and `isCaptureIngestOpen`, reading `scope.ended_at`. Events are still clamped to the scope's clock bounds ([02](02-raw-capture.md#clock-correction)), so a late event lands at or before the time it was received, never later.

## Where today's tables go

| Today | Becomes |
|---|---|
| `assessment_id` on every capture table | `scope_id` |
| `assessment_agent_session` (identity part) | A `capture_stream` per source per Claude session. The session's own facts (model, tokens, parent) are L1 `agent_session` ([03](03-canonical-model.md#agent_session)) |
| `session_event_source` pgEnum (`browser`, `daemon`, `server`, `harness`) | Dropped. `capture_source` replaces it |
| Null-by-disclosure-version columns on `assessment_activity_metrics` | `capture_stream.capabilities` |

## Files

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `capture_scope`, `capture_stream`; `capture_scope_kind`, `capture_source`, `capture_capability` pgEnums |
| `src/lib/enums/capture.ts` | **new**: `CaptureScopeKind`, `CaptureSource`, `CaptureCapability` |
| `src/lib/types/capture.ts` | **new**: scope and stream row types |
| `src/lib/helpers/capture/resolve-stream-capabilities.ts` | **new** |
| `src/server/services/capture/create-capture-scope.ts` | **new**: called by the accept and follow-up start services, inside their transactions |
| `src/server/services/capture/ensure-capture-stream.ts` | **new**: the upsert ingest calls ([02](02-raw-capture.md)) |
| `server/middleware/harness-auth.ts` | Resolve `scopeId` and `disclosureVersion` |
| Accept, submit, close and follow-up services | Create the scope; stamp `ended_at` |

## Done when

- Accepting an assessment creates exactly one `assessment` scope with its disclosure and consent copied; starting a follow-up creates one `follow_up` scope.
- Deleting an assessment deletes its scopes, streams and everything under them.
- Two concurrent first events for one source create one stream.
- Capabilities for each `(source, provider, disclosureVersion)` match a fixture table in `tests/unit/capture/resolve-stream-capabilities.test.ts`.
- No capture route reads `assessment` for its disclosure or acceptance time.

## Open questions

1. ~~**The capture CLI.**~~ Resolved 2026-10-02: `harness-cli/` (`@telos/cli`) is deleted in [PR 1](pr1-scope-and-raw-capture.md#10-delete-the-capture-cli). `@recruit-me/harness` maps hooks to events on the device and posts them, with transcript entries, to `/telemetry`. The committed settings (08a–08d) and transcript sync ([10](10-claude-code-transcript.md)) now capture everything it does, with nothing installed. Recommendation: **retire it with the cut over**. Keeping it means a fifth source whose events are already mapped into our vocabulary, the opposite of source-faithful L0, and a second mapping to keep in step with the projector.
2. **Simulation as a scope kind.** This doc folds simulations into the `assessment` scope, against the README's list. If a simulation ever runs outside an assessment (a standalone practice call that is still captured), it would need its own kind. Nothing planned does.
