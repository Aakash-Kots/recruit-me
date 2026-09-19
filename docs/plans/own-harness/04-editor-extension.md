# 04 — Editor extension

## Goal

An optional extension for VS Code-family editors (VS Code, Cursor, Windsurf) that supplies the human-behavior signal hooks cannot see: presence and idle time, manual saves, terminal commands, and time spent reading diffs. It posts to the same `/api/harness/telemetry` endpoint with the same token, and it captures no agent traffic; that comes from docs 02 and 05.

## Depends on

- 01 (`POST /api/harness/telemetry`, push token, harness source, `SESSION_EVENT_SOURCES_BY_KIND` as per-kind arrays, provenance-aware metrics).
- Existing: the browser emitter (`src/lib/helpers/workbench/create-telemetry-queue.ts`, `reduce-telemetry-queue.ts`, `classify-telemetry-response.ts`, `create-browser-telemetry-transport.ts`) whose queue semantics the extension reuses, `src/lib/helpers/workbench/compute-workbench-metrics.ts` for which kinds feed which metrics, `sandbox-daemon/` and doc 03's `harness-cli/` as sibling-package precedents.

---

### 1. Package layout

`packages/vscode-extension/`, a second unlinked Bun package with its own `package.json` (the extension manifest: `activationEvents`, `contributes.commands`, `engines.vscode`), `bun.lock`, `tsconfig.json` with the `@/*` alias into `../../src`, and a `build.ts` that bundles `extension.ts` with `Bun.build` targeting Node (VS Code's extension host) into `dist/`, then packs a VSIX with `vsce`. A root `extension:check` script and a Phase 1 entry in `scripts/check.sh` follow the `daemon:check` pattern. The extension bundles `src/lib` schemas and helpers, so the queue reducer, the event schemas and the redaction helper are shared code, not copies.

### 2. Connect

A command-palette entry, "Recruit-me: Connect assessment", prompts for the push token and the API origin (both shown on the candidate's dashboard), verifies them with a `GET /api/harness/me` that answers with the assessment id when the token is valid, and stores them in `SecretStorage`. A status-bar item shows connected, queued-event count, and last flush; clicking it offers disconnect. Nothing is written into the workspace.

### 3. Event mapping

Every event is stamped with `occurredAt` from the editor clock and posted with `sentAt` so the server's skew correction applies as it does for the browser emitter. Kinds emitted, all with `source: harness`:

| Editor signal | VS Code API | Kind and payload |
|---|---|---|
| Window focus and visibility, every 30 seconds while focused | `window.onDidChangeWindowState`, `window.state.focused` | `workbench_heartbeat` with the active surface set to the editor |
| No edits, saves, terminal input or cursor movement for the idle threshold | `workspace.onDidChangeTextDocument`, `window.onDidChangeTextEditorSelection` | `idle_started` / `idle_ended { idleMs }` |
| Manual save | `workspace.onDidSaveTextDocument`, line delta from the last saved snapshot | `file_saved { path, linesAdded, linesRemoved }` |
| Terminal command | `window.onDidStartTerminalShellExecution` / `onDidEndTerminalShellExecution` (shell-integration API) | `terminal_command_executed { command (redacted), exitCode, durationMs }` |
| A diff editor becomes visible or hidden | `window.onDidChangeVisibleTextEditors`, diff editors identified by their `git:` and `vscode.diff` URIs | `diff_file_viewed { path }` and `diff_panel_dwell { ms, startedAfter }` |

`startedAfter` on `diff_panel_dwell` is `TurnCompleted` when the dwell began within the review window after an `agent_turn_completed` the extension observed on the wire; the extension does not see hook traffic, so it learns of turns by polling `GET /api/harness/me`'s `lastTurnCompletedAt` on each flush. If that proves too coarse, `reviewAfterTurnRate` stays null for extension-only assessments and the coverage note says so.

`SESSION_EVENT_SOURCES_BY_KIND` widens the harness allowance to exactly these kinds in this PR: `WorkbenchHeartbeat`, `IdleStarted`, `IdleEnded`, `FileSaved`, `TerminalCommandExecuted`, `DiffFileViewed`, `DiffPanelDwell`. No other kinds, so doc 06's coverage note can say which signals an assessment had from the sources present.

### 4. Agent writes are not manual saves

A `file_saved` fired by the agent's own `Edit` or `Write` would inflate `manualSaveCount`. The extension ignores a save that lands within `HARNESS_AGENT_SAVE_SUPPRESSION_MS` (2 seconds) of an `agent_tool_used` file write for the same path, which it learns of from the same `GET /api/harness/me` poll. That is decided here: the alternative, counting every save, makes the manual-edit metric meaningless for an agent-driven flow.

### 5. Provenance interaction with 01

01 nulls browser-derived metrics unless `Browser` is present. With this extension, presence and diff signal arrive under `Harness`, so `computeWorkbenchMetrics` treats a present `Harness` source as satisfying the browser-derived group only when the assessment's events include at least one `workbench_heartbeat` from the harness. The rule is stated in the helper as "heartbeat-bearing sources", not a source name, so it does not need to change again.

## Schema changes

None.

## Files added / changed

| File | Change |
|---|---|
| `packages/vscode-extension/package.json`, `bun.lock`, `tsconfig.json`, `build.ts` | **new** — extension manifest and bundling |
| `packages/vscode-extension/extension.ts` | **new** — activation, connect and disconnect commands, status bar |
| `packages/vscode-extension/emitters/presence.ts`, `saves.ts`, `terminal.ts`, `diffs.ts` | **new** — one pure mapper per signal, editor API bound in `extension.ts` |
| `packages/vscode-extension/__tests__/*.test.ts` | **new** — mapper tests with fake editor events |
| `package.json`, `scripts/check.sh` | `extension:check` |
| `src/lib/constants/workbench.ts` | Harness allowed on the editor kinds |
| `src/lib/constants/harness.ts` | Idle threshold, heartbeat interval, agent-save suppression window |
| `src/lib/helpers/workbench/compute-workbench-metrics.ts` | Heartbeat-bearing sources satisfy the browser-derived group |
| `server/routes/harness.ts` | `GET /me` |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress.tsx` | Install link for the extension |

## Key decisions

- The extension is optional and additive. An assessment with hooks and no extension is complete; the extension only fills in the human-side metrics.
- It reuses the browser emitter's queue and the shared schemas by bundling `src/lib`, never by copying.
- Agent-caused saves are suppressed by time and path; the doc decides this rather than leaving it open.
- No agent capture in the extension, even for Cursor or Copilot, so there is exactly one path per harness.

## Rejected alternatives

- Keystroke-level capture (per-character diffs, paste bursts): more than V3 discloses, and more than the rollup reads.
- A separate repository: loses the shared-schema guarantee `bun run check` gives.
- Detecting turns by watching the Claude Code transcript directory from the extension: the unstable format again, and it would not generalize to other harnesses.

## Verification

1. `bun run check` passes, including `extension:check`.
2. `bun test` in the package: each mapper against fake editor events; idle threshold edges; the agent-save suppression window; diff dwell start and stop; redaction of terminal command lines.
3. Manual in VS Code with the user's running stack: install the VSIX, connect, edit and save a file, run a shell command, open a diff, idle past the threshold. Confirm the rows, then confirm a metrics row where `activeMs`, `manualSaveCount`, `terminalCommandCount` and `diffReviewMs` are non-null while `workbenchCommitShare` stays null.

## Open questions

- Marketplace listing versus VSIX download from the dashboard. A listing is discoverable and auto-updating; a VSIX ships with no review queue.
- Whether Cursor's and Windsurf's forks expose `onDidStartTerminalShellExecution`; if not, terminal signal is VS Code-only and the coverage note says so.
