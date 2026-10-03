# 10 — Claude Code transcript sync

Part of [README](README.md). The `agent_transcript` source ([01](01-scope-and-streams.md#sources)) from end to end: the committed script uploads the transcript, ingest writes L0 ([02](02-raw-capture.md)), the projector fills L1 ([03](03-canonical-model.md)).

Moved here from own-harness 08e (`08e-transcript-sync.md`), which planned it before this layer existed. The client side is unchanged from 08e. The server side is rewritten: transcript lines become L0 events, and the projector joins them to the hooks, instead of the route writing turn and message rows directly.

## Why

Claude Code's hooks carry the prompt, every tool call and result, and the final reply of each turn (`Stop.last_assistant_message`). They don't carry:

- token usage, per message or per turn, including cache reads and writes;
- the model of each message;
- the agent's in-between replies inside a turn (the text between tool calls);
- thinking: whether the model thought, and how much;
- API errors and retries.

Only the session transcript on the candidate's machine (`~/.claude/projects/<cwd>/<session>.jsonl`, and a file per sub-agent) has them. The transcript stream is **optional enrichment** ([README](README.md#open-questions)): without it, the L1 columns it fills stay null, and the scope lacks the `token_usage` and `intermediate_text` capabilities, so consumers know they couldn't see them.

## Already built

- **The parser.** `src/lib/helpers/harness/read-claude-transcript-lines.ts` is the pure, bundle-safe line parser 08e planned to move out of the CLI. It already reads cache tokens, the model per message, thinking-block counts and characters (never the text), API error lines, compaction boundaries, queued commands, `isHumanOrigin`, `isSidechain` and `agentId`. The CLI's `harness-cli/transcript/read-turn-enrichment.ts` reads the file and delegates to it. 08e's "split the parser" step is done.
- **The script and settings renderers** live in `src/lib/helpers/harness/` (`render-snapshot-script.ts`, `render-committed-claude-settings.ts`), not `server/lib/` as 08e said.

## Client: `transcript` mode

The committed script ([own-harness 08d](../own-harness/08d-working-tree-snapshots.md)) gains a `transcript` mode, run by **async** command hooks on `Stop`, `SubagentStop` and `SessionEnd`. Async, so the upload never delays the candidate.

1. Read `transcript_path` (or `agent_transcript_path` on `SubagentStop`) from the hook JSON with a fixed `sed` expression. A path containing an escaped quote fails the match and skips.
2. Read the offset from `$gitdir/telos/transcripts/<file-basename>.offset` (0 if missing).
3. Upload the bytes past the offset, capped at `HARNESS_TRANSCRIPT_RANGE_MAX_BYTES` (5 MB), as a multipart request with `sessionId`, `sentAt` (the device clock at send) and the range.
4. On a 2xx, advance the offset by the **consumed** byte count the server returns, not by the bytes sent. The server only parses complete lines, so a range ending mid-line leaves the remainder for the next call.

The transcript is written asynchronously and can lag the hook that triggers its upload. The next hook picks up the remainder, and `SessionEnd` flushes. A lost offset file only means re-sending lines the server already has; they dedupe by line `uuid` ([Ingest](#ingest)).

The committed settings gain the three command hooks. `HARNESS_COMMITTED_SETTINGS_VERSION` is bumped. A repository keeps the settings it was provisioned with, so only repositories provisioned after the bump upload transcripts.

## Ingest

`POST /api/harness/hooks/claude-code/transcript`, authed with the repo token like the snapshot route, through `appendCaptureEvents` ([02](02-raw-capture.md#ingest)):

1. **Consent gate.** The scope's `disclosure_version` must be one that discloses the transcript ([Disclosure](#disclosure)). Otherwise answer 200 with `consumedBytes` equal to the range length and store nothing, so the script advances and stops re-sending.
2. **Split** the range into complete lines; the bytes up to and including the last newline are consumed.
3. **Parse** with `readClaudeTranscriptLines`. A line that fails to parse, or whose type the parser doesn't know, is skipped and still consumed.
4. **Trim** each entry to [what is kept](#what-is-kept) and redact text with the same `redactSecrets` used for prompts.
5. **Write** one `capture_event` per kept entry on the `agent_transcript` stream for `(scope, sessionId)`: `seq` = the line's `uuid` (lines without one are skipped), `kind` per entry type, `emitter_occurred_at` = the line's `timestamp`.
6. **Answer** `{ consumedBytes }`.

A redelivered or overlapping range is idempotent: every line conflicts on `(stream_id, seq)`.

Sub-agent transcript files share the parent's `sessionId`, so their lines land on the parent session's stream and carry `agentId` and `isSidechain` in the payload.

### What is kept

| `capture_event_kind` | From | Payload |
|---|---|---|
| `transcript_user_prompt` | A `user` line with `isHumanOrigin` and a text block | `uuid`, `parentUuid`, `promptId` if present, prompt chars (not the text: hooks already store it) |
| `transcript_tool_results` | A `user` line of tool results | Per result: `toolUseId`, `isError`, `isToolInterrupted`, `outputBytes`. Never the output |
| `transcript_assistant` | An `assistant` line | `messageId`, `requestId`, `model`, `usage`, `agentId`, text blocks (redacted), tool-use blocks as `(toolUseId, toolName)` only, thinking blocks as count and characters |
| `transcript_api_error` | A `system` `api_error` line, or an assistant line with `isApiErrorMessage` | Status, connection code, retry attempt and max, error type, whether it was final |
| `transcript_compaction` | A `system` `compact_boundary` line | Trigger, pre-compact tokens |
| `transcript_queued_command` | An `attachment` `queued_command` line | Mode, chars. A prompt typed while the agent was busy |

**Dropped at ingest, never stored:**

- system and context-injection lines (`isMeta`, non-human-origin user text), which can carry the candidate's user-level `CLAUDE.md`;
- thinking text;
- tool-result bodies and tool-use inputs (the hooks carry redacted inputs already);
- image blocks;
- `ai-title` lines and any line type the parser doesn't know.

The transcript format is internal to Claude Code and unstable. The parser is best-effort, reads the `version` on each line, and skips what it doesn't recognise. `payload_version` versions what we keep, not Claude Code's format.

### Clock

Transcript lines carry the device's clock. Each line's `occurred_at` is its `timestamp` shifted by the upload's skew (`received_at − sentAt`) and clamped to `[scope.started_at, received_at]` ([02](02-raw-capture.md#clock-correction)). The lag between a line being written and uploaded doesn't matter: the skew comes from `sentAt`, not from the line.

## Projection

`project-transcript.ts` ([03](03-canonical-model.md#projector-layout)) runs inside `projectScope` after turns and spans are built from the hooks. The hook stream and the transcript stream of one session share `source_key`, the session id ([01](01-scope-and-streams.md#sources)).

**Joining lines to turns.**

1. **By tool use.** An assistant message with a tool-use block whose `toolUseId` matches a hook span belongs to that span's turn (and that span's session, for a sub-agent).
2. **By prompt.** The n-th `transcript_user_prompt` of a session is the n-th `UserPromptSubmit` of that session. If the transcript's `promptId` matches the hook's `prompt_id`, the match is by id instead. Which one the current Claude Code writes is checked in the fixtures ([Verification](#verification)).
3. **Between.** Any other assistant message belongs to the turn whose matched prompt precedes it in `parentUuid` order.

A line that matches no turn is **unmatched**: it's left out of L1 and counted in `capture_stream.projected_unmatched_count` (a column this doc adds to [01](01-scope-and-streams.md#capture_stream)). A high count means the join rules no longer fit the format.

**What it fills.**

| L1 | From |
|---|---|
| `agent_turn` token columns | Usage summed over the turn's messages, deduped by `messageId` (Claude Code repeats a message's usage on every line of it). Sub-agent messages count toward the sub-agent session, not the turn |
| `agent_turn.model`, `agent_session.model` | The last message's model |
| `agent_session` token columns | Usage summed over the session's messages |
| `agent_turn.thinking_block_count`, `thinking_chars` | Summed over the turn's messages |
| `agent_span` `assistant_message` | One per assistant text block that isn't the turn's final reply, with its text copied in. Id from the line's event id |
| `agent_span` `api_error` | One per API error line, in its turn |
| `agent_span` `compaction` `detail` | Pre-compact tokens and trigger, matched to the `PreCompact` hook span nearest in time |

Hooks stay the source of truth for what a turn is. The transcript only adds columns and spans to turns the hooks already define; it never opens or closes a turn.

## Disclosure

Disclosure versions are no longer a straight line: V8 is V7 plus screen recording. The transcript adds a variant of each:

| Version | Is | Adds to **seen** |
|---|---|---|
| V9 | V7 + transcript | "the agent's token usage and model per reply, and its replies between tool calls" |
| V10 | V8 + transcript | Same |

The notSeen line "the model's private reasoning text" is already in V4–V8 and becomes load-bearing: thinking is stored as a count and length only.

`resolveEnvironmentDisclosureVersion` picks V9 or V10 for own-harness attempts provisioned with transcript-capable settings. `resolveStreamCapabilities` ([01](01-scope-and-streams.md#capabilities)) reads an explicit per-version table, not a `>=` comparison, because V9 isn't a superset of V8.

## Files

| File | Change |
|---|---|
| `src/lib/helpers/harness/render-snapshot-script.ts` | `transcript` mode |
| `src/lib/helpers/harness/render-committed-claude-settings.ts` | The three async command hooks |
| `src/lib/constants/harness.ts` | Settings version bump; `HARNESS_TRANSCRIPT_RANGE_MAX_BYTES` |
| `src/lib/schemas.ts` | Upload meta; one payload schema per transcript kind |
| `src/lib/enums/capture.ts`, `src/server/db/schema.ts` | Transcript kinds on `capture_event_kind`; `projected_unmatched_count` on `capture_stream` |
| `src/lib/helpers/capture/to-transcript-capture-events.ts` | **new**: parsed entries → trimmed, redacted event inputs |
| `server/routes/harness.ts` | `POST /hooks/claude-code/transcript` |
| `src/lib/helpers/capture-projector/project-transcript.ts` | **new** |
| `src/lib/enums/assessments.ts`, `src/lib/constants/assessments.ts`, `resolve-environment-disclosure-version.ts`, `is-own-harness-disclosure-version.ts` | V9, V10 |
| `tests/unit/capture/*` | See Verification |

## Verification

1. **Fixtures.** Capture transcripts from the current Claude Code version with: a sub-agent turn, a thinking turn, an API error with a retry, a compaction, a prompt queued mid-turn, an interrupted turn. Record the `version` values and any line types the parser skips. Check whether user prompt lines carry a `promptId` that matches the hook's `prompt_id`.
2. **`bun run check`** passes, including the `harness-cli` tests.
3. **Vitest:**
   - a range ending mid-line consumes only complete lines;
   - a redelivered or overlapping range stores nothing new;
   - system, meta and context-injection lines are never stored; thinking is count and characters only;
   - usage is deduped by `messageId` and summed per turn and per session;
   - sub-agent usage counts toward the sub-agent session;
   - the prompt join by position and by id, and an unmatched line counted;
   - the final reply isn't duplicated as an `assistant_message` span;
   - a scope without a transcript stream has null token columns and no `token_usage` capability.
4. **Manual:** run two turns, kill the Hono server during the second, restart it. The next `Stop` or `SessionEnd` fills the gap, and the turn token totals match the transcript.

## Open questions

1. **Can a brief require it?** Today it would be on for every own-harness attempt provisioned after the settings bump, and the candidate sees it in the disclosure. Should a business be able to turn it off per brief, and should a brief be able to require it (refusing an attempt whose repository has older settings)? Carried from 08e.
