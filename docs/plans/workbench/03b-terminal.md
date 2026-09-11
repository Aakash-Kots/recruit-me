# 03b — Terminal

> `03a` and `03b` together are the `03` that `04`–`09` depend on. [`03a-daemon-protocol-git.md`](./03a-daemon-protocol-git.md) ships the daemon, the WebSocket envelope and its auth, the `control` channel, the Hono daemon API, and everything git. `03b` adds the PTY and the browser terminal on top of them. Where an earlier doc says "03", read "03a + 03b".

## Goal

Give the candidate a real terminal in the browser: one PTY per worktree inside the sandbox, a `terminal` channel on the WebSocket `03a` built, and an `@xterm/xterm` drawer in the center pane. After this PR the deployment described in the README PR index — "a browser terminal on a real clone" — actually exists.

It also installs the shell hook `04` consumes, so terminal commands become behavioral events without reopening this PR.

## Depends on

- [`03a-daemon-protocol-git.md`](./03a-daemon-protocol-git.md) — the daemon process, the bundled build, the frame envelope and its schemas, the ring buffer, `attach`/`replay_gap`, close codes, the `control` channel, the Unix IPC socket (`POST /events`), the clone at `/home/user/repo`, and the default `assessment_worktree` row whose `path` the PTY uses as its `cwd`.
- [`02-sandbox-platform.md`](./02-sandbox-platform.md) — the resizable pane shell the drawer mounts into, and the Terminal pane's placeholder this PR replaces.

---

## PTY choice: spike before building

