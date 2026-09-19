# 03 — Capture CLI

## Goal

An optional local program, `bunx @recruit-me/harness connect <token>`, for candidates who want what zero-install hooks cannot give them: an offline spool so our outage loses nothing, on-device redaction so secrets never leave the machine, and token usage and intermediate assistant texts read from the Claude Code transcript. It hosts the same hooks, posts to the same endpoint shape, and reuses the mapper from doc 02 unchanged.

## Depends on

- 01 (`POST /api/harness/telemetry`, push token, `ensureHarnessAgentSession`, `toStoredPromptText`).
- 02 (`map-claude-hook-event.ts`, `to-harness-client-event-id.ts`, `classify-claude-tool.ts` in `src/lib`).
- Existing: `sandbox-daemon/` as the packaging precedent (`package.json`, `tsconfig.json`, `bun test`, `sandbox-daemon/e2b/build-daemon.ts` for `Bun.build`), `scripts/check.sh` Phase 1 and the `daemon:check` root script, `src/lib/helpers/workbench/create-telemetry-queue.ts`, `reduce-telemetry-queue.ts`, `classify-telemetry-response.ts`.

---

### 1. Package layout

`harness-cli/` at the repository root, a second unlinked Bun package beside `sandbox-daemon/`: its own `package.json` (`@recruit-me/harness`, scripts `start`, `test`, `typecheck`, `build`), `bun.lock`, `tsconfig.json` with the `@/*` alias into `../src`, tests in `harness-cli/__tests__/`. It bundles `src/lib` exactly as the daemon does, which is why the mapper, the id helper, the redaction helper and the queue reducer live in `src/lib` and not in `src/server`. A root script `harness:check` (`cd harness-cli && bun install --frozen-lockfile && bunx tsc --noEmit && bun test && bun run build.ts`) is added to `package.json` and to the Phase 1 list in `scripts/check.sh` beside `daemon:check`, so a `src/lib` change that drags in a `node:`-only import fails in `bun run check` rather than on a candidate's machine.

### 2. Commands

- `connect <push token> [--api <origin>] [--transport=command]`: writes the seven hooks from doc 02 as `command` hooks whose command is `bunx @recruit-me/harness hook`, with `async: true` and a 10-second timeout, into `.claude/settings.local.json`, refusing to overwrite an existing file exactly as the setup script does. Stores the token and origin in `$XDG_CONFIG_HOME/recruit-me/<assessmentId>.json` (mode 0600) rather than in the hook file. Appends the hook file to `.git/info/exclude`.
- `hook`: reads one hook payload from stdin, maps it with `mapClaudeHookEvent`, redacts on-device, appends the resulting events and transcript entries to the spool, and attempts a flush. Exits 0 always; it must never fail the harness.
- `status`: prints the assessment, spool depth, last successful flush, and last server response.
- `disconnect`: removes the hook file and the stored token, and flushes the spool one last time.

### 3. Spool and flush

