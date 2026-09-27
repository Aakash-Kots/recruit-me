# B5 — harness-cli capture

PR title: `fix(harness): keep committed-capture agent data off /telemetry` (Part 1). Part 2 is `refactor(harness): retire harness-cli capture` under Option A, or `fix(harness): bring harness-cli capture up to the hook route` under Option B.

Part of [README](README.md) · Track: Bugs · Parallel-safe with: P1, P2, P4, B1, B3, B4. Sequence Part 1 with P3 (both edit `server/routes/harness.ts`). Sequence Part 2 with B2 (B2 edits `harness-cli/commands/hook.ts`, which Option A deletes).

## Context

`harness-cli/` (`@recruit-me/cli`) was own-harness PR 03's capture path. It installs command hooks in a clone, maps each Claude Code hook **on the candidate's machine**, spools the mapped events and pushes them to `/api/harness/telemetry` with a Push token. Everything else has moved on without it:
- 08a moved Claude Code capture into committed settings with a Repo token.
- 08b added sub-agents and the full hook set (V5).
- 08c added the edit ledger (V6).
- 08d added working-tree snapshots (V7).

Each of those lives on the hook route, `/hooks/claude-code`, and none of it reaches the CLI.

**It has never shipped.**
- `npm view @recruit-me/cli` returns 404.
- There are no `cli-v*` tags, so `.github/workflows/publish-cli.yml` has never run.
- So the dashboard's `npx @recruit-me/cli connect …` line and every installed `npx -y @recruit-me/cli hook` command fail today.
- No candidate has CLI-captured data.

**It can still double-capture once published.** `connect` never asks the server anything. On a committed-capture repo it installs `.claude/settings.local.json` hooks alongside the committed `.claude/settings.json`. Claude Code runs both, so every turn arrives twice: once on the hook route under the Repo token, and once on `/telemetry` under the Push token.

The hook route already drops Push-token deliveries on committed repos (`server/routes/harness.ts:173-177`), and `/setup/exchange` refuses the one-liner with `HarnessCaptureCommittedError` (409). `/telemetry` has no such guard (`server/routes/harness.ts:94-125`). That gap is a data-integrity bug whichever option is chosen, and Part 1 closes it.

### The claims, verified on HEAD

| # | Claim | Verdict | Where |
|---|---|---|---|
| 1 | The hook maps with a hard-coded V3 disclosure | **True** | `harness-cli/commands/hook.ts:168-182`. The comment at 177 says "The CLI registers only the turn-lifecycle hooks a V3 disclosure covers." The token payload (`harnessPushTokenPayloadSchema`, `src/lib/schemas.ts:2078-2083`) and `/me` (`harnessIdentitySchema`, 3560–3569) carry no disclosure version, so the CLI has no way to know the real one. |
| 2 | Sub-agent hooks are dropped | **True** (at 223, not ~230) | `harness-cli/commands/hook.ts:221-223`: `if (event.agent_id) return;`. The server has supported sub-agent sessions since 08b (`harnessSessionInputSchema` 3516–3531 carries `agentId`/`agentType`; `ingest-claude-hook-event.ts:349`). |
| 3 | The hook table is a hand copy that has drifted | **True** | `harness-cli/settings/write-hook-settings.ts:40-50` `EVENT_TIMEOUT_SECONDS` lists 7 events: SessionStart, UserPromptSubmit, PostToolUse, PostToolUseFailure, Stop, StopFailure and SessionEnd. It isn't derived from `HARNESS_CLAUDE_HOOK_EVENTS` (`src/lib/constants/harness.ts:73`), unlike the one-liner (`server/lib/helpers/harness/render-claude-setup-script.ts:35-48`) and committed settings (`render-committed-claude-settings.ts:64-66`). |
| 4 | `connect` doesn't check for committed capture | **True** | `harness-cli/commands/connect.ts:26-71` decodes the token unverified and goes straight to `writeConnection` → `writeInstalledAssessment` → `writeHookSettings`. The 08a doc promised "`connect` reads `/me` and refuses", but that was never built. |
| 5 | `status` doesn't show the last push | **True, and worse** | `readStatus` (`harness-cli/runtime/status.ts:27-44`) has no caller. `runStatus` prints the fresh `flushSpool` result. `flushSpool` (`harness-cli/spool/flush-spool.ts:101-190`) starts from an all-null record and **always** calls `writeStatus` at 188, even with an empty spool. So `status` prints "never / no response" and **overwrites** the persisted `status.json` with it. `disconnect` does the same. |
| 6 | The install marker isn't git-excluded | **True** | `installMarkerRelativePath` (`harness-cli/settings/install-marker.ts:49-51`) has no caller. `.claude/recruit-me-harness.json` shows up in `git status` and can be committed. |
| 7 | `connect` crashes in a git worktree | **True** | `gitExclude` (`harness-cli/settings/write-hook-settings.ts:91-100`) checks `pathExists(".git")`, which is true for a worktree's `.git` **file**. `mkdir(".git/info", { recursive: true })` then throws `ENOTDIR` (reproduced with node). The settings file was already written at 122, so `connect` exits non-zero after the connection, marker and hooks are all installed. The one-liner uses `[ -d .git ]` (`render-claude-setup-script.ts:101-104`) and skips cleanly. |

