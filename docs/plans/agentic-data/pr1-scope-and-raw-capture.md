# PR 1 — Scope + raw capture (L0)

`feat(capture): capture scopes and raw L0 event store`

Part of [pr-plan](pr-plan.md). Builds [01](01-scope-and-streams.md) and the hook and snapshot half of [02](02-raw-capture.md). Deletes the capture CLI and gates off the editor extension. Checked against `main` @ `d90f6bf`. Line numbers refer to that commit.

After this PR every own-harness hook and snapshot is stored twice:
- once in L0, source-faithful;
- once by today's mapping, unchanged.

Nothing reads L0 yet except the org events page. Today's metrics, evals and pages are untouched ([dual-write](pr-plan.md#before-you-start)).

## Corrections to 01 and 02

Where the code or the [PR split](pr-plan.md) differs from what 01 and 02 say.

- **`isOwnHarnessDisclosureVersion` doesn't exist.** 02's consent gate calls it. The environment check already lives in `authenticateHarness` (`src/server/services/harness/authenticate-harness.ts:57-75`), which rejects every attempt that isn't own-harness. The source gate becomes "`resolveStreamCapabilities` returns a non-empty set for this `(source, provider, disclosureVersion)`". That puts the version knowledge in one table, not two.
- **The editor extension is not disclosed.** No disclosure from V3 to V8 (`src/lib/constants/assessments.ts`) mentions saves, terminal commands, idle time or diff views. The V7/V8 not-seen lists include "keystrokes". So PR 1 creates no `editor_extension` source, capabilities or kinds, and `/telemetry` stores nothing ([9](#9-gate-apiharnesstelemetry)). PR 3 appends them alongside V9/V10.
- **The snapshot route stores no blob today.** `record-snapshot-window.ts` splits the patch and writes hunks inline into `assessment_code_edit`. The `capture/` Storage prefix and the redacted whole-patch blob are new in this PR.
- **The late grace is a 401, not a 200.** `authenticateHarness:78` throws `HarnessNotAuthenticatedError` once `isTelemetryIngestOpen` is false, and the route answers 401. 02 says "answers 200 and stores nothing". PR 1 keeps the 401 so nothing changes for clients, and only switches what it reads to `scope.ended_at`.
- **Stream ids are deterministic, not random.** The id is UUIDv5 of `scope_id|source|provider_session_id`. 02 uploads blobs (step 5) before the transaction that creates the stream (step 6), yet the blob key `capture/<scope_id>/<stream_id>/<event_id>` names the stream. With a derived stream id, the key is known before the upload, and two concurrent first events still converge on one row. Event ids stay UUIDv5 of `stream_id|seq`.
- **No separate `ensure-capture-stream.ts`.** 01's Files table lists one. The upsert is one statement inside `appendCaptureEvents`'s transaction, and it has no other caller.
- **The correct-clock helper doesn't move yet.** Hooks and snapshots use `received_at` as `occurred_at` (02's Clock table), so nothing in PR 1 calls `correct-event-occurred-at.ts`. It moves in PR 3 together with the extension and the transcript, its first capture callers. The workbench keeps calling it at `record-session-events.ts:255`.
- **`isTelemetryIngestOpen` stays.** `record-session-events.ts:117` (the workbench) still calls it. `isCaptureIngestOpen` is new and doesn't replace it.
- **Data scripts live in `scripts/ops/`.** `scripts/db/` holds only the drizzle wrappers. The backfill follows `scripts/ops/backfill-role-categories.ts`. The same applies to 08's purge script in PR 6.
- **The CLI is `@telos/cli`** (`harness-cli/`, v0.3.0), not `@recruit-me/harness`.
- **Expired follow-ups stamp no end time.** `transition-follow-up.ts:31-37` stamps nothing for `Expired`, and `closeOpenFollowUp` (`close-open-follow-up.ts:23`) writes the status directly. The follow-up scope's `ended_at` is stamped at expiry anyway, so ingest closes.
- **Moved to later PRs:**
  - `capture/scope.appended` (02's step 7) has no consumer until the projector, so it ships in PR 2.
  - The same goes for `projected_event_count`, `projected_version` and `projected_at`.
  - `projected_unmatched_count` ships with the transcript in PR 3.
  - 02's "What's deleted" happens in PR 6.

## Scope

### 1. Schema

`src/server/db/schema.ts`:

**pgEnums**, each mirrored in `src/lib/enums/capture.ts` with identical values:

| pgEnum | TS enum | Values |
|---|---|---|
| `capture_scope_kind` | `CaptureScopeKind` | `assessment`, `follow_up` |
| `capture_source` | `CaptureSource` | `agent_hooks`, `working_tree_snapshot` |
| `capture_capability` | `CaptureCapability` | `prompts`, `final_reply`, `tool_calls`, `permissions`, `subagents`, `edits`, `working_tree` |
| `capture_event_kind` | `CaptureEventKind` | The 23 `hook_*` kinds, one per `ClaudeHookEventName` (`src/lib/enums/harness.ts:13-37`) in [02's list](02-raw-capture.md#kinds), plus `snapshot_window` |

`provider` reuses `agent_provider` (`schema.ts:499`) and `AgentProviderKind` (`src/lib/enums/workbench.ts:331`).

**`capture_scope`.** As specified in [01](01-scope-and-streams.md#capture_scope):
- `assessment_id` and `follow_up_id` are both unique and both cascade.
- Check: exactly one of them is set, and it matches `kind`.
- Check: `ended_at` is null or not before `started_at`.
- Indexes: one on `organization_id`, one on `role_assessment_id`.

**`capture_stream`.** 01's columns, **minus** the four `projected_*` columns:
- `id` is a deterministic text pk (see [Corrections](#corrections-to-01-and-02)).
- `capabilities` is `capture_capability[]`, not null.
- `event_count` is an integer, not null, default 0.
- Unique on `(scope_id, source, provider_session_id)` with `.nullsNotDistinct()`.

**`capture_event`.** As specified in [02](02-raw-capture.md#capture_event):
- Unique on `(stream_id, seq)`.
- Index on `(stream_id, occurred_at)`.
- Check: `blob_sha256` is null if and only if `blob_key` is null.

**Row types.** `CaptureScope`, `CaptureStream` and `CaptureEvent` (`$inferSelect`) go in `src/server/db/types.ts`, beside the existing ones.

### 2. Enums, types, constants, schemas

| File | Change |
|---|---|
| `src/lib/enums/capture.ts` | **new**: the four enums above |
| `src/lib/types/capture.ts` | **new**: the inputs and outputs of the helpers and services below (`CaptureEventInput`, `CaptureBlobInput`, `AppendCaptureEventsInput`, `ResolveStreamCapabilitiesInput`, and so on) |
| `src/lib/constants/capture.ts` | **new**: `CAPTURE_LATE_GRACE_MS` (15 min, the value `WORKBENCH_TELEMETRY_LATE_GRACE_MS` has at `constants/workbench.ts:380`); `CAPTURE_INLINE_PAYLOAD_MAX_BYTES`; `CAPTURE_PAYLOAD_STRING_MAX_CHARS`; `CAPTURE_STORAGE_PREFIX = "capture"`; the UUIDv5 namespaces for stream and event ids; `CAPTURE_BLOB_SWEEP_CRON`; the hook and snapshot `payload_version`s |
| `src/lib/schemas.ts` | One payload schema per kind: a `hook_*` payload schema, keyed by hook name off the existing `claudeHookEventSchema`, and `snapshotWindowPayloadSchema`. Zod strips unknown keys, so what is stored is exactly what the schema names |

### 3. Pure helpers

All new, in `src/lib/helpers/capture/`:

| File | Does |
|---|---|
| `resolve-stream-capabilities.ts` | `resolveStreamCapabilities({ source, provider, disclosureVersion })`, using an explicit table per `AssessmentDisclosureVersion`. For `agent_hooks` it follows `shouldIngestClaudeHookEvent`'s registrations: `prompts`, `final_reply` and `tool_calls` from V3; `permissions` and `subagents` from V5, the full hook set; `edits` from V6, which adds `PreToolUse`. `working_tree_snapshot` gets `working_tree` from V7 (`HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION`, `constants/harness.ts:324`). Copilot loses `subagents`, per the own-harness 05a fixtures. Every version before V3 returns an empty set |
| `is-capture-ingest-open.ts` | `isCaptureIngestOpen({ endedAt, receivedAt })`. Returns true while `endedAt` is null, or while `receivedAt` is within `CAPTURE_LATE_GRACE_MS` of it |
| `to-capture-ids.ts` | `toCaptureStreamId` and `toCaptureEventId` (UUIDv5, the same `toUuidV5` that `to-harness-client-event-id.ts` uses), plus `toCaptureBlobKey` |
| `to-hook-capture-event.ts` | Turns one validated hook into a `CaptureEventInput` plus an optional blob. Details below |
| `to-snapshot-capture-event.ts` | Turns one validated snapshot upload into a `CaptureEventInput` plus its patch blob. Details below |

**`toHookCaptureEvent`.**

- **Admission.** It returns null when `shouldIngestClaudeHookEvent` (`src/lib/helpers/harness/should-ingest-claude-hook-event.ts:23`) rejects the hook at this disclosure version. Per-kind admission is unchanged.
- **Payload.** The payload is the kind's schema parse of the hook body:
  - `transcript_path` and `agent_transcript_path` are dropped. They are paths on the candidate's machine and the projector never needs them.
  - The prompt goes through `toStoredPromptText`, which redacts it and caps its length.
  - Every other string in `tool_input` and `tool_response` goes through `redactSecrets` (`src/lib/helpers/workbench/redact-secrets.ts:11`) and is capped at `CAPTURE_PAYLOAD_STRING_MAX_CHARS`.
  - `tool_response` keeps only what `map-claude-hook-event.ts` and `map-claude-edit-hook.ts` read today. A full tool output is never stored.
- **Sensitive paths.** A tool call on a path `isSensitiveFilePath` flags keeps its tool name and path but drops its content (old string, new string, file content, patch), matching `map-claude-edit-hook.ts:301`.
- **Blob.** An edit tool (`Write`, `Edit`, `MultiEdit`, and any other the edit mapper handles) whose redacted `tool_input` exceeds `CAPTURE_INLINE_PAYLOAD_MAX_BYTES` gets a blob holding the full redacted `tool_input`. The inline copy is capped, and the payload sets `tool_input_in_blob: true`. No other tool gets a blob. Their capped strings are all that is kept ([02, open question 1](02-raw-capture.md#open-questions)).
- **`seq`.** `seq = toHarnessClientEventId(...)`, the same derivation the existing ingest uses. Keyless hooks get a random value, as today.
- **`blocked`.** A `blocked: boolean` flag is passed in by the route and written into the payload.
- **Times.** `occurred_at = received_at`; `emitter_occurred_at` and `sent_at` are null.

**`toSnapshotCaptureEvent`.**

- **`seq`.** `seq = ${prevTree ?? ""}..${tree}:${boundary}`.
- **Payload.** The git context fields, `boundary`, `prevBoundary`, `tree`, `prevTree`, `headMoved` and `patchTruncated`. From the hook that fired the snapshot, only `hook_event_name`, `session_id` and `prompt_id`.
- **Patch.** The patch is redacted before upload, exactly as `split-snapshot-patch.ts:45-56` does today: files on sensitive paths are dropped, and paths and lines go through `redactSecrets`. It is then re-serialised with `formatPatch` (as `to-stored-code-edit-patch.ts` does). An empty patch after redaction means no blob.
- **Times.** `occurred_at = received_at`.

### 4. Scope lifecycle

New files in `src/server/services/capture/`:

| File | Does |
|---|---|
| `create-capture-scope.ts` | `createCaptureScope({ kind, subjectId, assessment, startedAt, database })`. Inserts one scope with `onConflictDoNothing` on the subject FK, copying the assessment's fields. Takes the caller's transaction |
| `end-capture-scope.ts` | `endCaptureScope({ assessmentId \| followUpId, endedAt, database })`. Sets `ended_at = greatest(coalesce(ended_at, endedAt), endedAt)`, so a later end wins and an earlier one never reopens the window. Takes the caller's transaction |

**Created:**

- **Assessment.** In `acceptAssessment`'s transaction (`src/server/services/assessments/accept-assessment.ts:249`), after the `transitionAssessment` to Accepted. The scope is built from the returned row: `disclosure_version` and `recording_consent_version` as stamped, `started_at = accepted_at`. This covers both the code branch (`:179`) and the simulation branch (`:218`), in every environment. A workbench attempt gets a scope too, so every accepted assessment has exactly one. Nothing writes streams under it.
- **Follow-up.** In `startFollowUp`'s transaction (`src/server/services/assessment-follow-ups/start-follow-up.ts:49`), after the `transitionFollowUp` to InProgress.
  - `started_at` is the follow-up's `startedAt`.
  - The organisation, candidate and brief are copied from the locked assessment row, because `assessment_follow_up` (`schema.ts:2673`) holds none of them.
  - `disclosure_version` is `assessment.follow_up_disclosure_version`.
  - A follow-up always records (`startFollowUp` refuses without a live recording, `:78-83`) under that same disclosure, so `recording_consent_version` takes the same value.

**Ended:**

| Where | When |
|---|---|
| `transitionAssessment` (`src/server/services/assessments/transition-assessment.ts:74`) | `to` is Submitted, Declined, Expired or Cancelled. `endedAt` is the `stampedAt` it already computes. Every collect, cancel, decline and expire path goes through here, so one call site covers them all |
| `transitionFollowUp` (`src/server/services/assessment-follow-ups/transition-follow-up.ts:46`) | `to` is Completed or Expired |
| `closeOpenFollowUp` (`close-open-follow-up.ts:23`) | For each id it returns from its guarded update. It runs inside the callers' transactions (`cancel-assessment.ts:90`, `complete-assessment.ts:58`) |

### 5. Harness auth resolves the scope

`authenticateHarness` (`authenticate-harness.ts:37`):

- **Join.** It left-joins `capture_scope` on `assessment_id` in its existing single select (`:57-68`). Still one query.
- **No scope.** No scope means `HarnessNotAuthenticatedError`. That is the case for an attempt accepted before the deploy and not yet backfilled ([13](#13-backfill-script)).
- **Ingest window.** `isTelemetryIngestOpen` (`:78`) is replaced by `isCaptureIngestOpen({ endedAt: scope.endedAt, receivedAt })`. The 401 stays.
- **Return value.** `AuthenticatedHarness` (`src/lib/types/harness.ts:81-94`) gains `scopeId` and `scopeStartedAt`. `disclosureVersion` now comes from the scope. `acceptedAt` stays, because `ingestClaudeHookEvent` still reads it until PR 6.

`HarnessAuthEnv` (`server/middleware/harness-auth.ts:11-15`) carries the type through unchanged.

### 6. `appendCaptureEvents`

`src/server/services/capture/append-capture-events.ts`, **new**. Input: `scopeId`, `source`, `provider`, `providerSessionId`, `disclosureVersion`, `receivedAt`, and `events` (each a `CaptureEventInput` with an optional blob).

1. **Gate.** `resolveStreamCapabilities` empty → return 0 and write nothing.
2. **Derive ids.** Compute the stream id, the event ids and the blob keys.
3. **Upload blobs.** `uploadObject` (`src/server/storage.ts:49`, upsert). Each blob gets its SHA-256 computed. A failed upload throws before any row is written.
4. **One transaction:**
   - insert the stream with `onConflictDoNothing`;
   - insert the events with `onConflictDoNothing({ target: [streamId, seq] }).returning({ occurredAt })`;
   - if anything was inserted, update `event_count += inserted`, `first_event_at = least(...)`, `last_event_at = greatest(...)`.
5. **Return** the inserted count.

Three statements in one transaction, whatever the batch size. A redelivery inserts nothing and skips the update.

### 7. Hook route

`POST /hooks/claude-code` (`server/routes/harness.ts:150-225`):

- **Unchanged drops.** The Cursor drop (`:180-182`) and the committed-Push drop (`:186-188`) stay as they are and run first. A dropped hook is stored nowhere.
- **Prompt block** (`:192-208`). When it fires, the route first appends the prompt to L0 with `blocked: true`, then replies with the block. Today's mapping is still not called for a blocked prompt.
- **Otherwise.** The route appends to L0 (`blocked: false`), then calls `ingestClaudeHookEvent` (`:211`). Each call has its own swallowed try/catch, so a fault in one never skips the other or delays the reply.
- **Stream.** The source is `agent_hooks`. `provider` is the `detectHookProvider` result already computed at `:176`. `providerSessionId` is `event.session_id`.

### 8. Snapshot route

`POST /hooks/claude-code/snapshot` (`server/routes/harness.ts:226-266`):

- Same drops as today (`:245-251`).
- The route then appends the `snapshot_window` event on the `working_tree_snapshot` stream for `event.session_id`, beside `recordSnapshotWindow` (`:254`).
- Each call has its own swallowed try/catch.

### 9. Gate `/api/harness/telemetry`

`server/routes/harness.ts:98-129`:

- **Gate.** The route calls `resolveStreamCapabilities` for the extension. With no `editor_extension` source yet, that is a fixed empty set, so the route answers 200 with every event counted as rejected and stops calling `ingestTelemetryBatch` (`:114`). The answer keeps the shape the extension already reads, so the extension just drains its queue.
- **Schema.** `harnessTelemetryBatchSchema` (`src/lib/schemas.ts:4303`) loses `transcript` and `sessions`, and the `HarnessTelemetryBatch` type (`:4315`) goes.
- **Session input.** `harnessSessionInputSchema` (`:4282`) loses `redactedOnDevice`. The schema itself stays, because `ensure-harness-agent-session.ts:9` still reads its `gitContext`.
- **`ingestTelemetryBatch`.** `src/server/services/workbench/ingest-telemetry-batch.ts` loses its Harness branches: `prepareHarnessEvent` (`:77`), `prepareHarnessTranscriptEntry` (`:96`), the `sessions` loop and the `recordRedactedOnDeviceNotes` call (`:179`). `record-redacted-on-device-notes.ts` is deleted. The workbench daemon path is unchanged.
- **Unchanged.** `/me` (`:130-149`) stays: the extension still reads it.

PR 3 replaces the fixed empty set with the V9/V10 rows and maps the batch into L0.

### 10. Delete the capture CLI

| Path | Change |
|---|---|
| `harness-cli/` | Deleted |
| `.github/workflows/publish-cli.yml` | Deleted |
| `package.json:24` | Drop `harness:check` |
| `scripts/check.sh:31,37,73` | Drop the `harness` check from `PHASE1_CHECKS`, its command, and `CHECKS` |
| `tsconfig.json:31` | Drop `"harness-cli"` from `exclude` |
| `.gitignore:9-11` | Drop the CLI lines |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-tool-card.tsx` | Drop `toCliCommand` (`:106-110`) and its `CopyableCommand` (`:154-157`). The setup one-liner and the manual origin and push-token fallback stay; the extension uses the push token |
| `src/lib/helpers/harness/read-claude-transcript-lines.ts` and its test | **Kept**: PR 3's transcript ingest uses them. Their comments that name the CLI are reworded |

Leftover references: after the deletion, `rg -i "harness-cli|@telos/cli|telos\.js"` outside `docs/` returns nothing.

npm: the published `@telos/cli` versions stay on the registry. You decide whether to `npm deprecate` them. That is outward-facing, so it is not part of this PR.

### 11. Orphaned blob sweep

Postgres cascades scopes away without running app code, so their `capture/<scope_id>/` prefixes are left behind ([02](02-raw-capture.md#storage)). Modelled on the recording footage sweep:

| File | Does |
|---|---|
| `src/server/services/capture/sweep-orphaned-capture-blobs.ts` | **new**. Lists `capture/` folders with `listObjectFolders` (`storage.ts:152`), selects the scope ids that still exist, lists each orphan's paths with `listObjectPaths` (`:164`) and removes them with `removeObjects` (`:141`). Same shape as `src/server/services/assessment-recordings/sweep-orphaned-recording-footage.ts` |
| `workers/activities/capture/sweep-orphaned-capture-blobs.ts` | **new**: the activity wrapper, like `workers/activities/assessment-recordings/sweep-orphaned-recordings.ts` |
| `workers/workflows/capture/sweep-orphaned-capture-blobs.ts` | **new**: a daily cron (`CAPTURE_BLOB_SWEEP_CRON`), like `workers/workflows/assessment-recordings/purge-expired.ts` |
| `workers/workflows/functions.ts` | Register it |

A blob uploaded by a request whose transaction then failed has a live scope, so the sweep keeps it until the scope goes ([02](02-raw-capture.md#ingest)).

### 12. Events page reads L0

`src/app/org/[orgSlug]/assessments/[assessmentId]/events/`:

| File | Change |
|---|---|
| `src/server/services/capture/list-business-capture-events.ts` | **new**. Takes the organisation and assessment, resolves the scope, and returns its streams (source, provider, provider session id, capabilities, count, first and last time) plus one page of events (kind, `occurred_at`, a short payload summary, `blocked`, whether a blob exists), newest first, with keyset paging on `(occurred_at, id)`. Same org-access check as `list-business-session-events.ts:36` |
| `page.tsx` | Calls it |
| `components/session-events-panel.tsx` → `components/capture-events-panel.tsx` | Rewritten. Header "Capture events"; one segment per stream, with its capabilities; kind filter chips; the existing pager pattern |
| `components/session-event-log-lines.tsx` → `components/capture-event-log-lines.tsx` | Rewritten for `CaptureEventKind`: one line per event with a per-kind summary (prompt preview, tool name and path, stop reason, snapshot boundary and tree) |
| `loading.tsx` | Rewritten to the new panel's shape |
| `src/server/services/workbench/list-business-session-events.ts` | Deleted. This page is its only caller. Delete too any helper or type only it used |

The page is still reached only by URL, as today.

### 13. Backfill script

`scripts/ops/backfill-capture-scopes.ts`, **new**, plus `"ops:backfill-capture-scopes"` in `package.json` next to the other `ops:*` entries. It follows `scripts/ops/backfill-role-categories.ts`: `parseArgs` with `--dry-run`, and `db` from `@/server/db/client`.

- An `assessment` scope for every assessment with `accepted_at` set and no scope. `ended_at` is the later of `submitted_at` and `closed_at`.
- A `follow_up` scope for every follow-up with `started_at` set and no scope. `ended_at` is `completed_at`, or `updated_at` if it is expired.
- It calls `createCaptureScope` per row, so the copied fields match the services exactly. It prints counts per kind.
- It is idempotent: `onConflictDoNothing` on the subject FK means a second run inserts nothing.

## Migration

Generated, purely additive: four new types and three new tables. It needs no hand fix and no rename prompt.

What you run:

1. `bun run db:generate`, from this branch rebased onto the latest `main`.
2. Merge.
3. `bun run db:migrate`.
4. `bun run ops:backfill-capture-scopes`. Run it with `--dry-run` first if you like. Until it runs, an attempt accepted before the deploy gets a 401 on every hook.

## Tests

New in `tests/unit/capture/`:

| File | Covers |
|---|---|
| `resolve-stream-capabilities.test.ts` | A fixture table for every `(source, provider, disclosureVersion)`: V1–V2 empty, V3 prompts, final reply and tool calls only, V5 `permissions` and `subagents`, V6 `edits`, V7+ `working_tree`, Copilot without `subagents` |
| `is-capture-ingest-open.test.ts` | Open while `endedAt` is null; open at grace − 1 ms; closed at grace + 1 ms |
| `to-hook-capture-event.test.ts` | Runs the `tests/unit/harness/claude-hook-fixtures.ts` fixtures and checks: secrets redacted in the prompt and in tool input; the sensitive-path content dropped; `transcript_path` absent; a stable `seq` for keyed hooks and a random one for keyless; `blocked` written; an oversized `Write` gets a blob while a small one doesn't; a hook the disclosure doesn't admit returns null |
| `to-snapshot-capture-event.test.ts` | The `seq` format; a sensitive file dropped from the patch; secrets redacted in hunk lines; an empty patch gets no blob |
| `append-capture-events.test.ts` | On the recording database (`tests/unit/_recording-database.ts`): the first call inserts and counts; a redelivery inserts nothing and leaves the count alone; a mixed batch counts only the new events; a gated source writes nothing; the statement budget is three in one transaction; blobs are uploaded before the transaction (Storage mocked) |
| `capture-scope-lifecycle.test.ts` | `transitionAssessment` to Submitted, Declined, Expired and Cancelled stamps `ended_at`, and an earlier stamp never moves it back. `transitionFollowUp` to Completed and Expired stamps it, and so does `closeOpenFollowUp` |

Updated:

- `tests/unit/harness/authenticate-harness.test.ts`: resolves `scopeId` and `scopeStartedAt`; rejects with no scope; rejects after `ended_at` + grace; accepts within it. Status-based window cases become `ended_at` cases.
- `tests/unit/harness/ingest-claude-hook-event.test.ts`: still passes unchanged (dual-write). Update only the auth fixtures that gain `scopeId`.
- Any test of `ingestTelemetryBatch`'s Harness branches is deleted along with them.

## Done when

- `bun run check` passes.
- `rg -i "harness-cli|@telos/cli"` outside `docs/` finds nothing.
- On the dev stack (you run it), with a freshly accepted own-harness assessment:
  - a few turns fill `capture_stream` (one `agent_hooks` stream per Claude session, plus one `working_tree_snapshot` stream with V7+ committed settings) and `capture_event`;
  - the events page shows them;
  - a large `Write` has a blob under `capture/<scope>/`.
- Re-posting a captured hook body changes no row and no `event_count`.
- An extension batch answers 200 and writes no row anywhere.
- A prompt blocked for an unrecorded timed attempt shows on the events page as blocked.
- The attempt's dashboard metrics, evals and detail page look as they did before the PR.
- Submitting stamps `ended_at`. A hook 16 minutes later gets a 401.
- The backfill script, run twice, inserts nothing the second time.

## Out of scope

- The projector, L1, live metrics and `capture/scope.appended`: PR 2.
- Transcript sync, the extension's L0 mapping, V9/V10 and the clock-correction move: PR 3.
- Stopping today's mapping, dropping tables and switching readers: PR 6.
- The workbench.
