# 02 — Claude Code hooks

## Goal

A Claude Code candidate pastes one line in their clone, and from then on every prompt, tool call and reply lands in `assessment_session_event`, `assessment_agent_message` and `assessment_agent_session` with nothing installed on their machine and nothing committed to the repository. Works with a subscription or an API key, in a plain terminal or an editor, because it never touches model traffic.

> **Corrections from [08](08-committed-claude-capture.md) §1 (verified 2026-09-22):** `SessionStart` does not support `http` hooks (command or `mcp_tool` only), so it must be a `command` hook; `StopFailure` carries `error`, not `error_type`; interactive sessions hold settings-file hooks until workspace trust is accepted (`-p`/SDK sessions do not); and `allowedHttpHookUrls` merges across settings files, so a project-listed URL is never blocked by a user allowlist.

## Depends on

- 01 (environment, harness source, push and setup tokens, `/api/harness` route file, `ensureHarnessAgentSession`, `ingestTelemetryBatch`, `toStoredPromptText`).
- Existing: `sandbox-daemon/agent/map-claude-message.ts` and `classify-claude-tool.ts` (the shapes this doc's mapper must produce), `src/server/services/workbench/record-agent-transcript.ts`, `src/lib/helpers/workbench/redact-secrets.ts`, `server/middleware/logger.ts`.

---

### 1. Verified hook facts, and how to re-verify them

Verified against the Claude Code docs on 2026-09-18. Hook names, payload shapes and the transcript format change between versions, so **the implementation PR re-verifies every item below before writing the mapper**, and captures real fixtures first.

- Handler types are `command`, `http`, `prompt`, `agent` and `mcp_tool`. An `http` hook POSTs the same JSON a command hook receives on stdin, with optional `headers` (environment interpolation only for names listed in `allowedEnvVars`), and expects the same JSON reply shape. A settings key `allowedHttpHookUrls` restricts destinations when defined. Only `command` hooks support `async`; an http hook blocks the turn until it responds or its `timeout` elapses. The default timeout is 600 seconds (30 for `UserPromptSubmit`). Hook failures are non-blocking: the turn continues.
- Every event carries `session_id`, `transcript_path`, `cwd`, `permission_mode` and `hook_event_name`. `prompt_id` (2.1.196 and later) is present from the first prompt on and correlates `UserPromptSubmit`, `PostToolUse` and `Stop` within a turn. `agent_id` and `agent_type` appear only inside subagents. There is no timestamp and no token usage in any hook payload.
- Per event: `UserPromptSubmit.prompt`; `PostToolUse.{tool_name, tool_input, tool_use_id, tool_output}` (`tool_output` is the live field name, confirmed against 2.0.x; `tool_response` is kept as an older/newer alias the schema also accepts via `.loose()`); `PostToolUseFailure.{tool_name, tool_input, error}` (the failure field is `error`, a string — **not** `tool_error`); `Stop.{last_assistant_message, stop_hook_active}`; `StopFailure.error_type` only (**no** `error_message`); `SessionStart.source` in `startup | resume | clear | compact | fork`; `SessionEnd.reason`. `SessionEnd` hooks share a 1.5-second budget unless a longer per-hook `timeout` is set.
- `StopFailure.error_type` is a richer enum than earlier drafts assumed: `rate_limit | overloaded | authentication_failed | oauth_org_not_allowed | account_on_hold | billing_error | invalid_request | model_not_found | server_error | max_output_tokens | cloud_credential_error | unknown`. The mapper maps `rate_limit → RateLimited`; the credential family (`authentication_failed | oauth_org_not_allowed | account_on_hold | billing_error | cloud_credential_error`) `→ CredentialInvalid`; everything else `→ ExecutionError`. A `source` or `error_type` value Claude Code adds later still ingests, since both are validated as free strings and classified in the mapper.
- Settings files: `.claude/settings.json` is meant to be committed; `.claude/settings.local.json` is project-local and is only added to `.gitignore` when Claude Code itself writes it, so a file we write must be excluded by us. Hooks in settings files run without a folder-trust prompt. `CLAUDE_CONFIG_DIR` relocates `~/.claude`. The transcript JSONL under `~/.claude/projects/<encoded cwd>/<session>.jsonl` is documented as internal and unstable; this doc does not read it.

Fixture capture recipe, run once per Claude Code version before implementing: install a temporary command hook `cat > "$TMPDIR/hook-$(date +%s%N).json"` on the seven events, run one short session with a prompt, an `Edit`, a `Bash` call and a failing tool, then save the files as inline literals in `tests/unit/harness/claude-hook-fixtures.ts`. Every mapper test in §8 runs against those literals.

### 2. The hook configuration we write

`.claude/settings.local.json` in the candidate's clone:

```json
{
  "allowedHttpHookUrls": ["https://<api>/api/harness/hooks/claude-code"],
  "hooks": {
    "SessionStart":       [{ "hooks": [{ "type": "http", "url": "https://<api>/api/harness/hooks/claude-code", "headers": { "Authorization": "Bearer <push token>" }, "timeout": 3 }] }],
    "UserPromptSubmit":   [{ "hooks": [{ "type": "http", "url": "…", "headers": { "…": "…" }, "timeout": 3 }] }],
    "PostToolUse":        [{ "hooks": [{ "type": "http", "url": "…", "headers": { "…": "…" }, "timeout": 3 }] }],
    "PostToolUseFailure": [{ "hooks": [{ "type": "http", "url": "…", "headers": { "…": "…" }, "timeout": 3 }] }],
    "Stop":               [{ "hooks": [{ "type": "http", "url": "…", "headers": { "…": "…" }, "timeout": 3 }] }],
    "StopFailure":        [{ "hooks": [{ "type": "http", "url": "…", "headers": { "…": "…" }, "timeout": 3 }] }],
    "SessionEnd":         [{ "hooks": [{ "type": "http", "url": "…", "headers": { "…": "…" }, "timeout": 2 }] }]
  }
}
```

Timeouts are 3 seconds on the six turn-time events and 2 seconds on `SessionEnd`, which otherwise shares a 1.5-second budget. They are small because http hooks are synchronous: the default 600 seconds would freeze the candidate's turn for ten minutes per event during our outage. A failure is non-blocking, so the worst case is a 3-second stall per hook event while we are down. The token is written inline rather than as `$HARNESS_PUSH_TOKEN` through `allowedEnvVars` because that would need shell setup, and the file is already private and excluded from git.

**Transport decision, with the switch spelled out.** Two transports carry the same JSON to the same endpoint:

- `type: "http"` (chosen first): no dependencies, no shell, works on Windows. It stalls up to the timeout per event during our outage and cannot truncate or retry on the client.
- `type: "command"` with `async: true`: `head -c 1000000 | curl -sS --max-time 3 --retry 2 --data-binary @- -H 'Content-Type: application/json' -H 'Authorization: Bearer …' <url>`. Non-blocking, client-side truncation and retry, and the same shape works for Cursor, which has no http type. It needs `curl` and a POSIX shell.

The setup script accepts `--transport=command` to write the second form. The implementation PR measures the first form (kill the Hono server mid-session, count the stall) and flips the default if the stall is unacceptable. The offline spool belongs to doc 03 either way.

### 3. Install: the one-liner

The dashboard action from 01 mints a **setup token** (`purpose: setup`, 10-minute TTL) alongside the push token, so the URL the candidate pastes never carries the 30-day credential into shell history or a proxy log. The candidate sees:

```sh
curl -fsSL "https://<api>/api/harness/setup/claude-code?token=<setup token>" | sh
```

`GET /api/harness/setup/claude-code` (query validated by `claudeHookSetupQuerySchema`) verifies the setup token and returns a POSIX script rendered by `server/lib/helpers/harness/render-claude-setup-script.ts`. The script:

1. Calls `POST /api/harness/setup/exchange` with the setup token and receives the push token. The exchange verifies `purpose: setup` and answers with a push token minted on the spot; the setup token is single-use only in the sense that it expires in ten minutes, which is enough.
2. Runs `mkdir -p .claude`.
3. Refuses to overwrite an existing `.claude/settings.local.json`. A shell without `jq` cannot merge JSON, and overwriting would destroy the candidate's permission grants. It prints the hook block and the file path and exits non-zero so the candidate pastes it in by hand. The dashboard shows the same block beside the one-liner for that case.
4. Writes the file from §2 with the push token and the API origin substituted.
5. Appends `.claude/settings.local.json` to `.git/info/exclude` when not already present. Repo-local, uncommitted, and correct for templated repositories whose baseline SHA is already recorded.
6. Prints "Connected. Start `claude` in this directory." and the disconnect instruction (delete the file).

`requestLogger` already redacts `?token=` in logged paths. Nothing in `workers/workflows/assessments/provision-repository.ts` changes, and no file is committed to the assessment repository.

### 4. The endpoint

`POST /api/harness/hooks/claude-code` in `server/routes/harness.ts`, behind `harnessAuth`:

- `bodyLimit` at 8 MiB. A `Read` of a large file arrives whole in `tool_output`, and an http hook cannot truncate on the client. The mapper truncates to the transcript cap, so a 413 would lose the whole event to save nothing.
- The 600-per-minute limiter from 01, keyed by assessment id.
- `zValidator("json", claudeHookEventSchema)`: a discriminated union on `hook_event_name` for the seven events, each member `.loose()` so an added field never yields a 400. An unknown `hook_event_name` is a 200 no-op, because a newer Claude Code must never be told it did something wrong.
- Always responds `{}` with 200 once authenticated, before any rollup send. The route never blocks or steers the harness.
- Drops events carrying `agent_id`. Subagent activity is the daemon's `parent_tool_use_id` rule applied here; the parent turn's `Stop` still summarizes the work.
- Drops `tool_output` (keeps the tool detail) when the tool is `Read` and the path matches `HARNESS_SENSITIVE_FILE_PATTERNS` in `src/lib/constants/harness.ts`: `.env*`, `*.pem`, `id_*`, `*.key`. Redaction catches token shapes; this catches whole files whose only content is secrets.

### 5. Server-side mapping

A pure helper, `src/lib/helpers/harness/map-claude-hook-event.ts`, turns one hook payload into `{ sessionEvents, transcriptEntries, sessionPatch }`. It lives in `src/lib` so doc 03's CLI bundles the same code. The service `src/server/services/harness/ingest-claude-hook-event.ts` then, inside one transaction:

1. Takes the per-session advisory lock from 01 and calls `ensureHarnessAgentSession`.
2. Inserts the session events with the ids from §6, through `recordSessionEvents` with the harness emitter.
3. If at least one event was inserted (not a duplicate), reads `max(ordinal)` for the session, assigns `max + 1 …` to the transcript entries, and writes them through `recordAgentTranscript`. Duplicate hooks therefore never write duplicate transcript rows, without a new column.
4. Calls `recordWorkbenchPrompts`.
5. After commit, calls `sendWorkbenchMetricsRollup`, after the HTTP response has been sent.

| Hook | Session events | Transcript rows |
|---|---|---|
| `SessionStart` | `agent_session_started { provider: claude_code, resumed: source === "resume" }`; `compact` emits nothing | — |
| `UserPromptSubmit` | `prompt_submitted { text, textTruncated, charCount, wordCount, composeMs: 0, pastedCharCount: 0 }` | `user` / `user_prompt { text }`, the identical string from `toStoredPromptText` |
| `PostToolUse` | `agent_tool_used { toolName, toolKind, path, durationMs: 0, isError: false }` | `assistant` / `tool_use { toolUseId, toolName, toolKind, detail }` then `tool` / `tool_result { output, isError: false, durationMs: 0 }` |
| `PostToolUseFailure` | same with `isError: true` | same, `output = error`, `isError: true` |
| `Stop` | `agent_turn_completed { durationMs, msToFirstToken: null, inputTokens: 0, outputTokens: 0, reportedCostNanoUsd: null, toolUseCount }` | `assistant` / `assistant_text { text: last_assistant_message, isPartial: false }` then `system` / `turn_result { outcome: completed, providerSessionId: session_id, … }` |
| `StopFailure` | `agent_turn_failed { errorKind, durationMs }` with `rate_limit → RateLimited`, the credential family (`authentication_failed`, `oauth_org_not_allowed`, `account_on_hold`, `billing_error`, `cloud_credential_error`) `→ CredentialInvalid`, else `ExecutionError` | `system` / `turn_result { outcome: failed }` |
| `SessionEnd` | `agent_session_closed { turnCount }` | — ; session status becomes `closed` |

`durationMs` on `Stop` is `receivedAt` minus the `receivedAt` of the `prompt_submitted` event with the same `prompt_id`, which the service reads back from the table; `toolUseCount` is the count of `agent_tool_used` rows with that `prompt_id` in their payload. A `Stop` with no `prompt_id` (older client, or a stop before any prompt) records `durationMs: 0` and `toolUseCount: 0`.

Session lifecycle: `startup`, `clear` and `fork` each carry a new `session_id`, so each is a new session row. `resume` maps to the existing row and sets `resumed: true`; 01's `ensureHarnessAgentSession` reopens a closed row to `idle` before the rows land. `compact` is the same session and emits nothing.

Tool detail: `sandbox-daemon/agent/classify-claude-tool.ts` moves to `src/lib/helpers/workbench/classify-claude-tool.ts`, beside the `truncate-tool-output.ts` helper it already imports from there; the daemon bundles `src/lib`, so it keeps working from the new path and the colocated test moves to `tests/unit/workbench/`. `path` is `tool_input.file_path` made relative to `cwd` by `src/lib/helpers/harness/to-cwd-relative-path.ts`, or null when the file is outside the working directory; `worktreeRelativePathSchema` rejects leading slashes and `..`, and hooks report absolute paths. Claude Code runs tools in parallel, so ordinals reflect arrival order rather than tool order; accepted. No `PreToolUse` hook is installed: `durationMs` is 0 on tool rows and the `tool_use` row is written at result time, since nothing in `compute-workbench-metrics.ts` reads tool duration today.

Timestamps: hooks carry none, so `occurredAt` and `receivedAt` are both the server's clock at arrival and skew correction is a no-op. The prompt event and its transcript row share one timestamp in one transaction.

Redaction: `redactSecrets` runs on `prompt`, `last_assistant_message`, every tool detail string and the tool output, at the edge before any write. This is a deliberate deviation from the on-device posture of the workbench series, stated in the V3 copy; doc 03 restores it.

### 6. Event ids and idempotency

Dedup is the existing `(assessment_id, client_event_id)` unique index. Ids are deterministic only where the hook carries a natural key, so a redelivered hook collides with itself and nothing else:

| Hook | Key | Id |
|---|---|---|
| `PostToolUse`, `PostToolUseFailure` | `tool_use_id` | `uuidv5(HARNESS_EVENT_NAMESPACE, session_id + "|" + hook_event_name + "|" + tool_use_id)` |
| `UserPromptSubmit`, `Stop`, `StopFailure` | `prompt_id` | same, with `prompt_id` |
| `SessionStart`, `SessionEnd`, any hook missing its key | — | random v4 |

The helper is `src/lib/helpers/harness/to-harness-client-event-id.ts` (Web Crypto, so doc 03's CLI can import it); the namespace is a fixed constant in `src/lib/constants/harness.ts`. A hook without its key is never rejected: rejection is silent loss the candidate cannot see, and a duplicate lifecycle event costs one extra row. Transcript rows piggyback on event dedup as described in §5.

### 7. What is and is not captured

Feeds doc 06's coverage note.

- Captured: prompts and their timing; the final assistant text per turn; every tool call with its input and output; session start, resume and end; commits and pushes through the existing GitHub App webhooks.
- Not captured: token usage and cost (hooks have none; doc 03 reads them from the transcript, and OpenTelemetry export is a possible later channel); intermediate assistant texts within a turn (doc 03); keystrokes, manual edits, terminal commands and diff reading (doc 04).

### 8. Failure and abuse

- Our outage: events are lost silently and the turn continues after at most the hook timeout. Accepted at MEDIUM integrity; doc 03 adds a spool.
- Replay or tamper: dedup on ids, token bound to one assessment, signature over the payload.
- Unbounded sessions: the 50-session cap from 01, accepted-with-rejections rather than 4xx.
- Oversized bodies: the 8 MiB limit, then truncation to the transcript cap.
- Hooks removed by the candidate: the recruiter's coverage note shows the gap in activity; nothing pretends otherwise.
- A user-level `allowedHttpHookUrls` in `~/.claude/settings.json` that does not include our URL silently disables the hook. The connect card therefore shows "waiting for the first event" until a `SessionStart` arrives, then "connected", so the candidate can tell within one `claude` launch that capture is not working, and the setup output says which key to check.

Lost `Stop` from an outage mid-turn: `deriveSessionStatus` in `record-agent-transcript.ts` reads the highest-ordinal row, so the session shows `running` until the next hook lands. Optional mitigation: a small cron that marks harness sessions with no rows for 30 minutes as `idle`, registered like `workers/workflows/workbench/pause-idle-sandboxes.ts`, with its own `HARNESS_SESSION_IDLE_SWEEP_CRON` constant.

## Schema changes

None.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/enums/harness.ts` | `ClaudeHookEventName`, `ClaudeSessionStartSource`, `ClaudeStopFailureKind`, `HarnessHookTransport` |
| `src/lib/constants/harness.ts` | Hook timeouts, `HARNESS_EVENT_NAMESPACE`, `HARNESS_SENSITIVE_FILE_PATTERNS`, hook body limit |
| `src/lib/schemas.ts` | `claudeHookEventSchema` union, `claudeHookSetupQuerySchema`, `harnessSetupExchangeSchema` |
| `src/lib/helpers/harness/map-claude-hook-event.ts` | **new** — pure mapper |
| `src/lib/helpers/harness/to-harness-client-event-id.ts` | **new** |
| `src/lib/helpers/harness/to-cwd-relative-path.ts` | **new** |
| `src/lib/helpers/workbench/classify-claude-tool.ts` | Moved from `sandbox-daemon/agent/` |
| `sandbox-daemon/agent/map-claude-message.ts` and neighbours | Import the moved helpers from `@/lib` |
| `src/server/services/harness/ingest-claude-hook-event.ts` | **new** |
| `server/routes/harness.ts` | `POST /hooks/claude-code`, `GET /setup/claude-code`, `POST /setup/exchange` |
| `server/lib/helpers/harness/render-claude-setup-script.ts` | **new** |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section.tsx` | `OwnHarnessSection` (its own file, not `assessment-progress.tsx`) shows the one-liner, the manual paste-block fallback, and the waiting/connected state |
| `workers/workflows/harness/sweep-idle-sessions.ts`, `workers/workflows/functions.ts` | Optional idle sweep |
| `tests/unit/harness/claude-hook-fixtures.ts`, `map-claude-hook-event.test.ts`, `to-harness-client-event-id.test.ts`, `to-cwd-relative-path.test.ts` | **new** |
| `tests/unit/workbench/classify-claude-tool.test.ts` | Moved from the daemon package |

## Key decisions

- Raw hook JSON is posted and mapped on the server. The candidate's machine runs no code of ours.
- http hooks first, with small explicit timeouts, and the command-plus-curl transport specified and selectable so the default can flip on measurement without a redesign.
- A short-lived setup token in the URL, exchanged for the push token, so the credential never lands in shell history.
- The setup script never overwrites a candidate's existing local settings.
- Deterministic ids only where a natural key exists; nothing is ever rejected for lacking one.
- Subagent events are dropped, matching the daemon.

## Rejected alternatives

- Reading the transcript JSONL instead of hooks: documented as unstable and internal; needs code on the candidate's machine. Doc 03 reads it only as best-effort enrichment.
- Committing `.claude/settings.json` into the assessment repository: it would carry a token and appear in the candidate's diff.
- `PreToolUse` hooks for tool durations: doubles the request count for a field nothing reads.
- Rejecting hooks without `prompt_id`: silent loss for older clients.
- A per-hook `SessionEnd` timeout longer than 2 seconds: it would hold the terminal open on exit during an outage.

## Verification

1. Re-verify §1 against the current docs and capture fixtures with the recipe. Record the Claude Code version in the fixtures file.
2. `bun run check` passes, including `daemon:check` after the helper move.
3. Vitest: one mapper test per hook event against the fixtures; subagent drop; missing `prompt_id`; oversized `tool_output` truncated to the cap; non-string `tool_output` stringified; sensitive `Read` output dropped; id determinism for keyed hooks and randomness for unkeyed; cwd-relative paths including a file outside `cwd`; redaction applied so the event text and transcript text are byte-equal, then `pairPromptsToTranscript` pairs them.
4. Manual, with the user's running stack: run the one-liner in a fresh clone, start `claude`, send one prompt that triggers an `Edit` and a `Bash` call, exit. Confirm the session row, the events, the transcript ordinals, the rollup, a pending prompt, and the recruiter transcript viewer. Stop the Hono server mid-session and confirm the turn continues after at most 3 seconds and the session is marked idle by the sweep if it was shipped.

## Open questions

- ~~Whether `tool_output` or `tool_response` is the live field name~~ — resolved: `tool_output` is live (2.0.x); the schema keeps `tool_response` as an accepted alias and the mapper falls back to it.
- Whether to fingerprint Copilot traffic arriving through the same settings file; carried to doc 05.
- Whether the idle sweep is worth shipping in this PR or waiting for evidence of stuck sessions.