## Depends on

- **Part 1:** P3 if it lands first. P3 adds `acceptedAt` to the `/telemetry` emitter in the same route file. Otherwise nothing.
- **Part 2:** D5. If Option A is chosen and B2 hasn't landed, B2 drops its `harness-cli/commands/hook.ts` row.

## Current code (read before coding)

- **`server/routes/harness.ts`:**
  - `/telemetry` (94–125): auth → body limit → rate limit → `harnessTelemetryBatchSchema` → `partitionSessionEvents` → `ingestTelemetryBatch({ emitter, events, transcript, sessions, … })`.
  - The hook route (146–193) with the committed/Push guard at 173–177.
  - The snapshot route (194–234) accepts Repo tokens only.
- **`src/lib/types/harness.ts:72-80` `AuthenticatedHarness`** carries `purpose` (Push | Repo) and `isCaptureCommitted`. `authenticate-harness.ts:89` sets it as `captureSettingsSha !== null`.
- **`src/lib/schemas.ts:3537-3548` `harnessTelemetryBatchSchema`:** `{ sentAt, events: unknown[], transcript = [], sessions = [] }`.
- **The extension posts to `/telemetry` with a Push token as well** (`vscode-extension/extension.ts:136-161`). It always sends `transcript: []` and `sessions: []`, and every emitter sets `agentSessionId: null`. The dashboard shows the extension on committed repos too, so **a guard that drops every committed Push batch would silently kill extension telemetry.**
- **Every CLI event names an agent session.** `mapClaudeHookEvent`'s `agentSessionId` is a required `string` (`src/lib/helpers/harness/map-claude-hook-event.ts:52,71`), and every event it returns carries it.
- **`src/server/services/workbench/ingest-telemetry-batch.ts`** (192 lines):
  - sessions → `ensureHarnessAgentSession` (137–149);
  - `remapEventSession` resolves the CLI's worktree placeholder (59–74);
  - `recordRedactedOnDeviceNotes` (175–179).
- **Hook-path features `/telemetry` lacks** (`src/server/services/harness/ingest-claude-hook-event.ts`):
  - `updateSessionSettings` (223, 357);
  - sub-agent session patches (349);
  - the V6 edit ledger via `mapClaudeEditHook` / `recordCodeEdit` (362–364);
  - compaction duration (381);
  - `rejectPendingCodeEdits` (446);
  - V7 snapshots, which are Repo-only, on their own route.
- **What the CLI alone provides:**
  - Stop-turn enrichment (token usage and intermediate replies) from the local transcript (`harness-cli/commands/hook.ts:228-235`, `transcript/`);
  - an offline spool;
  - on-device redaction.

  The hook route can't read `transcript_path`, so the mapper leaves a Stop's token fields at zero (`harness-cli/transcript/enrich-stop-mapping.ts:39-40`). No shipped path has token usage today.