The spool is an append-only JSONL file at `$XDG_STATE_HOME/recruit-me/<assessmentId>/spool.jsonl`, one line per mapped event or transcript entry, each carrying its `clientEventId` (from doc 02's helper, with a random v4 for unkeyed hooks assigned once at write time so a re-flush never changes ids) and, for transcript entries, a per-session ordinal the CLI assigns from a counter file under the same directory. Server-side, `/api/harness/telemetry` accepts harness-assigned ordinals exactly as it accepts the daemon's.

Flushing takes the first `WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS` lines under an advisory file lock, posts them as one `harnessTelemetryBatchSchema` body with a `sessions` entry per distinct session id, and on a 200 truncates the spool past them. The retry and give-up policy is the daemon's, through `reduceTelemetryQueue` and `classifyTelemetryResponse`: a 401 (window closed or token expired) drops the batch and writes a `status`-visible reason; a 5xx or a network error leaves the spool intact for the next hook to retry. A flush is attempted from every `hook` invocation and from `status`, so a candidate who goes offline for an hour catches up on their next prompt.

### 4. Transcript enrichment on `Stop`

Best effort, wrapped so any failure degrades to the doc 02 shape: on `Stop`, the CLI reads `transcript_path` (respecting `CLAUDE_CONFIG_DIR`), finds the entries for the current `prompt_id` (or the tail since the last `Stop` when there is no `prompt_id`), and adds the `usage` fields to `agent_turn_completed` (`inputTokens`, `outputTokens`, `reportedCostNanoUsd` when present) and one `assistant_text` transcript row per intermediate assistant message with `isPartial: true`. The JSONL is documented as unstable, so the parser is defensive: unknown lines are skipped, and a parse error yields the unenriched shape with a `system_note` transcript row saying enrichment was unavailable, so the recruiter's transcript viewer can say "final reply only" honestly (doc 06).

### 5. On-device redaction

`redactSecrets` runs in the `hook` command before the spool is written, so the spool on disk and the wire both carry redacted text. This restores the workbench series' posture for candidates who choose the CLI; doc 02's edge redaction still runs on the server and is idempotent over already-redacted text. The connect card can say "secrets are removed on your machine" only when the CLI is the transport, so each batch's `sessions` entries carry `redactedOnDevice: true`. A boolean column is not worth a migration, so the server records the fact as one `system_note` transcript row per session the first time it sees it, and doc 06 reads it from there.

### 6. Windows

Claude Code's `command` hooks run through a shell; on Windows the hook command must be a form `cmd` or PowerShell can run. `bunx @recruit-me/harness hook` works in both. The setup path from doc 02 (`curl | sh`) does not, so the CLI is also the Windows install story: the dashboard shows `bunx @recruit-me/harness connect <token>` as the alternative under the one-liner.

## Schema changes

None.

## Files added / changed

| File | Change |
|---|---|
| `harness-cli/package.json`, `bun.lock`, `tsconfig.json`, `build.ts` | **new** — package skeleton mirroring `sandbox-daemon/` |
| `harness-cli/main.ts` | **new** — command dispatch |
| `harness-cli/commands/connect.ts`, `hook.ts`, `status.ts`, `disconnect.ts` | **new** |
| `harness-cli/spool/append-spool.ts`, `flush-spool.ts`, `lock-spool.ts` | **new** |
| `harness-cli/transcript/read-turn-enrichment.ts` | **new** — defensive JSONL reader |
| `harness-cli/__tests__/*.test.ts` | **new** |
| `package.json` | `harness:check` script |
| `scripts/check.sh` | `harness` added to Phase 1 |
| `src/lib/schemas.ts` | `redactedOnDevice` on the batch's session entries |
| `src/server/services/workbench/ingest-telemetry-batch.ts` | Accepts harness-assigned ordinals for the harness emitter |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress.tsx` | CLI alternative under the one-liner |

## Key decisions

- The CLI hosts hooks; it does not tail the transcript as its primary source. Hooks are the supported surface; the transcript is enrichment only.
- The spool is the unit of durability, not a background daemon. Every hook invocation flushes, so there is no long-running process to crash or to explain.
- Ordinals are assigned on the device only in this transport, because only here does one process see the events in order.
- The token lives in the user's config directory, not in the hook file.

## Rejected alternatives

- A resident daemon with a local HTTP endpoint the http hooks post to: two processes to install, and a port to explain.
- A Node package: the repository is Bun-only and the daemon already proves the bundling path.
- Tailing the transcript instead of hosting hooks: unstable format as the sole source of truth.

## Verification

1. `bun run check` passes, including the new `harness:check`.
2. `bun test` in `harness-cli/`: spool append and flush with a mocked fetch (success truncates; 5xx keeps; 401 drops with reason); id stability across two flushes of the same line; ordinal continuity across processes; enrichment against a recorded transcript fixture and against a corrupted one; redaction before the spool write.
3. Manual, with the user's running stack: connect in a fresh clone, run a turn, stop the Hono server, run a second turn, restart the server, run a third turn, and confirm all three land with `duplicateCount: 0` and the second turn's rows carry their original ids. Confirm `inputTokens` and `outputTokens` are non-zero on `agent_turn_completed`.

## Open questions

- npm scope and publishing versus `bunx github:Aakash-Kots/recruit-me#harness-cli`. Publishing is the better candidate experience and the larger maintenance surface.
- Whether the `redactedOnDevice` fact deserves a column on `assessment_agent_session` once it is read by more than the coverage note.