**This is the open risk of the whole `03` pair, which is why it was split out of `03a`.** `node-pty` is the primary choice: the mature reference PTY binding (xterm's own demo server uses it), giving a controlling tty (so `less`, `vim`, and progress bars behave), `resize(cols, rows)` driving `SIGWINCH`, and a clean `exit` with code and signal.

But it is a **native N-API addon** and it also opens its pty fd through `net.Socket({ fd })`; neither is guaranteed under Bun. **Verify it builds and runs under the Bun the template installs before any other work in this PR** — a standalone spike in a sandbox from the `03a` template, not an assumption. Because it is native it must be `bun install`ed and compiled in the template and passed to the bundler as `--external node-pty`; `03a`'s build has no externals at all, so this PR is where the build gains one.

Fallback order if it will not build:

1. **`bun-pty`** — pure Bun; verify it exposes resize and a real exit code/signal, not just a pipe.
2. **An E2B-SDK PTY shim** — a thin in-sandbox module over whatever pty surface the pinned `e2b` SDK exposes; verify the current API name and shape before committing to it.

Whichever ships, its version is pinned in `sandbox-daemon/package.json` and the choice is stated there. The fallback changes `pty/` internals only — the protocol below is unaffected.

**Pin Bun here.** Nothing in the repo pins a Bun version and the template installs whatever `bun.sh/install` serves, so a native addon that builds today can break on a template rebuild. Add `.bun-version` and have `e2b/build-template.ts` install exactly that.

---

## `terminal` channel frames

On `03a`'s envelope: `channel: WorkbenchChannel.Terminal`, `channelId: ptyId`. The map key `terminal:<ptyId>` comes from `toWorkbenchChannelKey`, which is also the ring-buffer key, so scrollback replay is the same mechanism every other channel uses. Schemas go into the existing `/* Workbench */` section of `src/lib/schemas.ts` as new options on `workbenchServerFrameSchema` / `workbenchClientFrameSchema`.

`TerminalClientFrameKind` / `TerminalServerFrameKind` (TS-only, `src/lib/enums/workbench.ts`):

| Direction | Kind | Payload |
|---|---|---|
| client | `open` | `{ worktreeId, cols, rows }` — ensure/attach the worktree's PTY |
| client | `input` | `{ data }` — raw bytes the user typed (never logged; see 04) |
| client | `resize` | `{ cols, rows }` |
| client | `close` | `{}` — detach this connection (the PTY survives for reconnect) |
| server | `output` | `{ data }` — decoded UTF-8 chunk |
| server | `exit` | `{ exitCode, signal }` — the shell process ended |
| server | `closed` | `{ reason }` — the PTY was torn down (worktree deleted, sandbox stop) |

---

## One PTY per worktree

`sandbox-daemon/pty/pty-manager.ts` keeps at most one PTY per worktree, spawned with `cwd` = the worktree path (`/home/user/repo` for `Main`) and a login-ish interactive shell that sources the hook below. `ptyId` is derived deterministically from `worktreeId`, so a reconnecting client attaches to the same PTY. The PTY outlives a dropped WebSocket — it is the candidate's shell session — and is torn down only when the worktree is deleted (`07`) or the sandbox stops.

The shell's environment uses the same explicit allow-list `06` specifies for the agent (`PATH`, `HOME`, `USER`, `SHELL`, `LANG`, `TERM`, and later `CLAUDE_CODE_OAUTH_TOKEN`). The `WORKBENCH_*` daemon secrets are not exported into it, so a candidate cannot trivially `echo` them — a hygiene measure, not a security boundary, since they own the sandbox. `03a` already relies on this: it is why the credential helper reaches the daemon over a Unix socket instead of holding the daemon token itself.

`pty/terminal-channel.ts` holds the frame handlers and is what `03a`'s `ws/channel-router.ts` dispatches into.

## Bytes, backpressure, resize, exit, scrollback

- **Output decode.** PTY output is UTF-8 chunks; `output` frames carry decoded text. Multi-byte sequences split across chunks are held in a small decoder buffer so xterm never receives half a codepoint.
- **Backpressure.** Output is coalesced into ~16 ms frames (a chatty build must not produce thousands of tiny frames), and if a socket's buffered amount exceeds `WORKBENCH_TERMINAL_BACKPRESSURE_MAX_BYTES` the manager pauses the PTY read until it drains — an unbounded `cat` of a large file cannot OOM the daemon.
- **Resize.** `resize { cols, rows }` calls the PTY's resize; the daemon debounces a drag.
- **Exit.** Process exit → `exit { exitCode, signal }`; the manager keeps the slot so a re-`open` respawns a fresh shell in the same worktree.
- **Scrollback replay.** `output` frames go through `03a`'s ring buffer, so a reconnect's `attach { channel: terminal, channelId: ptyId, lastSeq }` replays recent scrollback exactly like any other channel. The browser keeps its xterm instance mounted, so replay only needs to cover what was missed while disconnected, and a `replay_gap` degrades to a cleared-then-fresh terminal.

## The shell hook (wiring for `04`)

`e2b/shell-hook.sh` is sourced by the interactive shells the PTY spawns (via the shell rc the template installs; for bash a `bash-preexec`-style `preexec`/`precmd` pair, for zsh the native hooks). After each command returns to the prompt it writes one fire-and-forget line to `03a`'s local socket `POST /events`: `{ kind: "terminal_command", ptyId, command, exitCode, startedAt, endedAt }`. It never blocks the prompt — a dead daemon means a dropped line, not a hung shell.

This PR installs the hook and emits the line; `04` subscribes, redacts secrets, maps `ptyId → worktreeId`, and emits `terminal_command_executed`. The hook lives only in interactive PTY shells, so the agent's Bash subprocesses (`06`) do not source it — their commands are `agent_tool_used`, not terminal commands.

---

## Browser

### Components

In the workbench route's `components/`:

- **`terminal-drawer.tsx`** — the bottom drawer inside `02`'s center pane group; header (worktree name, clear), toggled by `Ctrl/Cmd+`` (backtick). It drives the existing `paneLayout.isTerminalOpen` flag in `src/stores/workbench-store.ts`, which `04` reads for its `terminal_toggled` event. This replaces the Terminal `PlaceholderPane`.
- **`workbench-terminal.tsx`** — an `@xterm/xterm` instance with `@xterm/addon-fit`. It sends `open`/`input`/`resize`/`close` and renders `output`. **One xterm instance per worktree, kept mounted and hidden across worktree switches**, because xterm scrollback cannot be rehydrated from React state — unmounting would lose the buffer the ring-buffer replay is not sized to fully reconstruct. The theme is derived from CSS variables via `getComputedStyle` on a token probe element and rebuilt on `next-themes` change (semantic tokens only, per the UI rules — no raw palette). A reconnect overlay covers the terminal while the connection status is `reconnecting`, and the terminal is disabled until bootstrap reports `ready`.

### Store and hook

`src/stores/workbench-store.ts` gains a `terminal` slice (per-worktree PTY view + the drawer's state), thin over a new pure `src/lib/helpers/workbench/reduce-workbench-terminal.ts`, following the same discipline as `03a`'s two reducers. `use-workbench-socket.ts` needs no structural change — it already replays `attach` for every channel key the page cares about; the terminal simply registers more keys.

`@xterm/xterm` and `@xterm/addon-fit` are new packages; the user approves installs.

---

## Schema changes

None. `03a` ships `assessment_worktree`; `04` ships the event table this PR's hook feeds.

## UI

- The bottom **terminal drawer** in the center pane, toggled by `Ctrl/Cmd+``; a reconnect overlay on the terminal. Semantic tokens, Phosphor icons, `cursor-pointer` on the toggle and header buttons.
- No recruiter-facing surface.

---

## Files added / changed

| File | Change |
|---|---|
| `sandbox-daemon/package.json` | the pinned PTY dependency |
| `sandbox-daemon/pty/{pty-manager,terminal-channel}.ts` | **new** — PTYs and the `terminal` frame handlers |
| `sandbox-daemon/ws/channel-router.ts` | dispatch the `terminal` channel |
| `sandbox-daemon/e2b/{build-daemon,build-template}.ts` | `--external` the PTY module; install and compile it in the template |
| `sandbox-daemon/e2b/shell-hook.sh` | **new** — `terminal_command` IPC line |
| `.bun-version` | **new** — pin the Bun the native addon is built against |
| `src/lib/schemas.ts` | `terminal` options on the client/server frame unions |
| `src/lib/enums/workbench.ts` | `TerminalClientFrameKind`, `TerminalServerFrameKind` |
| `src/lib/constants/workbench.ts` | `WORKBENCH_TERMINAL_*` (backpressure, coalesce, resize debounce) |
| `src/lib/helpers/workbench/{reduce-workbench-terminal,to-pty-id}.ts` | **new** — pure reducer, deterministic `ptyId` |
| `src/stores/workbench-store.ts` | **extend** — terminal slice |
| `.../workbench/components/{terminal-drawer,workbench-terminal}.tsx` | **new** — replaces the Terminal placeholder |
| `tests/unit/workbench/*.test.ts` | the terminal reducer; deterministic `ptyId` |

New packages: `@xterm/xterm`, `@xterm/addon-fit`, plus the chosen PTY library (daemon-only).

---

## Key decisions

- **Spike the PTY library before anything else.** It is a native addon under Bun and the entire PR rests on it; the fallback order is decided in advance so a failed spike costs a day, not the design.
- **One PTY per worktree with a deterministic `ptyId`**, so a reconnect attaches to the same shell rather than spawning a second one.
- **One xterm instance per worktree, kept mounted and hidden** across worktree switches, because xterm scrollback cannot rehydrate from React state.
- **Terminal output rides the same ring buffer as every other channel**, so reconnect scrollback needed no new mechanism.
- **The daemon secrets are not in the shell environment** — the reason `03a`'s credential helper goes through a Unix socket rather than holding the token.
- **The shell hook is fire-and-forget**; a dead daemon drops a line, never hangs the candidate's prompt.

## Rejected alternatives

- **Relay the terminal through Next/Hono over SSE.** Adds a stateful hop to every keystroke and a connection per stream; the direct WebSocket is why xterm is usable and why our deploys don't drop the session.
- **A fresh xterm instance per worktree switch.** Loses scrollback the ring buffer is not sized to rebuild.
- **A daemon-performed-push wrapper instead of a git hook** (decided in `03a`): the terminal pushes directly, so only a hook sees every push.
- **Logging terminal input frames.** Keystrokes are not the event; `04` records completed commands from the shell hook, which is both smaller and accurate.

## Verification

1. **The spike first**: in a sandbox built from the `03a` template, the chosen PTY library installs, compiles, and round-trips a shell. Nothing else in this PR is built until this passes.
2. `bun run check` passes (the daemon bundle now has an external) and the new unit tests pass.
3. Open a workbench-mode assessment: after bootstrap reports `ready` the drawer opens with `Ctrl/Cmd+`` and a prompt appears.
4. Type in the terminal: `output` streams; `top` renders and redraws on resize; `exit` closes the shell and a re-`open` respawns it in the same worktree.
5. **Backpressure**: `cat` a large file — the daemon's memory stays flat and the terminal stays responsive.
6. **Reconnect replays scrollback**: run `seq 1 200`, toggle the browser offline and back → the socket re-`attach`es and recent output is replayed without a full clear; force a gap (drop more than the ring size) → `replay_gap` clears then continues cleanly.
7. **End-to-end from the terminal**: `git commit` and `git push origin workbench/main` typed by hand succeed through `03a`'s credential helper, and the commit lands in `assessment_commit` with `is_candidate_authored = true`.
8. The shell hook writes one `terminal_command` line per command to the local socket (tail the daemon log); killing the daemon leaves the prompt responsive.

## Open questions

- **Second browser tab on `terminal`.** `06` fences the agent channel with `claimDriver` (last attach drives). The same fence is recommended for the terminal so one "Take over" moves the whole page, but this PR ships a single-driver terminal without the takeover UI; whether two tabs may each hold a live terminal is deferred to `06`'s fencing.
- **Which shell.** bash and zsh need different hook mechanisms; the template currently installs neither deliberately. Picking one (and installing it explicitly) is cheaper than supporting both.
- **Terminal command visibility.** Captured commands are company-visible under V2, same as prompts — the README lists this as a series-level open question and `09` decides it.