- **Dashboard:** `src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section.tsx`. `toCliCommand` (113–117) is shown at 193–196 as "Or, with the CLI (Windows, offline spooling, on-device redaction)", inside the non-committed `ConnectionInstructions` only.
- **Candidate CLI series:** 01 and 02 are built; 03 (login) and 04 (submit) are not. `docs/plans/candidate-cli/04-submit-command.md` reuses the capture code in several places:
  - its reuse list (24–29): `runDisconnect`, `flushSpool`, `withSpoolLock`, `readConnection`, `readInstalledAssessment`, `runStatus`;
  - §2 step 2 (68), which resolves the assessment from the marker;
  - §5 step 1 (118), which flushes;
  - §5 step 3 (120), the teardown and `disconnectAssessment` split;
  - §6 (134), `status` keeping its local spool output.

## Change

### Part 1 — the `/telemetry` committed-capture guard (ship first, either option)

Once capture is committed, the hook route under the Repo token is the only Claude channel. `/telemetry` keeps the extension's human-behaviour events and drops everything agent-shaped from a Push token.

**New `src/lib/helpers/harness/strip-committed-agent-channel.ts`:**

```ts
// Committed capture makes the repo token the one Claude channel, so a Push-token
// batch keeps only human-behaviour events; the extension sends nothing else.
/** Drop agent sessions, transcript rows and agent-session events from a committed-capture push. */
export function stripCommittedAgentChannel(
  batch: HarnessTelemetryPayload,
): StrippedHarnessTelemetryPayload
```

- **`HarnessTelemetryPayload`** (new, `src/lib/types/harness.ts`) is `{ events: SessionEventInput[]; transcript: AgentTranscriptEntryInput[]; sessions: HarnessSessionInput[] }`.
- **`StrippedHarnessTelemetryPayload`** is the same shape plus `strippedCount: number`.
- **The helper** returns `sessions: []`, `transcript: []`, the events with `agentSessionId === null`, and `strippedCount` = the events removed.

**Route (`server/routes/harness.ts` `/telemetry`):** after `partitionSessionEvents`, it reads `{ purpose, isCaptureCommitted }` from `c.get("harness")`.
- **When `isCaptureCommitted && purpose === HarnessTokenPurpose.Push`,** it ingests the stripped payload and passes `preRejectedCount: rejectedCount + strippedCount`.
- **Otherwise** it ingests the batch unchanged.
- **Comment,** mirroring 173–177: "Once capture is committed the repo token is the one Claude channel; a CLI push would record every turn twice, so only human-behaviour events survive."
- **It always replies 200 with the ingest result.** A CLI then sees `Accepted` and drains its spool instead of retrying forever.
- **Repo tokens pass unchanged.** Only committed settings hold one, and they never post to `/telemetry`.

### Part 2 — D5

#### Option A — retire harness-cli capture (recommended)

Delete the capture half of the package. The package itself stays: `@recruit-me/cli` is the home of `login` and `submit` (candidate-cli 03/04).

**Deleted:**

| Path | What |
|---|---|
| `harness-cli/commands/connect.ts`, `hook.ts`, `disconnect.ts`, `status.ts` | all four commands; 04 re-adds a server-only `status` |
| `harness-cli/settings/` | `write-hook-settings.ts`, `install-marker.ts` |
| `harness-cli/spool/` | `flush-spool.ts`, `lock-spool.ts`, `spool-file.ts` |
| `harness-cli/session/session-state.ts` | per-session counters |
| `harness-cli/transcript/` | `enrich-stop-mapping.ts`, `read-turn-enrichment.ts` |
| `harness-cli/runtime/connection.ts`, `status.ts`, `read-stdin.ts` | push-token store, flush status, hook stdin |
| `harness-cli/__tests__/hook.test.ts`, `enrichment.test.ts`, `spool.test.ts` | their tests |

- **Kept for 03:** `runtime/origins.ts`, `runtime/paths.ts`, `runtime/read-text-file.ts`, and `origins.test.ts` / `read-text-file.test.ts`. Their only callers are deleted above. So Part 2A **lands in the same stack as candidate-cli 03**, which gives them live callers (`resolveApiOrigin`, credentials next to `paths.ts`). If 03 isn't scheduled, delete them too, per the no-dead-code rule, and 03 restores them from history.
- **`harness-cli/main.ts`** loses the four `HarnessCommand` cases. Until 03 lands it answers `--version` and prints usage. `harness:check` (`package.json:19`) still passes, since it runs `node dist/recruit-me.js --version`.
- **`harness-cli/README.md`:** delete "Commands" rows for connect/status/disconnect, "What capture sends" and "Local state". Keep Install, `--version` and Releasing.
- **Dashboard:** delete `toCliCommand` (113–117), its comment, and the `CopyableCommand` at 193–196 in `own-harness-section.tsx`. The one-liner and the manual hook config remain as the non-committed paths.

