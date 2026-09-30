# 04 — CLI: `kismet profile`

> **Split across two PRs** ([README → PR plan](README.md#pr-plan)):
> - **PR 3a (backfill):** §1–3 and §6, with [03](03-ingest-and-storage.md) §2, the routes. `connect` stops after step 7 (keep history); the user-level settings merge (§4) ships with `cleanupPeriodDays` only.
> - **PR 3b (live capture):** §4's hook entries and managed-settings check, `connect` step 8 and `--hooks`, and `profile hook` (§5).

## Goal

One command connects a machine, uploads its history and keeps capturing. After this piece:

```text
npx @kismet/cli profile connect <setup-token>
```

1. exchanges the setup token for a device token ([01](01-connection-and-devices.md));
2. scans `~/.claude/projects`, groups sessions by repository, and lets the candidate tick the ones to share, **with nothing ticked by default**;
3. condenses ([02](02-transcript-condensing.md)) and uploads the ticked history ([03](03-ingest-and-storage.md));
4. offers to raise Claude Code's `cleanupPeriodDays`, so history stops being deleted;
5. offers to install user-level hooks, so later sessions in included projects upload as they happen, and a repository opened for the first time is announced for review on the page without uploading anything.

**Capture is opt-in per project** ([03 → Opt-in rule](03-ingest-and-storage.md#opt-in-rule)). No transcript content leaves the machine for a project the candidate has not included, either by ticking it here or by pressing **Keep** on the page.

It also adds `profile hook`, `profile sync`, `profile status` and `profile disconnect`.

## Depends on

- **01, 02, 03.**
- **The package**, `@kismet/cli` at `harness-cli/`: Node ≥20, no runtime dependencies, bin `kismet`, bundled by `harness-cli/build.ts`, dispatching in `harness-cli/main.ts` on `HarnessCommand`.
- **Existing runtime helpers:** `runtime/paths.ts` (XDG config and state homes), `runtime/read-stdin.ts`, `runtime/read-text-file.ts`, `runtime/origins.ts` (baked-in API origin, `--api` override).
- **Existing settings code:** `settings/write-hook-settings.ts` writes **project-level** `.claude/settings.local.json` only and refuses to merge. User-level settings need a real merge, which is new code, not an extension of it.
- **Assessment markers**, so profile capture never double-captures an assessment:
  - `HARNESS_COMMITTED_SETTINGS_MARKER` in `.claude/settings.json` (`src/lib/constants/harness.ts:233`);
  - `.claude/kismet-harness.json` (`harness-cli/settings/install-marker.ts`).

---

## 1. Command surface

`main.ts` gains `HarnessCommand.Profile = "profile"`, which dispatches to `commands/profile/*.ts` on the second positional. The existing assessment commands are untouched.

| Command | Interactive | Exit code |
|---|---|---|
| `profile connect <token> [--api <origin>] [--hooks] [--keep-history]` | yes when a TTY | non-zero on failure |
| `profile hook` | never; run by Claude Code | **always 0** |
| `profile sync [--choose]` | only with `--choose` | non-zero on failure |
| `profile status` | no | 0 |
| `profile disconnect` | confirms when a TTY | non-zero on failure |

## 2. Local files

A `profilePaths()` helper beside `assessmentPaths()` in `runtime/paths.ts`:

| Path | Holds |
|---|---|
| `$XDG_CONFIG_HOME/kismet/profile.json` (mode 0600) | `{ deviceToken, deviceId, apiOrigin, candidateEmail, connectedAt }` |
| `$XDG_STATE_HOME/kismet/profile/offsets.json` | transcript file path → acknowledged source offset |
| `…/profile/projects.json` | project key → `{ status, backlogComplete }`. `status` is `included`, `pending` or `excluded` (the local mirror of the server's, updated from every announcement, 403 and 410), or `declined`, which is local only: unticked in the checklist, never announced, never uploaded. `backlogComplete` is false until every on-disk session of an included project has caught up |
| `…/profile/settings-changes.json` | exactly what `connect` added to `~/.claude/settings.json`, and the prior `cleanupPeriodDays` |
| `…/profile/lock` | advisory lock, so concurrent hooks and syncs don't race the same offsets. Taken per range (one read, condense and request), not per transcript or `sync`, so no holder outlives the 5-minute stale threshold. A stolen lock only costs a redundant upload, because the server's offset is the authority. It reuses the assessment spool's lockfile, generalised to `runtime/file-lock.ts` |
| `…/profile/status.json` | last upload time, last server status, revoked flag, last error |

## 3. `profile connect`

1. **Exchange.** `POST /devices/exchange` with the token, `os.hostname()`, `process.platform` and the CLI version. Write `profile.json`. A refused or expired token prints "generate a new command on the Agentic profile page" and exits.
2. **Scan.**
   - Root: `$CLAUDE_CONFIG_DIR/projects` if set, else `~/.claude/projects`.
   - For each `*.jsonl` (and `*/subagents/agent-*.jsonl`), read lines until one carries `cwd`. Directory names are a lossy encoding of the path, so they are never decoded.
   - For each distinct `cwd`: `git -C <cwd> rev-parse --show-toplevel`, then `git -C <root> remote get-url origin`. Credentials in an HTTPS remote are stripped before anything is sent. Build the project key with `normalizeGitRemote`, or, without a remote, `local:` plus the sha256 of the absolute git common dir (`rev-parse --git-common-dir`), so every worktree of one clone shares a key.
   - A `cwd` that no longer exists, `$HOME` itself, anything under `/tmp`, and non-repositories are grouped as **Not a repository** and never uploaded.
   - An assessment repo (either marker present at the root) is listed as **Assessment (already captured)** and never uploaded.
3. **Choose.** A numbered list, built with `node:readline` so there is still no runtime dependency:

   ```text
   Found 1,072 sessions in 41 repositories (last 27 days).

     [ ]  1  github.com/alex/side-project        212 sessions
     [ ]  2  github.com/acme-corp/billing        388 sessions
     [ ]  3  Not a repository                     97 sessions   (never uploaded)
     ...
   Toggle numbers, then Enter. Only what you tick is uploaded; you can exclude it later.
   Repositories you leave unticked are never captured from this machine.
   ```

   **Nothing is pre-ticked.** The prompt says plainly that work repositories may belong to an employer. Unticked repositories are recorded as `declined` in `projects.json`: the hook skips them silently and never announces them, so not even their name leaves the machine. `profile sync --choose` shows the checklist again to change that. Without a TTY, the checklist is not shown and nothing is recorded, not even `declined` (that would stop the hook ever announcing those repositories); `connect` prints a hint to run `profile sync --choose` in a terminal. A re-run of `connect` pre-ticks the repositories already `included`.
4. **Announce.** `POST /projects` with `source: backfill` for each ticked project, and store the returned status. A project the candidate excluded earlier on the page comes back `excluded` and is skipped, with "Excluded on the Agentic profile page; include it there first".
5. **Preview.** For the included set: session count, date range, and the source bytes still to condense (file sizes minus offsets). *As built, it does not condense ahead of time to measure the condensed size:* that would read every transcript twice. "Tool outputs and file contents stay on this machine."
6. **Upload.** For the projects that came back `included`: sessions oldest first, ranges of up to `AGENTIC_RANGE_READ_CAP_BYTES` (5 MB of source) each, with `source: backfill`. A progress line per project. Paced to stay under the device rate limit (a 429 waits for `Retry-After`), retried with backoff on 5xx and network errors, and resumable: offsets are persisted after every acknowledged range, so re-running `connect` or `sync` continues. `backlogComplete` is set once a project's last session catches up.
   - **One line longer than the read cap** (a pasted image is base64 in the transcript) would otherwise stop the offset forever, because the condenser consumes complete lines only. The reader keeps reading to the next newline, up to `AGENTIC_MAX_LINE_BYTES` (64 MB), and condenses that line alone. A line longer still is skipped: the CLI sends a range with no records whose `consumedBytes` covers it ([03](03-ingest-and-storage.md) §2).
   - **A condensed body over the route limit** is cut at the newline nearest the middle and tried again.
   - **A range the server refuses** (400 or 413) is sent again with `records: []`, so its bytes are consumed and the session never sticks; the skip is written to `status.json`'s last error.
   - **Stopping.** A transcript that still fails after its retries stops the whole run (usually the network; a re-run resumes). A 401 stops everything; a 403 or 410 stops only that repository.
   - All requests go through `runtime/agentic-api.ts`: bearer token, `X-Kismet-Cli-Version`, a timeout, and an optional gzipped body.
7. **Keep history.** Explain that Claude Code deletes transcripts after 30 days, then ask to set `cleanupPeriodDays` to `AGENTIC_CLEANUP_PERIOD_DAYS` (365) in `~/.claude/settings.json`. Record the previous value in `settings-changes.json`. `--keep-history` answers yes without a TTY.
   Raising it is what makes waiting safe: a project announced as `pending` keeps its transcripts on disk until the candidate decides.
8. **Live capture (PR 3b).** Ask to install the hooks (section 4), explaining that sessions in included projects upload as they happen, and that a repository opened for the first time only sends its name for review on the page. `--hooks` answers yes without a TTY.
9. Print a summary and the page URL where projects can be reviewed.

## 4. User-level settings merge

`settings/merge-user-settings.ts` is new. It is the only code that writes `~/.claude/settings.json`.

- **Read and parse.** A missing file starts from `{}`. If the file does not parse as JSON (comments, trailing commas, a half-edited file), write nothing, print the exact snippet to add by hand, and continue.
- **Back up** to `settings.json.kismet-backup-<timestamp>` before the first write.
- **Record what changed** in `settings-changes.json` (the previous `cleanupPeriodDays`, and in PR 3b each hook entry added), so `disconnect` reverts exactly that and nothing else.
- **Add** (PR 3b) one entry per event, never touching existing hooks:

  ```json
  { "hooks": [{ "type": "command", "command": "npx -y @kismet/cli@0 profile hook", "async": true, "timeout": 10 }] }
  ```

  for `Stop`, `SubagentStop` and `SessionEnd`. *As built, `timeout` is 30:* the 8 s budget starts when the process does, and `npx` can spend seconds resolving the package first, so a 10 s kill could land while the lock is held. The hooks are async, so the timeout never delays a turn. Each event gets a new group of its own; an existing group is never edited. The command is pinned to the major version so a breaking release can't break capture silently. The exact command string is the identity: re-running `connect` adds nothing twice, and `disconnect` removes only entries whose command matches.
- *As built, `settings-changes.json` records* whether `cleanupPeriodDays` was raised, the command added, the event arrays and whether the `hooks` key it created. Removal takes our entries out of every group, drops a group left empty, and deletes an event array or the `hooks` key only if connect created it and it is now empty. A file written by 3a reads as "raised, no hooks".
- **Write atomically**: write a temp file in the same directory, then rename. Keep the original file mode.
- **Dev builds.** When the CLI runs from source (`KISMET_CLI_VERSION` unset), the hook command is `"<bun path>" "<absolute path>/harness-cli/main.ts" profile hook`, so live capture can be tested end to end before a publish. The recorded command is still the identity. If a reconnect finds a different recorded command (a checkout, then the published CLI), it removes the old entries first.
- **Managed settings** (PR 3b). Read `/Library/Application Support/ClaudeCode/managed-settings.json` (macOS) or `/etc/claude-code/managed-settings.json` (Linux). If `allowManagedHooksOnly` is true, say that the organisation's Claude Code policy blocks user hooks, skip the install, and point to `profile sync` for manual catch-up.

## 5. `profile hook` (PR 3b)

Run by Claude Code after each turn, sub-agent and session end. It must never slow or break the candidate's session.

1. Read the hook JSON from stdin: `session_id`, `transcript_path`, `agent_transcript_path` and `agent_id` on `SubagentStop`, `cwd`, `hook_event_name`.
2. **Skip silently** when:
   - there is no `profile.json`, or `status.json` says revoked;
   - `cwd` is not in a repository, or is an assessment repository;
   - the project is `declined` in `projects.json`.
3. **Unknown, `pending` or `excluded` project?** `POST /projects` with `source: live` and store the returned status. Nothing else is sent:
   - an unknown project is created `pending` and shows on the page as "New — review" ([05](05-candidate-page.md)); the hook then exits;
   - a `pending` or `excluded` project is re-announced on every hook, which is how the device learns the candidate pressed **Keep** or **Include again**. While the status is unchanged, the hook exits;
   - `included` (the candidate pressed **Keep** or **Include again**, or included it from another machine): set `backlogComplete` false and continue to step 4.
4. **Upload, included projects only.** Take the lock (give up after 2 s; the next hook catches up). Read the transcript from its stored offset, to at most 5 MB. Condense, POST, and store the acknowledged offset. Loop until caught up or `AGENTIC_HOOK_TIME_BUDGET_MS` (8 s) runs out.
5. **Backlog.** If the project's `backlogComplete` is false, spend any budget left on its other on-disk sessions, oldest first. Offsets make this resumable across hooks, and it ends once every session has caught up. This is how history recorded while the project was `pending` reaches the server after **Keep**.
6. **Responses:**
   - 200: store the offset;
   - 409: store the returned offset and retry once;
   - 403: mark the project `pending` locally and stop sending for it until an announcement returns `included`;
   - 410: mark the project `excluded` locally;
   - 401: mark revoked in `status.json`, which stops all later hooks;
   - 400: skip the range, log it to `status.json`;
   - 5xx or network: leave the offset, and the next hook retries.
7. Exit 0 in every case, including an uncaught error.

*As built (PR 3b):*
- **One deadline** (`startedAt + 8 s`) is threaded through `callAgenticApi` (the request timeout is capped to the time left, and a 429 is only waited out if it fits), `sendRange` (a backoff retry only if it fits), `announceProject`, and `uploadTranscript`, which stops between ranges with the outcome `Deferred`. `connect` and `sync` pass no deadline and behave as before. The lock is taken per range with a 2 s wait; a timeout defers.
- **Whole session, every event.** Each event catches up the main `transcript_path` and every `<session>/subagents/agent-*.jsonl` beside it, so sub-agent capture never depends on `agent_transcript_path`. `SubagentStop` is just an earlier trigger.
- **Attribution matches backfill.** The session id, agent id and project come from the transcript itself (its first `cwd` line, and its path below the projects directory), not from the payload's `session_id` or `cwd`, so a hook and a backfill upload the same `(session, agent)` pair under the same project. A `transcript_path` outside `$CLAUDE_CONFIG_DIR/projects` is ignored.
- **Backlog sweep** runs only when the hook's own session caught up. It scans, keeps the project's other transcripts, and uploads them oldest first with `source: backfill` (they are history). It sets `backlogComplete` only once every one caught up. If the own session ends failed or deferred, `backlogComplete` is set false, so the next hook sweeps it up. That covers a `SessionEnd` that fired offline.
- **`connect` clears `revoked`** and `lastError` after a successful exchange. Otherwise a reconnect as the same account after a revoke would leave `sync` refusing and every hook skipping.

## 6. `profile sync`, `status`, `disconnect`

- **`sync`** re-announces every `pending` and `excluded` project with `source: live` to pick up decisions made on the page (never `backfill`, which would include a pending project the candidate has not kept), then runs steps 2 and 6 of `connect` non-interactively over every project that is `included`, plus any new sessions in them. It never uploads a project that is not `included`, and never announces a `declined` one. It is the catch-up after being offline or after a policy blocked hooks, and the fastest way to upload a project's backlog right after **Keep**.
- **`sync --choose`** first shows the `connect` checklist again, with the current choices ticked, so a `declined` repository can be ticked (announced with `source: backfill`) or an included one moved to `declined` locally. Unticking an included project here stops this machine uploading it but does not delete server data; that is **Exclude** on the page. Without a TTY, `--choose` exits 1. A plain `sync` that finds repositories with no local decision prints a hint to run `--choose`.
- **`status`** calls `GET /me` and prints:
  - device, account email, consent version;
  - hooks installed or not (or blocked by a managed policy), and `cleanupPeriodDays`;
  - last upload time and last error;
  - bytes not yet uploaded, computed from file sizes minus offsets.
- **`disconnect`:**
  1. `DELETE /devices/current` (ignoring a 401);
  2. remove exactly the hook entries recorded in `settings-changes.json` (none before PR 3b);
  3. delete `profile.json` and the state directory.

  It leaves `cleanupPeriodDays` raised, since keeping history is in the candidate's interest, and prints the previous value and how to restore it. It does not delete server data; that is on the page ([05](05-candidate-page.md)).

## Files added / changed

| File | Change | PR |
|---|---|---|
| `harness-cli/main.ts` | `profile` subcommand dispatch; `profile hook` wrapped so it always exits 0 | 3a; 3b |
| `harness-cli/commands/profile/connect.ts`, `sync.ts`, `status.ts`, `disconnect.ts` | **new** | 3a |
| `harness-cli/commands/profile/hook.ts` | **new** | 3b |
| `harness-cli/profile/resolve-project.ts` | **new**: `cwd` → project key, or Not a repository / Assessment (shared by scan and hook) | 3a |
| `harness-cli/profile/scan-transcripts.ts` | **new**: find, group and classify transcripts | 3a |
| `harness-cli/profile/choose-projects.ts` | **new**: the `node:readline` checklist | 3a |
| `harness-cli/profile/upload-ranges.ts` | **new**: read from offset, condense, POST, persist offset (shared by connect, sync and hook) | 3a |
| `harness-cli/profile/profile-state.ts` | **new**: read and write the state files | 3a |
| `harness-cli/runtime/agentic-api.ts` | **new**: the device-token fetch client | 3a |
| `harness-cli/runtime/file-lock.ts` | the spool lock, generalised to take a lock path (was `spool/lock-spool.ts`) | 3a |
| `harness-cli/settings/merge-user-settings.ts` | **new**: `cleanupPeriodDays` (3a), hook entries and managed settings (3b) | 3a; 3b |
| `harness-cli/runtime/paths.ts` | `profilePaths()` | 3a |
| `harness-cli/README.md` | the `profile` commands, what is collected, how to disconnect | 3a |
| `src/lib/constants/agentic-profile.ts` | read cap, longest line, cleanup period (3a); hook time budget, hook command (3b) | 3a; 3b |
| `harness-cli/__tests__/profile-*.test.ts` | **new** | 3a; 3b |

## Verification

1. `bun run check` passes, including `harness-cli` typecheck and tests.
2. Bun tests in `harness-cli/__tests__/`, on temp directories:
   - **merge round-trip** (3a covers `cleanupPeriodDays`, 3b adds the hooks): merge into a settings file with existing hooks and unrelated keys, then remove; the result is byte-identical to the original except `cleanupPeriodDays`;
   - merge is idempotent (running it twice adds one entry per event);
   - invalid JSON is left untouched and the snippet printed;
   - **scan:** worktrees and subdirectories of one repo group under one key; `$HOME`, `/tmp` and a deleted `cwd` land in Not a repository; a repo with the committed marker lands in Assessment;
   - **opt-in:** the checklist starts with nothing ticked; unticked repos are `declined` and a hook in one makes no request at all; a hook in a new repo sends one announcement and no range; a hook in a `pending` repo whose announcement returns `included` uploads its own session from offset 0 and then the project's other sessions; a 403 marks the project `pending` and stops sending;
   - **offsets:** a range ending mid-line advances by `consumedBytes`; a line longer than the read cap still advances; a 409 rewinds; a 410 excludes locally; a 401 marks revoked and later hooks do nothing;
   - `hook` exits 0 when the server is unreachable and when stdin is garbage.
3. **Manual**, against a dev stack the user starts, running the CLI from source (`bun run harness-cli/main.ts profile …`):
   - **3a:** connect from a real `~/.claude/projects` and compare the uploaded session count with the scan; re-run `profile sync` and see no new objects; exclude the project on the page and see `sync` get 410; revoke the device and see `profile status` report it;
   - **3b:**
     - run a Claude Code session in an included repo and see the session's offset advance after each turn;
     - leave a repo unticked, run a Claude Code session in it, and see no request leave the machine and nothing on the page;
     - open a new repo and see it appear as `pending` on the page with no sessions; press **Keep**, run one more turn (or `profile sync`), and see its earlier sessions upload;
     - `disconnect` and diff `~/.claude/settings.json` against the backup.

## Open questions

- Should `hook` catch up other sessions of the same project when it has budget left? Only while `backlogComplete` is false (§5 step 5), so the backlog after **Keep** drains without a manual `sync`; once it is true, only its own session, so a hook's cost stays predictable.
- Windows: Claude Code's paths and the managed-settings path differ. v1 targets macOS and Linux; is Windows needed before launch?
