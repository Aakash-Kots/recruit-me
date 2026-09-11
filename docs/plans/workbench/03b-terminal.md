# 03b — Terminal

> `03a` and `03b` together are the `03` that `04`–`09` depend on. [`03a-daemon-protocol-git.md`](./03a-daemon-protocol-git.md) ships the daemon, the WebSocket envelope and its auth, the `control` channel, the Hono daemon API, and everything git. `03b` adds the PTY and the browser terminal on top of them. Where an earlier doc says "03", read "03a + 03b".

## Goal

Give the candidate a real terminal in the browser: one PTY per worktree inside the sandbox, a `terminal` channel on the WebSocket `03a` built, and an `@xterm/xterm` drawer in the center pane. After this PR the deployment described in the README PR index — "a browser terminal on a real clone" — actually exists.

It also installs the shell hook `04` consumes, so terminal commands become behavioral events without reopening this PR.

## Depends on

- [`03a-daemon-protocol-git.md`](./03a-daemon-protocol-git.md) — the daemon process, the bundled build, the frame envelope and its schemas, the ring buffer, `attach`/`replay_gap`, close codes, the `control` channel, the Unix IPC socket (`POST /events`), the clone at `/home/user/repo`, and the default `assessment_worktree` row whose `path` the PTY uses as its `cwd`.
- [`02-sandbox-platform.md`](./02-sandbox-platform.md) — the resizable pane shell the drawer mounts into, and the Terminal pane's placeholder this PR replaces.

---

## Deviations from this doc, as built

Ten of this doc's decisions changed on contact with the code. The wire protocol below is otherwise as written; `04` and `06` can read the frame tables as shipped, with the two corrections noted in 3 and 9.

### 1. `bun-pty`, not `node-pty`

`node-pty` does not work under Bun and no spike would have changed that: Bun's `new net.Socket({ fd })` cannot **read** from an existing fd, which is exactly how `unixTerminal.js` reads the pty master (microsoft/node-pty#748 → `TypeError: this._socket.write is not a function`; oven-sh/bun#7362). `bun-pty@0.4.10` (MIT, pinned exactly) replaces it: a `bun:ffi` `dlopen` over a Rust `portable-pty` shim with prebuilt `.so` for linux x64/arm64 × glibc/musl, a node-pty-shaped API, and `env` passed as the **complete** environment to the Rust side — which is the explicit allow-list this doc wants, for free. It also already runs `TextDecoder(…, { stream: true })`, so the "hold a small decoder buffer" requirement is satisfied by the library; do not re-implement it. It ships its own `.d.ts`, so no hand-written declaration was needed.

### 2. Backpressure cannot pause the PTY

`bun-pty`'s read loop always drains the pty master and exposes no pause, so "pause the PTY read until the socket drains" is not implementable. The bound moves to the daemon→browser boundary: a per-PTY pending buffer capped at `WORKBENCH_TERMINAL_PENDING_MAX_CHARS` that **drops from the front** and counts what it dropped, plus a publish gate on `getBufferedAmount()`. The accepted failure mode is drop-oldest with an explicit `truncated` frame, not unbounded memory. Under a sustained firehose the candidate loses the middle of the stream, is told how many characters vanished, and keeps a correct tail.

### 3. `ptyId === worktreeId`, and `open` carries no `worktreeId`

One PTY per worktree, and `04` needs `ptyId → worktreeId`; with identity that mapping is free and a `fromPtyId` that can fail never has to exist. So the `open` payload in the table below is `{ cols, rows }` — the id is the envelope's `channelId`. `04` should read `ptyId` as a worktree id directly.

### 4. A fourth server frame kind, `truncated`

`truncated { droppedChars }` is its own frame rather than a field on `output` or injected marker text, so the browser can call `term.write(data)` unconditionally. A drop can land mid-escape-sequence, so it is also the browser's cue to write `\x1b[0m` before its marker line.

### 5. Failures arrive as `closed`, not as a control `error`

`TerminalClosedReason` ships exactly three values — `not_ready`, `worktree_unknown`, `spawn_failed`. `not_ready` is the retryable one: bootstrap has not handed the daemon its worktree paths yet. Publishing on the terminal channel is both more precise than `03a`'s `publish(CONTROL_CHANNEL_REF, …)` and avoids fanning one socket's error to every control-attached socket. `07` adds `worktree_deleted` when it has a caller.