**Candidate CLI doc amendments** (docs only, same PR):
- **04 reuse list (24–29):** drop everything but `readInstalledAssessment`, and drop that too.
- **04 §2 (68):** delete resolution step 2 (the marker). Flag, then remote match, is enough.
- **04 §5:** delete step 1 (the flush) and step 3 (the teardown and the `disconnectAssessment` split). The success line loses "Capture is disconnected."
- **04 §6 (134):** `status` is server-only.
- **02 (37)** describes the `npx -y … hook` command, which is historical. Add a one-line note pointing here.

**npm deprecation:** none needed. Nothing was published (404, no tags). If a capture build *were* on the registry, the step would be `npm deprecate @recruit-me/cli@"<=0.1.0" "Capture moved to committed settings; upgrade for login/submit."` The first publish becomes the 03/04 build.

**Server routes and tokens:** nothing dies. `/telemetry`, `/me`, Push tokens and `/setup/exchange` all serve the extension and the one-liner.

**Server code left inert, and kept:**
- `harnessSessionInputSchema.redactedOnDevice` (`src/lib/schemas.ts:3522-3524`);
- `recordRedactedOnDeviceNotes` (`src/server/services/harness/record-redacted-on-device-notes.ts`);
- `AgentSystemNoteKind.RedactedOnDevice` / `AgentSystemNoteViewKind.RedactedOnDevice` (`src/lib/enums/workbench.ts:404,470`), rendered by `to-system-note-view.ts:29`, `agent-message-list.tsx:104` and `to-prompt-score-transcript-text.ts:35`;
- the placeholder branch of `remapEventSession`.

The note kind is a `pgEnum` value, so removing it needs a migration. See D-B5-4.

**What A loses, and why that's acceptable:**
- **Stop-turn enrichment** (token usage, intermediate replies). No shipped path has it, so nothing regresses. The right home is the committed channel, as a command hook that reads `transcript_path` locally (as the V7 snapshot script already does), not a second installer. See D-B5-5.
- **The offline spool.** HTTP hooks drop a turn when the server is down. That is already true for every committed-capture candidate.
- **On-device redaction.** The server already redacts on ingest: `mapClaudeHookEvent` runs `redactSecrets` and `toStoredPromptText` (`src/lib/helpers/harness/map-claude-hook-event.ts:89-93`). On-device redaction of tool input would break the V6 edit ledger anyway.
- **Windows.** Native Windows Claude Code runs hooks through Git Bash, so the committed settings' curl commands and the one-liner have a shell. This is unverified on Windows hardware.

#### Option B — fix harness-cli capture

B needs everything below, plus a first npm publish. Reaching hook-route parity from local mapping would mean growing `/telemetry` to carry settings, sub-agent patches, edit-ledger rows and compaction timing. So B **stops mapping locally**: `hook` spools the raw hook JSON and forwards each one to `/hooks/claude-code` with the Push token. The server then owns disclosure gating, sub-agents, V5/V6 and the committed guard.

1. **Hook registration from `HARNESS_CLAUDE_HOOK_EVENTS`.**
   - `buildClaudeCaptureSettings` (`src/lib/helpers/harness/build-claude-capture-settings.ts:71-98`) takes a discriminated `handler` in place of `transport` / `hookUrl` / `bearerToken`:

     ```ts
     type ClaudeCaptureHandler =
       | { kind: ClaudeCaptureHandlerKind.Remote; transport: HarnessHookTransport; hookUrl: string; bearerToken: string }
       | { kind: ClaudeCaptureHandlerKind.LocalCommand; command: string };
     ```

     `LocalCommand` emits `{ type: "command", command, async: true, timeout: registration.timeoutSeconds }` for every registration, `commandOnly` or not.
   - The new enum goes in `src/lib/enums/harness.ts`.
   - The one-liner and committed callers pass `Remote`.
   - `write-hook-settings.ts` deletes `EVENT_TIMEOUT_SECONDS` and `buildCommandSettings`. It calls the builder with `HARNESS_CLAUDE_HOOK_EVENTS.filter((r) => r.sinceDisclosureVersion <= disclosureVersion)`.
