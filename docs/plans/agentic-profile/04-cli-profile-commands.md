# 04 — CLI: `recruit-me profile`

> **Ships in PR 3**, together with [03](03-ingest-and-storage.md) §2, the range route ([README → PR plan](README.md#pr-plan)). If PR 3 grows too big, split it into backfill (the range route, `connect`, `sync`, `status`, `disconnect`) and live capture (`hook` and the user-level settings merge).

## Goal

One command connects a machine, uploads its history and keeps capturing. After this piece:

```text
npx @recruit-me/cli profile connect <setup-token>
```

1. exchanges the setup token for a device token ([01](01-connection-and-devices.md));
2. scans `~/.claude/projects`, groups sessions by repository, and lets the candidate choose;
3. condenses ([02](02-transcript-condensing.md)) and uploads the chosen history ([03](03-ingest-and-storage.md));
4. offers to raise Claude Code's `cleanupPeriodDays`, so history stops being deleted;
5. offers to install user-level hooks, so every later session uploads as it happens.

It also adds `profile hook`, `profile sync`, `profile status` and `profile disconnect`.

## Depends on

- **01, 02, 03.**
- **The package**, `@recruit-me/cli` at `harness-cli/`: Node ≥20, no runtime dependencies, bin `recruit-me`, bundled by `harness-cli/build.ts`, dispatching in `harness-cli/main.ts` on `HarnessCommand`.
- **Existing runtime helpers:** `runtime/paths.ts` (XDG config and state homes), `runtime/read-stdin.ts`, `runtime/read-text-file.ts`, `runtime/origins.ts` (baked-in API origin, `--api` override).
- **Existing settings code:** `settings/write-hook-settings.ts` writes **project-level** `.claude/settings.local.json` only and refuses to merge. User-level settings need a real merge, which is new code, not an extension of it.
- **Assessment markers**, so profile capture never double-captures an assessment:
  - `HARNESS_COMMITTED_SETTINGS_MARKER` in `.claude/settings.json` (`src/lib/constants/harness.ts:233`);
  - `.claude/recruit-me-harness.json` (`harness-cli/settings/install-marker.ts`).

---

## 1. Command surface

`main.ts` gains `HarnessCommand.Profile = "profile"`, which dispatches to `commands/profile/*.ts` on the second positional. The existing assessment commands are untouched.

| Command | Interactive | Exit code |
|---|---|---|
| `profile connect <token> [--api <origin>] [--yes-repos] [--hooks] [--keep-history]` | yes when a TTY | non-zero on failure |
| `profile hook` | never; run by Claude Code | **always 0** |
| `profile sync` | no; prints progress | non-zero on failure |
| `profile status` | no | 0 |
| `profile disconnect` | confirms when a TTY | non-zero on failure |

## 2. Local files

A `profilePaths()` helper beside `assessmentPaths()` in `runtime/paths.ts`:

| Path | Holds |
|---|---|
| `$XDG_CONFIG_HOME/recruit-me/profile.json` (mode 0600) | `{ deviceToken, deviceId, apiOrigin, candidateEmail, connectedAt }` |
| `$XDG_STATE_HOME/recruit-me/profile/offsets.json` | transcript file path → acknowledged source offset |
| `…/profile/projects.json` | project key → `included` / `excluded` (the local mirror of the candidate's choices and any 410s) |
| `…/profile/settings-changes.json` | exactly what `connect` added to `~/.claude/settings.json`, and the prior `cleanupPeriodDays` |
| `…/profile/lock` | advisory lock, so concurrent hooks don't race the same offsets |
| `…/profile/status.json` | last upload time, last server status, revoked flag, last error |

## 3. `profile connect`

1. **Exchange.** `POST /devices/exchange` with the token, `os.hostname()`, `process.platform` and the CLI version. Write `profile.json`. A refused or expired token prints "generate a new command on the Agentic profile page" and exits.
2. **Scan.**
   - Root: `$CLAUDE_CONFIG_DIR/projects` if set, else `~/.claude/projects`.
   - For each `*.jsonl` (and `*/subagents/agent-*.jsonl`), read lines until one carries `cwd`. Directory names are a lossy encoding of the path, so they are never decoded.
   - For each distinct `cwd`: `git -C <cwd> rev-parse --show-toplevel`, then `git -C <root> remote get-url origin`. Build the project key with `normalizeGitRemote`, or `local:<sha256(root)>` without a remote.
   - A `cwd` that no longer exists, `$HOME` itself, anything under `/tmp`, and non-repositories are grouped as **Not a repository** and never uploaded.
   - An assessment repo (either marker present at the root) is listed as **Assessment (already captured)** and never uploaded.
3. **Choose.** A numbered list, built with `node:readline` so there is still no runtime dependency:

   ```text
   Found 1,072 sessions in 41 repositories (last 27 days).

     [x]  1  github.com/alex/side-project        212 sessions
     [x]  2  github.com/acme-corp/billing        388 sessions
     [ ]  3  Not a repository                     97 sessions   (never uploaded)
     ...
   Toggle numbers, then Enter. Only what you tick is uploaded; you can exclude it later.
   ```

   Repositories are pre-ticked. The prompt says plainly that work repositories may belong to an employer. Without a TTY, `--yes-repos` accepts the default ticks, and otherwise nothing is uploaded.
4. **Preview.** For the ticked set: session count, date range, and the condensed size, measured by condensing (condensing is fast; uploading is the slow part). "Tool outputs and file contents stay on this machine."
5. **Upload.** Sessions oldest first, ranges of up to `AGENTIC_RANGE_READ_CAP_BYTES` (5 MB of source) each, with `source: backfill`. A progress line per project. Paced to stay under the device rate limit, retried with backoff on 5xx and network errors, and resumable: offsets are persisted after every acknowledged range, so re-running `connect` or `sync` continues.
6. **Keep history.** Explain that Claude Code deletes transcripts after 30 days, then ask to set `cleanupPeriodDays` to `AGENTIC_CLEANUP_PERIOD_DAYS` (365) in `~/.claude/settings.json`. Record the previous value in `settings-changes.json`. `--keep-history` answers yes without a TTY.
7. **Live capture.** Ask to install the hooks (section 4). `--hooks` answers yes without a TTY.
8. Print a summary and the page URL where projects can be reviewed.

## 4. User-level settings merge

`settings/merge-user-settings.ts` is new. It is the only code that writes `~/.claude/settings.json`.

- **Read and parse.** A missing file starts from `{}`. If the file does not parse as JSON (comments, trailing commas, a half-edited file), write nothing, print the exact snippet to add by hand, and continue.
- **Back up** to `settings.json.recruit-me-backup-<timestamp>` before the first write.
- **Add** one entry per event, never touching existing hooks:

  ```json
  { "hooks": [{ "type": "command", "command": "npx -y @recruit-me/cli@0 profile hook", "async": true, "timeout": 10 }] }
  ```

  for `Stop`, `SubagentStop` and `SessionEnd`. The command is pinned to the major version so a breaking release can't break capture silently. The exact command string is the identity: re-running `connect` adds nothing twice, and `disconnect` removes only entries whose command matches.
- **Write atomically**: write a temp file in the same directory, then rename. Keep the original file mode.
- **Managed settings.** Read `/Library/Application Support/ClaudeCode/managed-settings.json` (macOS) or `/etc/claude-code/managed-settings.json` (Linux). If `allowManagedHooksOnly` is true, say that the organisation's Claude Code policy blocks user hooks, skip the install, and point to `profile sync` for manual catch-up.

## 5. `profile hook`

Run by Claude Code after each turn, sub-agent and session end. It must never slow or break the candidate's session.

1. Read the hook JSON from stdin: `session_id`, `transcript_path`, `agent_transcript_path` and `agent_id` on `SubagentStop`, `cwd`, `hook_event_name`.
2. **Skip silently** when:
   - there is no `profile.json`, or `status.json` says revoked;
   - `cwd` is not in a repository, or is an assessment repository;
   - the project is `excluded` in `projects.json`.
3. **New project?** Upload it with `source: live`. The server creates it as `pending`, and the candidate sees it on the page for review ([03](03-ingest-and-storage.md), idea 06's decision).
4. Take the lock (give up after 2 s; the next hook catches up). Read the transcript from its stored offset, to at most 5 MB. Condense, POST, and store the acknowledged offset. Loop until caught up or `AGENTIC_HOOK_TIME_BUDGET_MS` (8 s) runs out.
5. **Responses:**
   - 200: store the offset;
   - 409: store the returned offset and retry once;
   - 410: mark the project `excluded` locally;
   - 401: mark revoked in `status.json`, which stops all later hooks;
   - 400: skip the range, log it to `status.json`;
   - 5xx or network: leave the offset, and the next hook retries.
6. Exit 0 in every case, including an uncaught error.

## 6. `profile sync`, `status`, `disconnect`

- **`sync`** runs steps 2 and 5 of `connect` non-interactively over every project that is `included` in `projects.json`, plus any new sessions in them. It is the catch-up after being offline or after a policy blocked hooks.
- **`status`** calls `GET /me` and prints:
  - device, account email, consent version;
  - hooks installed or not, and `cleanupPeriodDays`;
  - last upload time and last error;
  - bytes not yet uploaded, computed from file sizes minus offsets.
- **`disconnect`:**
  1. `DELETE /devices/current` (ignoring a 401);
  2. remove exactly the hook entries recorded in `settings-changes.json`;
  3. delete `profile.json` and the state directory.

  It leaves `cleanupPeriodDays` raised, since keeping history is in the candidate's interest, and prints the previous value and how to restore it. It does not delete server data; that is on the page ([05](05-candidate-page.md)).

## Files added / changed

| File | Change |
|---|---|
| `harness-cli/main.ts` | `profile` subcommand dispatch |
| `harness-cli/commands/profile/connect.ts`, `hook.ts`, `sync.ts`, `status.ts`, `disconnect.ts` | **new** |
| `harness-cli/profile/scan-transcripts.ts` | **new**: find, group and classify transcripts |
| `harness-cli/profile/upload-ranges.ts` | **new**: read from offset, condense, POST, persist offset (shared by connect, sync and hook) |
| `harness-cli/profile/profile-state.ts` | **new**: read and write the state files |
| `harness-cli/settings/merge-user-settings.ts` | **new** |
| `harness-cli/runtime/paths.ts` | `profilePaths()` |
| `harness-cli/README.md` | the `profile` commands, what is collected, how to disconnect |
| `src/lib/constants/agentic-profile.ts` | read cap, hook time budget, cleanup period, hook command |
| `harness-cli/__tests__/profile-*.test.ts` | **new** |

## Verification

1. `bun run check` passes, including `harness-cli` typecheck and tests.
2. Bun tests in `harness-cli/__tests__/`, on temp directories:
   - **merge round-trip:** merge into a settings file with existing hooks and unrelated keys, then remove; the result is byte-identical to the original except `cleanupPeriodDays`;
   - merge is idempotent (running it twice adds one entry per event);
   - invalid JSON is left untouched and the snippet printed;
   - **scan:** worktrees and subdirectories of one repo group under one key; `$HOME`, `/tmp` and a deleted `cwd` land in Not a repository; a repo with the committed marker lands in Assessment;
   - **offsets:** a range ending mid-line advances by `consumedBytes`; a 409 rewinds; a 410 excludes locally; a 401 marks revoked and later hooks do nothing;
   - `hook` exits 0 when the server is unreachable and when stdin is garbage.
3. **Manual**, against a dev stack the user starts:
   - connect from a real `~/.claude/projects` and compare the uploaded session count with the scan;
   - run a Claude Code session in an included repo and see the session's offset advance after each turn;
   - open a new repo and see it appear as `pending` on the page;
   - `disconnect` and diff `~/.claude/settings.json` against the backup.

## Open questions

- Should `hook` catch up other sessions of the same project when it has budget left, or only its own session? Only its own in v1, so a hook's cost stays predictable.
- Windows: Claude Code's paths and the managed-settings path differ. v1 targets macOS and Linux; is Windows needed before launch?