### 6. `use-workbench-socket.ts` changed structurally

It returned `void`, kept the `WebSocket` in effect-local scope, looped a hardcoded `[WorkbenchChannel.Control]` in `sendAttachments`, and hardcoded `channelId: null` in `handleMessage` — there was no send path at all. It now returns a `WorkbenchSocketHandle` (`send`, `subscribeChannel`), holds the socket in a ref so `send` is referentially stable across reconnects, replays every registered channel's `attach` on open, and routes each frame to its channel listener **before** the store dispatch so xterm paints in the task the frame arrived in.

### 7. One xterm per worktree, constructed late

xterm 6's typings require `term.open(parent)` to run on a parent that is visible and has dimensions, so the terminal cannot be opened on a detached div. Sessions live in a `useRef<Map<…>>` on `WorkbenchShell`; a miss creates only the `hostElement`, and the `Terminal` is constructed inside the first `ResizeObserver` callback reporting a non-zero box. Remounting is `appendChild` + `fit()` + `refresh()` + `scrollToBottom()`; unmount is `remove()` and `disconnect()`, never `dispose()`.

### 8. `Ctrl+\``, not `Cmd+\``, on every platform

On macOS `Cmd+\`` is an OS window-cycling shortcut that Chrome and Safari consume before the page sees `keydown` — which is why VS Code uses `Ctrl+\`` there too. The listener is on `window` in `workbench-shell.tsx` (the drawer is unmounted in exactly the state the chord must work from) and `attachCustomKeyEventHandler` returns `false` for the same chord so xterm neither writes `\x1c` nor calls `preventDefault` on our behalf.

### 9. The shell hook sends `commandBase64`, not `command`

JSON-escaping arbitrary shell text in bash is a bug factory: quotes, backslashes and newlines are handleable, but any other control character or invalid UTF-8 produces a line `04` must throw away. `base64` is in coreutils and makes the class of bug impossible, so `04` decodes before `redactSecrets`. Timestamps are epoch-millisecond numbers, not ISO strings, since bash 5.1's `EPOCHREALTIME` produces them without a fork and `04` computes `occurredAt`/`durationMs` anyway. The mechanism is `bash-preexec` at a pinned tag rather than a hand-rolled `DEBUG` trap, which fires per *simple* command and only sees the expanded one.

### 10. A third dispatch kind, `TerminalRestartRequested`

The doc's reducer table had `TerminalOpenSent` and `TerminalViewed`. The exit banner's Restart button is a third transition: it clears the exit fields and returns the pty to `Idle` so the open effect fires again, which is a different move from recording that an `open` was just sent.

### The spike was waived

Phases 0a/0b were run only as far as **0a, locally on darwin**: a prompt, `READY=wt_spike`, `80`, then `120` after `pty.resize(120, 40)` (proving a real `TIOCSWINSZ`), then `1` from `env | grep -c WORKBENCH` (only `WORKBENCH_PTY_ID` survived the allow-list), then `EXIT 0`. **The linux/E2B leg is unverified**: whether `bun:ffi` `dlopen` finds `librust_pty.so` inside the microVM, and whether the in-image `bun add bun-pty` reaches npm over the E2B build network, are both still open. `BUN_PTY_LIB` is set in the image env to short-circuit `bun-pty`'s `import.meta.url`-walking resolution, which is the most likely failure. If the in-image install cannot reach npm, `.copy("node_modules/bun-pty", …)` is the fallback — the package ships every platform's prebuilt, so a macOS checkout still carries `linux-x64-gnu`.

### One implementation detail worth keeping

`onExit` **drains** the pending buffer in a loop rather than calling the coalescing flush once, and deliberately skips the backpressure gate while doing it. A single flush publishes at most one `WORKBENCH_TERMINAL_OUTPUT_FRAME_MAX_CHARS` frame, so with more pending the `exit` frame would overtake its own output and a command that printed a screenful would read as one that printed nothing. The slot is kept after exit so `seq` on that channel stays monotonic.

---

## PTY choice: spike before building

> Superseded by deviations 1 and 2 and by *The spike was waived* above: the library is `bun-pty`, `.bun-version` shipped as described, and only the local half of the spike was run. The reasoning below is kept because the fallback ladder still applies if the E2B leg fails.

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