2. **Disclosure version.**
   - `harnessIdentitySchema` (`src/lib/schemas.ts:3560-3569`) and `loadHarnessIdentity` gain `disclosureVersion` and `isCaptureCommitted`.
   - `connect` calls `/me` before writing anything and stores `disclosureVersion` in the connection record.
   - The hard-coded V3 (`hook.ts:176-177`) disappears with local mapping.
   - An older disclosure registers fewer hooks. The server's `shouldIngestClaudeHookEvent` stays the authority.
3. **Committed-capture guard.**
   - Server: Part 1, plus the hook route's existing 173–177 guard, which now covers the CLI's forwarded hooks too.
   - Client: `connect` refuses with the 409 copy used by `/setup/exchange` if `/me` reports `isCaptureCommitted`, or if `<cwd>/.claude/settings.json` parses with `$comment === HARNESS_COMMITTED_SETTINGS_MARKER` (`src/lib/constants/harness.ts:233`, `HARNESS_COMMITTED_SETTINGS_PATH` at 242). It exits 1 having written nothing.
4. **Sub-agents.** Delete `hook.ts:221-223`. The server's sub-agent handling applies once hooks are forwarded raw.
5. **Status.**
   - `flushSpool` calls `writeStatus` only when it attempted a post or dropped the spool.
   - `runStatus` prints `readStatus` when nothing was flushed.
   - The same fix makes `disconnect` stop clobbering status.
6. **Install marker.** `writeHookSettings` git-excludes `installMarkerRelativePath()` alongside the settings file.
7. **Worktrees.**
   - `gitExclude` resolves the exclude file with `git rev-parse --git-path info/exclude` (`execFile`, 2 s timeout, cwd). That works for plain clones, worktrees and submodules.
   - If git is missing, it skips.
   - It runs **before** `writeFile`, so a failure leaves nothing half-installed.
8. **Enrichment.** Stop-turn token usage needs a new optional body field on the hook route: a recruit-me extension to `claudeHookEventSchema`, filled in by the CLI from the local transcript. That is a server contract change and should be decided on its own.
9. **Publish.** Tag `cli-v0.2.0` and run the first manual publish (candidate-cli 02).

Cost: roughly 15 CLI files, 4 shared helpers or schemas, 2 server files and a publish. The result is a second installer for the same hooks committed settings already install, used only on non-committed assessments. The one-liner covers those today.

### Recommendation on D5

**Option A.** The CLI has zero users and was never published. Keeping it alive means rebuilding it as a raw-hook forwarder (Option B) that duplicates committed capture. The user's priority is Claude Code capture fidelity, and that is best served by putting effort into the one channel every provisioned repo already uses. Transcript enrichment is the only fidelity gain the CLI offers, and it belongs on the committed channel (D-B5-5).

## Schema changes

None in either part. Option A leaves the `redacted_on_device` note kind in place (D-B5-4).

## Files added / changed

**Part 1:**

| File | Change |
|---|---|
| `src/lib/helpers/harness/strip-committed-agent-channel.ts` | **new** |
| `src/lib/types/harness.ts` | `HarnessTelemetryPayload`, `StrippedHarnessTelemetryPayload` |
| `server/routes/harness.ts` | `/telemetry` applies the helper for committed + Push |
| `tests/unit/harness/strip-committed-agent-channel.test.ts` | **new** |

**Part 2, Option A:**

