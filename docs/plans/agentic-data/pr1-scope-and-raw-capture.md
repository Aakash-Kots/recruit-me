# PR 1 — Scope + raw capture (L0)

`feat(capture): capture scopes and raw L0 event store`

Part of [pr-plan](pr-plan.md). Builds [01](01-scope-and-streams.md) and the hook and snapshot half of [02](02-raw-capture.md). Deletes the capture CLI and gates off the editor extension. Checked against `main` @ `d90f6bf`. Line numbers refer to that commit.

After this PR every own-harness hook and snapshot is stored twice:
- once in L0, source-faithful;
- once by today's mapping, unchanged.

Nothing reads L0 yet except the org events page. Today's metrics, evals and pages are untouched ([dual-write](pr-plan.md#before-you-start)).

## Corrections to 01 and 02

Where the code or the [PR split](pr-plan.md) differs from what 01 and 02 say.

- **`isOwnHarnessDisclosureVersion` doesn't exist.** 02's consent gate calls it. The environment check already lives in `authenticateHarness` (`src/server/services/harness/authenticate-harness.ts:57-75`), which rejects every attempt that isn't own-harness. The source gate becomes "`resolveStreamCapabilities` returns a non-empty set for this `(scopeKind, source, disclosureVersion)`". That puts the version knowledge in one table, not two.
- **The editor extension is not disclosed.** No disclosure from V3 to V8 (`src/lib/constants/assessments.ts`) mentions saves, terminal commands, idle time or diff views. The V7/V8 not-seen lists include "keystrokes". So PR 1 creates no `editor_extension` source, capabilities or kinds, and `/telemetry` stores nothing ([9](#9-gate-apiharnesstelemetry)). PR 3 appends them alongside V9/V10.
- **The snapshot route stores no blob today.** `record-snapshot-window.ts` splits the patch and writes hunks inline into `assessment_code_edit`. The `capture/` Storage prefix and the redacted whole-patch blob are new in this PR.
- **The late grace is a 401, not a 200.** `authenticateHarness:78` throws `HarnessNotAuthenticatedError` once `isTelemetryIngestOpen` is false, and the route answers 401. 02 says "answers 200 and stores nothing". PR 1 keeps the 401 so nothing changes for clients, and only switches what it reads to `scope.ended_at`.
- **An open scope is not an open window.** The scope opens at accept, but a timed attempt sits in Accepted or Ready until Start, and today's gate refuses hooks then. The window keeps today's status rule: open while the attempt is InProgress, or once `scope.ended_at` is set and the hook lands within the grace. `ended_at` null outside InProgress is still a 401.
- **Edit tools always get a blob; nothing is sized.** 02's inline-size threshold (`CAPTURE_INLINE_PAYLOAD_MAX_BYTES`, `tool_input_in_blob`) is dropped. PR 2 rebuilds code edits with their hashes from the blob, so a small edit needs one as much as a large one, and a non-null `blob_key` on an edit tool already says the content is there.
- **Copilot keeps every capability.** 01's "Copilot loses `subagents`" has no evidence behind it yet, so capabilities don't depend on the provider and `resolveStreamCapabilities` doesn't take one. A follow-up scope gets an empty set: the follow-up workbench is recorded, not hooked.
- **SubagentStop's L0 `seq` is the plain `agent_id`.** Today's mapper splits one SubagentStop into `:turn` and `:closed` events; L0 stores the hook once. Both derive their discriminator from one shared `toClaudeHookDiscriminator`.
- **The transcript reader is deleted, not kept.** `read-claude-transcript-lines.ts` has no caller once the CLI goes. PR 3 writes the transcript sync it needs.
- **Snapshot streams are keyed by checkout, not session.** 01 first keyed a `working_tree_snapshot` stream by the hook's `session_id` (01 and 02 are now updated), but the snapshot chain (`prevTree` → `tree`, kept in `$gitdir/telos/last`) belongs to the checkout. Two sessions in one folder would split one chain across two streams: B's window has A's last tree as its baseline, a lost upload looks the same as "the previous link is in another stream", and the stream's `provider` names whichever agent's hook happened to fire. So:
  - `provider_session_id` is renamed **`source_key`**: the hook `session_id` for `agent_hooks` (and `agent_transcript`, PR 3), the upload's `worktreeKey` for `working_tree_snapshot`, null for `editor_extension`;
  - a snapshot stream's `provider` is null; the provider and session whose hook fired a window go in its payload.

  This has to land before any row exists: event ids are UUIDv5 of `stream_id|seq`, and snapshot `code_change` ids derive from the event id ([03](03-canonical-model.md#deterministic-ids)), so re-keying later changes every snapshot `D:` id.
- **The snapshot `seq` is wider than 02's.** 02's `<prevTree>..<tree>:<boundary>` collides once a stream holds several sessions, and once PR 3 snapshots around each Bash call: a command that toggles a file A→B→A→B repeats `A..B` under one prompt. See [`toSnapshotCaptureEvent`](#3-pure-helpers).
- **Stream ids are deterministic, not random.** The id is UUIDv5 of `scope_id|source|source_key`. 02 uploads blobs (step 5) before the transaction that creates the stream (step 6), yet the blob key `capture/<scope_id>/<stream_id>/<event_id>` names the stream. With a derived stream id, the key is known before the upload, and two concurrent first events still converge on one row. Event ids stay UUIDv5 of `stream_id|seq`.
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
- `source_key` text, nullable, renamed from `provider_session_id` ([Corrections](#corrections-to-01-and-02)).
- Unique on `(scope_id, source, source_key)` with `.nullsNotDistinct()`.

**`capture_event`.** As specified in [02](02-raw-capture.md#capture_event):
- Unique on `(stream_id, seq)`.
- Index on `(stream_id, occurred_at, id)`, which also serves the events page's keyset.
- Check: `blob_sha256` is null if and only if `blob_key` is null.

**Row types.** `CaptureScope`, `CaptureStream` and `CaptureEvent` (`$inferSelect`) go in `src/server/db/types.ts`, beside the existing ones.

### 2. Enums, types, constants, schemas

| File | Change |
|---|---|
| `src/lib/enums/capture.ts` | **new**: the four enums above |
| `src/lib/types/capture.ts` | **new**: the inputs and outputs of the helpers and services below (`CaptureEventInput`, `CaptureBlobInput`, `AppendCaptureEventsInput`, `ResolveStreamCapabilitiesInput`, and so on) |
| `src/lib/constants/capture.ts` | **new**: `CAPTURE_LATE_GRACE_MS` (15 min, the value `WORKBENCH_TELEMETRY_LATE_GRACE_MS` has at `constants/workbench.ts:380`); `CAPTURE_PAYLOAD_STRING_MAX_CHARS`; `CAPTURE_STORAGE_PREFIX = "capture"`; the UUIDv5 namespaces for stream and event ids; `CAPTURE_BLOB_SWEEP_CRON` and the sweep's batch size; `CAPTURE_EVENT_PAGE_SIZE`; the hook and snapshot `payload_version`s |
| `src/lib/schemas.ts` | One payload schema per kind: a `hook_*` payload schema, keyed by hook name off the existing `claudeHookEventSchema`, and `snapshotWindowPayloadSchema`. Zod strips unknown keys, so what is stored is exactly what the schema names |

### 3. Pure helpers

All new, in `src/lib/helpers/capture/`:

| File | Does |
|---|---|
| `resolve-stream-capabilities.ts` | `resolveStreamCapabilities({ scopeKind, source, disclosureVersion })`, using an explicit table per `AssessmentDisclosureVersion`. A `follow_up` scope gets an empty set. For `agent_hooks` it follows `shouldIngestClaudeHookEvent`'s registrations: `prompts`, `final_reply` and `tool_calls` from V3; `permissions` and `subagents` from V5, the full hook set; `edits` from V6, which adds `PreToolUse`. `working_tree_snapshot` gets `working_tree` from V7 (`HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION`, `constants/harness.ts:324`). Copilot gets the same set as Claude Code. Every version before V3 returns an empty set |
| `is-capture-ingest-open.ts` | `isCaptureIngestOpen({ isLive, endedAt, receivedAt })`. Returns true while the attempt is live (InProgress), or once `endedAt` is set while `receivedAt` is within `CAPTURE_LATE_GRACE_MS` of it |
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
  - **Facts about other writers are kept structured.** PR 2 builds "who could have written to the checkout" intervals from them ([03](03-canonical-model.md#snapshot-attribution)), and they must survive the output cap:
    - `Stop` (V5+) keeps `background_tasks[]` as `{ id, type, status, agent_type }`, not only its length. A sub-agent or shell still running at Stop writes into the stop → prompt window.
    - `Bash` `PostToolUse` / `PostToolUseFailure` keep `interrupted` and `backgroundTaskId` beside the capped output. Today `toToolOutput` stringifies the whole response and caps it at 16k, so a long `stdout` cuts both off.
    - `Bash`'s `tool_input` keeps `run_in_background`.
    - Field names are Claude Code's Bash tool result; check them against a captured body and add a Bash fixture.
- **Sensitive paths.** A tool call on a path `isSensitiveFilePath` flags keeps its tool name and path but drops its content (old string, new string, file content, patch), matching `map-claude-edit-hook.ts:301`.
- **Blob.** Every edit tool (`Write`, `Edit`, `NotebookEdit`) gets a blob, whatever its size: the full redacted `tool_input` plus the edit fields of the response (`originalFile`, `structuredPatch`, `userModified`, `type`, `content`; NotebookEdit's `original_file` and `updated_file`). Its inline `tool_input` is reduced to the path. A sensitive path keeps its path and gets no blob. No other tool gets a blob: it keeps `tool_output` redacted and capped at 16k, as today ([02, open question 1](02-raw-capture.md#open-questions)).
- **Below V5.** The fields today's mapping strips below V5 (`permission_mode`, `effort`, SessionStart's `model`, Stop's `background_tasks`) are stripped here too.
- **`seq`.** `seq = toHarnessClientEventId(...)` over `toClaudeHookDiscriminator`, computed before the payload is trimmed. Keyless hooks get a random value, as today. SubagentStop's is the plain `agent_id`.
- **`blocked`.** A `blocked: boolean` flag is passed in by the route and written into the payload. A blocked event's `seq` gets a `:blocked` suffix, so a later allowed delivery of the same prompt isn't deduped away.
- **Times.** `occurred_at = received_at`; `emitter_occurred_at` and `sent_at` are null.

**`toSnapshotCaptureEvent`.**

- **Stream.** `working_tree_snapshot`, `source_key` = the upload's `worktreeKey`, `provider` null.
- **`seq`.** `${boundary}:${session_id}:${hookKey}:${prevTree ?? ""}..${tree}`, where `hookKey = tool_use_id ?? prompt_id ?? ""`.
  - `session_id`: several sessions share a checkout's stream. Without it, two sessions' no-change windows with no `prompt_id` would collide and the second would be deduped away.
  - `hookKey`: PR 3 snapshots before and after each Bash call, so one prompt holds many windows. Today's uploads have no `tool_use_id` and fall back to `prompt_id`, so old and new scripts share one format.
  - The trees: Claude Code can re-fire `Stop` for one `prompt_id`, and each observation must stay distinct.
  - `SnapshotBoundary` keeps `prompt`, `stop` and `none` in this PR. PR 3 appends `tool_pre` and `tool_post` with the script mode that sends them.
- **Payload.** The git context fields (including `worktreeKey`), `boundary`, `prevBoundary`, `tree`, `prevTree`, `headMoved` and `patchTruncated`. From the hook that fired the snapshot, `hook: { hook_event_name, session_id, prompt_id, agent_id, tool_use_id, tool_name, cwd }`, omitting what's absent, plus the `detectHookProvider` result. The tool fields pair a window with its `PreToolUse`/`PostToolUse` event on the hook stream, which is also the window's true time: the script uploads in the background, so `received_at` can trail the observation by 20 s or more on retry.
- **Patch.** The patch is redacted before upload, exactly as `split-snapshot-patch.ts:45-56` does today: files on sensitive paths are dropped, and paths and lines go through `redactSecrets`. It is then re-serialised with `formatPatch` (as `to-stored-code-edit-patch.ts` does), which keeps the rename and binary headers. A truncated patch is first cut at its last whole file. An empty patch after redaction means no blob. A patch that fails to parse stores no blob and sets `patchParseFailed`, rather than risk an unredacted body.
- **Times.** `occurred_at = received_at`.

### 4. Scope lifecycle

New files in `src/server/services/capture/`:

| File | Does |
|---|---|
| `create-capture-scope.ts` | `createCaptureScope({ subject, attempt, startedAt, endedAt?, database })`, where `subject` is `{ kind: assessment, assessmentId }` or `{ kind: follow_up, followUpId }`. Inserts one scope with `onConflictDoNothing` on the subject FK, copying the attempt's fields. `endedAt` is set only by the backfill. Takes the caller's transaction |
| `end-capture-scope.ts` | `endCaptureScope({ subject, endedAt, database })`. Sets `ended_at = greatest(ended_at, endedAt, started_at)`, so a later end wins, an earlier one never reopens the window, and the end is never before the start. No scope is a no-op. Takes the caller's transaction |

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

The two expiry jobs (`expire-follow-up.ts`, `expire-unstarted-assessment.ts`) now run their transition in a transaction, so the status and the scope's end land together.

### 5. Harness auth resolves the scope

`authenticateHarness` (`authenticate-harness.ts:37`):

- **Join.** It left-joins `capture_scope` on `assessment_id` in its existing single select (`:57-68`). Still one query.
- **No scope.** No scope means `HarnessNotAuthenticatedError`. That is the case for an attempt accepted before the deploy and not yet backfilled ([13](#13-backfill-script)).
- **Ingest window.** `isTelemetryIngestOpen` (`:78`) is replaced by `isCaptureIngestOpen({ isLive: status === InProgress, endedAt: scope.endedAt, receivedAt })`. Accepted and Ready attempts still get a 401, as today. The 401 stays.
- **Return value.** `AuthenticatedHarness` (`src/lib/types/harness.ts:81-94`) gains `scopeId`, `scopeStartedAt` and `scopeEndedAt`. `disclosureVersion` now comes from the scope. `acceptedAt` stays, because `ingestClaudeHookEvent` still reads it until PR 6.

`HarnessAuthEnv` (`server/middleware/harness-auth.ts:11-15`) carries the type through unchanged.

### 6. `appendCaptureEvents`

`src/server/services/capture/append-capture-events.ts`, **new**. Input: `scopeId`, `source`, `provider`, `sourceKey`, `disclosureVersion`, `receivedAt`, and `events` (each a `CaptureEventInput` with an optional blob).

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
- **Otherwise.** The route appends to L0 (`blocked: false`) and calls `ingestClaudeHookEvent` (`:211`) together under `Promise.allSettled`, logging each rejection by name and code, so a fault in one never skips the other or fails the reply.
- **Stream.** The source is `agent_hooks`. `provider` is the `detectHookProvider` result already computed at `:176`. `sourceKey` is `event.session_id`.

### 8. Snapshot route

`POST /hooks/claude-code/snapshot` (`server/routes/harness.ts:226-266`):

- Same drops as today (`:245-251`).
- The route then appends the `snapshot_window` event on the `working_tree_snapshot` stream for the upload's `worktreeKey`, beside `recordSnapshotWindow` (`:254`). Every session working in that checkout appends to the same stream.
- The two run together under `Promise.allSettled`, each rejection logged.

### 9. Gate `/api/harness/telemetry`

`server/routes/harness.ts:98-129`:

- **Gate.** With no `editor_extension` source yet, the route parses the batch and answers 200 with every event counted as rejected, and stops calling `ingestTelemetryBatch` (`:114`). The answer keeps the shape the extension already reads, so the extension just drains its queue.
- **Schema.** `harnessTelemetryBatchSchema` (`src/lib/schemas.ts:4303`) loses `transcript` and `sessions`, and the `HarnessTelemetryBatch` type (`:4315`) goes.
- **Session input.** `harnessSessionInputSchema` (`:4282`) loses `redactedOnDevice`. The schema itself stays, because `ensure-harness-agent-session.ts:9` still reads its `gitContext`.
- **`ingestTelemetryBatch`.** `src/server/services/workbench/ingest-telemetry-batch.ts` loses its Harness branches: `prepareHarnessEvent` (`:77`), `prepareHarnessTranscriptEntry` (`:96`), the `sessions` loop and the `recordRedactedOnDeviceNotes` call (`:179`). `record-redacted-on-device-notes.ts` is deleted. The workbench daemon path is unchanged.
- **Unchanged.** `/me` (`:130-149`) stays: the extension still reads it.

PR 3 adds the V9/V10 capability rows and maps the batch into L0.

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
| `src/lib/helpers/harness/read-claude-transcript-lines.ts` and its test | Deleted, with whatever only it used. PR 3 writes its own transcript sync |

Leftover references: after the deletion, `rg -i "harness-cli|@telos/cli|telos\.js"` outside `docs/` returns nothing.

npm: the published `@telos/cli` versions stay on the registry. You decide whether to `npm deprecate` them. That is outward-facing, so it is not part of this PR.

### 11. Orphaned blob sweep

Postgres cascades scopes away without running app code, so their `capture/<scope_id>/` prefixes are left behind ([02](02-raw-capture.md#storage)). Modelled on the recording footage sweep:

| File | Does |
|---|---|
| `src/server/services/capture/sweep-orphaned-capture-blobs.ts` | **new**. Lists `capture/` folders with `listObjectFolders` (`storage.ts:152`), selects the scope ids that still exist, lists each orphan's paths with `listObjectPaths` (`:164`) and removes them with `removeObjects` (`:141`). Same shape as `src/server/services/assessment-recordings/sweep-orphaned-recording-footage.ts` |
| `workers/activities/capture/sweep-orphaned-capture-blobs.ts` | **new**: the activity wrapper, like `workers/activities/assessment-recordings/sweep-orphaned-recordings.ts`. Every failure is retriable, so it has no `to-inngest-error.ts` |
| `workers/workflows/capture/sweep-orphaned-blobs.ts` | **new**: a daily cron (`CAPTURE_BLOB_SWEEP_CRON`), like `workers/workflows/assessment-recordings/purge-expired.ts` |
| `workers/workflows/functions.ts` | Register it |

A blob uploaded by a request whose transaction then failed has a live scope, so the sweep keeps it until the scope goes ([02](02-raw-capture.md#ingest)).

### 12. Events page reads L0

`src/app/org/[orgSlug]/assessments/[assessmentId]/events/`:

| File | Change |
|---|---|
| `src/server/services/capture/list-business-capture-events.ts` | **new**. Takes the organisation and assessment, resolves the scope, and returns its streams (source, provider, `source_key`, capabilities, count, first and last time), per-kind counts over the selected stream (or every stream), and one page of events (kind, `occurred_at`, payload, whether a blob exists), newest first. Keyset paging on `(occurred_at, id)` with Older/Newer cursors; a Newer page is fetched ascending and reversed. Same org-access check as `list-business-session-events.ts:36`. An attempt with no scope (not yet accepted) returns an empty log rather than a 404 |
| `page.tsx` | Calls it. Its search params are `stream`, `kind`, `before` and `after`; a cursor is `<iso>_<event id>` |
| `components/session-events-panel.tsx` → `components/capture-events-panel.tsx` | Rewritten. Header "Capture events"; one segment per stream, with its capabilities; kind filter chips; Older/Newer links; an empty state for no scope and for a scope with no streams (a workbench attempt) |
| `components/session-event-log-lines.tsx` → `components/capture-event-log-lines.tsx` | Rewritten for `CaptureEventKind`: one line per event with a per-kind summary (prompt preview, tool name and path, stop reason, snapshot boundary and tree) |
| `loading.tsx` | Rewritten to the new panel's shape |
| `src/server/services/workbench/list-business-session-events.ts` | Deleted. This page is its only caller. Delete too any helper or type only it used |

The page is still reached only by URL, as today.

### 13. Backfill script

`scripts/ops/backfill-capture-scopes.ts`, **new**, plus `"ops:backfill-capture-scopes"` in `package.json` next to the other `ops:*` entries. It follows `scripts/ops/backfill-role-categories.ts`: `parseArgs` with `--dry-run`, and `db` from `@/server/db/client`.

- An `assessment` scope for every assessment with `accepted_at` set and no scope. `ended_at` is the later of `submitted_at` and `closed_at`, or null when neither is set.
- A `follow_up` scope for every follow-up with `started_at` set and no scope. A Completed or Expired one ends at `resolveFollowUpClosedAt(...)`: `completed_at`, or when its time limit ran out. An in-progress one stays open.
- Both clamp `ended_at` to no earlier than `started_at`, so the scope's check holds.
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
| `resolve-stream-capabilities.test.ts` | A fixture table for every `(source, disclosureVersion)`: V1–V2 empty, V3 prompts, final reply and tool calls only, V5 `permissions` and `subagents`, V6 `edits`, V7+ `working_tree`; a follow-up scope empty |
| `is-capture-ingest-open.test.ts` | Open while live; closed when not live and `endedAt` is null (Accepted, Ready); open at grace − 1 ms; closed at grace + 1 ms |
| `to-hook-capture-event.test.ts` | Runs the `tests/unit/harness/claude-hook-fixtures.ts` fixtures and checks: secrets redacted in the prompt and in tool input; `Stop` keeps the `background_tasks` list; `Bash` keeps `interrupted` and `backgroundTaskId` past the output cap; the sensitive-path content dropped; `transcript_path` absent; a stable `seq` for keyed hooks and a random one for keyless; `blocked` written with a `:blocked` seq; every edit tool gets a blob while a `.env` write doesn't; SubagentStop's seq is the plain `agent_id`; below-V5 fields stripped; a hook the disclosure doesn't admit returns null |
| `to-snapshot-capture-event.test.ts` | The `seq` format; two sessions' no-change windows with no `prompt_id` get distinct seqs; one `A..B` pair under one prompt with two `tool_use_id`s gets two seqs; the hook identity is kept; a sensitive file dropped from the patch; secrets redacted in hunk lines; an empty patch gets no blob |
| `append-capture-events.test.ts` | On the recording database (`tests/unit/_recording-database.ts`): the first call inserts and counts; a redelivery inserts nothing and leaves the count alone; a mixed batch counts only the new events; a gated source writes nothing; the statement budget is three in one transaction; blobs are uploaded before the transaction (Storage mocked) |
| `list-business-capture-events.test.ts` | No scope gives an empty log; a non-member is refused before any read; per-kind counts and filters; Older and Newer cursors at both ends of the log |
| `sweep-orphaned-capture-blobs.test.ts` | Mirrors the recording footage sweep's test |
| `capture-scope-lifecycle.test.ts` | `transitionAssessment` to Submitted, Declined, Expired and Cancelled stamps `ended_at`, and an earlier stamp never moves it back. `transitionFollowUp` to Completed and Expired stamps it, and so does `closeOpenFollowUp` |

Updated:

- `tests/unit/harness/authenticate-harness.test.ts`: resolves `scopeId` and `scopeStartedAt`; rejects with no scope; rejects Accepted and Ready; rejects after `ended_at` + grace; accepts within it.
- `tests/unit/harness/ingest-claude-hook-event.test.ts`: still passes unchanged (dual-write). Update only the auth fixtures that gain `scopeId`.
- Any test of `ingestTelemetryBatch`'s Harness branches is deleted along with them.

## Done when

- `bun run check` passes.
- `rg -i "harness-cli|@telos/cli"` outside `docs/` finds nothing.
- On the dev stack (you run it), with a freshly accepted own-harness assessment:
  - a few turns fill `capture_stream` (one `agent_hooks` stream per Claude session, plus one `working_tree_snapshot` stream per checkout with V7+ committed settings) and `capture_event`;
  - two Claude sessions in one checkout share that one snapshot stream;
  - the events page shows them, and Older/Newer paging works;
  - a `Write` has a blob under `capture/<scope>/`, and a `.env` write has none.
- Before Start, a timed attempt in Ready gets a 401 on every hook.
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