| File | Change |
|---|---|
| `harness-cli/commands/*`, `settings/`, `spool/`, `session/`, `transcript/`, `runtime/connection.ts`, `runtime/status.ts`, `runtime/read-stdin.ts` | **deleted** |
| `harness-cli/__tests__/hook.test.ts`, `enrichment.test.ts`, `spool.test.ts` | **deleted** |
| `harness-cli/main.ts` | drop the four commands |
| `harness-cli/README.md` | drop the capture sections |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section.tsx` | drop `toCliCommand` and its command row |
| `docs/plans/candidate-cli/04-submit-command.md`, `02-publishable-node-cli.md` | amendments above |

**Part 2, Option B:** `build-claude-capture-settings.ts` (and its two callers), `src/lib/enums/harness.ts`, `harnessIdentitySchema` + `load-harness-identity.ts`, `harness-cli/commands/{connect,hook,status}.ts`, `settings/write-hook-settings.ts`, `spool/flush-spool.ts`, `runtime/connection.ts`, and tests for each.

## Verification

1. **`tests/unit/harness/strip-committed-agent-channel.test.ts`** (Vitest):
   - "keeps human-behaviour events": `file_saved`, `diff_file_viewed` and `workbench_heartbeat` with `agentSessionId: null` survive, and `strippedCount` is 0;
   - "drops agent-session events": `prompt_submitted` with an `agentSessionId` is removed and counted;
   - "empties sessions and transcript" regardless of events;
   - "an extension-shaped batch is unchanged": empty sessions and transcript, all-null agent ids.
2. **`tests/unit/harness/authenticate-harness.test.ts`** is unchanged. It already pins `isCaptureCommitted`.
3. **Option A:**
   - `bun run harness:check` passes with the remaining tests.
   - `grep -rn "@recruit-me/cli connect\|runHook\|flushSpool" src server harness-cli` returns nothing.
4. **Option B:** new `harness-cli/__tests__` cases:
   - connect refuses on a committed marker;
   - `gitExclude` in a `git worktree add` directory;
   - status after an empty flush keeps the last result;
   - the local-command settings match `HARNESS_CLAUDE_HOOK_EVENTS` for V3/V5/V7;
   - plus a new `tests/unit/harness/build-claude-capture-settings.test.ts` for the `LocalCommand` handler.
5. **`bun run check`.**
6. **Manual (ask the user; agents never start servers):**
   - [ ] With the stack running, take a **committed** own-harness assessment. Copy its push token from a non-committed flow or the extension connect, then `curl -X POST …/api/harness/telemetry` a batch with one `prompt_submitted` (with an `agentSessionId`) and one `file_saved` (null). The response is 200 with `acceptedCount: 1, rejectedCount: 1`, and the org events page shows only the save.
   - [ ] On the same assessment, connect the VS Code extension and save a file. `file_saved` still arrives.
   - [ ] On a **non-committed** assessment, the one-liner still captures turns, so nothing changes there.
   - [ ] Option A: the non-committed own-harness section no longer shows the CLI command.

## Decisions

- **D5 / D-B5-1: retire or fix?** **Recommendation: A, retire.** It is unpublished with zero users. Parity needs a raw-hook rewrite that duplicates committed capture. The one-liner already serves non-committed repos.
- **D-B5-2: what should the guard do: drop the batch, or strip it?** Dropping every committed Push batch kills the extension, which uses the same token and route. **Recommendation: strip.** Keep events with `agentSessionId === null`, empty `sessions` and `transcript`, and reply 200 so a CLI drains rather than retries.
- **D-B5-3: should stripped events count as rejected?** **Recommendation:** yes, via `preRejectedCount`. The response then says what happened, and nothing is logged per event.
- **D-B5-4 (A): delete the inert `redactedOnDevice` path?** It needs a `pgEnum` migration and loses the render for any historical note. There are none, since the CLI never shipped, but the cost isn't worth it inside a bug fix. **Recommendation:** keep it now, and sweep it in the later harness restructure along with the `sessions`/`transcript` fields of `/telemetry`, which only the CLI ever sent.
- **D-B5-5: where should Stop-turn token enrichment live?** **Recommendation:** a follow-up on the committed channel, as a local command hook that reads `transcript_path`, like the V7 snapshot hook. Not the CLI.
- **D-B5-6 (A): when should Part 2 land?** **Recommendation:** with candidate-cli 03, so `origins`, `paths` and `read-text-file` keep live callers and 04's doc is amended before anyone builds on the capture code.
