# 10 — App preview

## Goal

Let the candidate run their app inside the sandbox and open it in their own browser. Today the terminal is a real shell with open egress, so `bun install && bun dev` already works; what is missing is a way to *see* it, because `localhost:3000` in the candidate's browser is their laptop, not the sandbox.

E2B already forwards every sandbox port to a public HTTPS host, and `02` relies on it for the daemon (`sandbox.getHost(WORKBENCH_DAEMON_PORT)` in `src/server/sandbox/e2b-sandbox-provider.ts`). So this PR is mostly wiring:

- the daemon notices which ports have something listening and tells the browser;
- the browser learns how to turn a port into that public origin, without a round trip per click;
- the header gets a **Preview** menu that opens a running server in a new tab;
- the template gains Node, because a repo whose `dev` script shells out to `node` does not run on Bun alone;
- three session events record when a server came up, went down, and was opened.

No new tables. One migration, for three `assessment_session_event_kind` values. No embedded preview pane in this PR (see Rejected alternatives).

## Depends on

- `02` — `SandboxProvider`, the E2B provider, `openWorkbench` and the socket-credential mint that already return `daemonUrl`, the template build, the idle-pause cron.
- `03a` — the daemon, the `control` channel, `ControlServerFrameKind`, the broadcaster and its per-channel ring buffer, `/bootstrap`'s worktree paths.
- `03b` — the PTY and `buildTerminalShellEnv`, which is where preview-friendly defaults go.
- `04` — the event kinds and payload schemas, `SESSION_EVENT_SOURCES_BY_KIND`, the daemon forwarder, and the temporary events page that shows the new kinds without changes.
- `06` — `useTelemetry()` for `preview_opened`, and the `<Toaster />` the "your app is running" nudge uses.
- Soft: `07`. A server is attributed to a worktree from its process's working directory. Before `07` there is only `Main`, so this degrades to every server belonging to it.

Nothing in `08` or `09` is required. The number is last only so no existing doc renumbers; after `06` it can land in any order relative to `07`–`09`.

---

## Shape of the flow

```text
 candidate terminal (PTY)            daemon (Bun, in sandbox)                 browser                       Next
 ────────────────────────            ────────────────────────                 ───────                       ────
 bun dev  ─► listens on :3000
                                     port watcher, every 2 s:
                                       read /proc/net/tcp{,6} (LISTEN rows)
                                       reduce-listening-ports → opened :3000
                                       inode → pid → comm, cwd → worktree
                                     emit preview_port_opened (daemon)
                                     control ports {ports:[…]} ─────────────► store.preview.ports
                                                                              toast "Your app is running on :3000"
                                                                              header Preview menu (badge 1)
                                                                              origin = template.replace("{port}", 3000)
                                                                              <a href target=_blank> ──► https://3000-<id>.e2b.app
                                                                              track preview_opened ────────► /api/workbench/telemetry
 Ctrl-C ─► socket closes
                                     two scans absent → closed :3000
                                     emit preview_port_closed {openMs}
                                     control ports {ports:[]} ──────────────► menu empties

 openWorkbench / mint access ────────────────────────────────────────────────────────────────────────►  provider.buildPortOriginTemplate(id)
                                                                              ◄── previewOriginTemplate  "https://{port}-<id>.e2b.app"
```

---

## Step 0: the spike

Four facts decide details below, and none can be read from the SDK. The spike runs in a real sandbox before any code:

1. **Does E2B forward a server bound to `127.0.0.1`?** If yes, the loopback warning below is deleted. If no, it stays, and `HOST=0.0.0.0` in the PTY env matters.
2. **Which common dev servers work through the forwarded host with no config?** Next (`next dev`, Turbopack), Vite, and a static `python3 -m http.server`: page load, HMR over the forwarded `wss://`, and Vite's `server.allowedHosts` check, which rejects an unknown `Host` header. Record whether `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` in the PTY env is enough to clear it.
3. **What does a request to a paused sandbox's port return?** Record whether it is an error page or an auto-resume, and whether `lifecycle` options change it.
4. **What listens with nothing started?** Record which ports appear in a fresh sandbox besides the daemon and envd: the Claude CLI, bun's inspector, and anything `05`'s `setup-token` opens. That decides whether the reserved-port list needs more than two entries.

Results go into this doc's Deviations section, as `04` did.

---

## Runtimes in the template

`sandbox-daemon/e2b/build-template.ts` installs Bun and the Claude CLI on E2B's base image, and nothing else. A `package.json` script that runs `next dev` resolves `next`'s `#!/usr/bin/env node` shebang, so `bun run dev` fails with no Node on `PATH`, and `npm` does not exist at all.

The template gains:

- **Node LTS**, from the official binary tarball pinned by version, as the template already pins Bun. Pinning keeps the image reproducible, which an apt repository does not.
- **`corepack enable`**, so a repo's `packageManager` field gets the pnpm or yarn it asks for, with no global install the candidate has to know about.

Other runtimes are a per-brief question (Open questions). The image grows by roughly Node's size. Existing sandboxes keep their old image until they are recreated.

The template's 2 vCPU / 2 GiB was sized for the daemon, a shell and the Claude CLI. A Turbopack dev server on top of an agent turn is the workload that will find the limit. Verification measures it, and raising memory is a one-line change in `Template.build`.

---

## Finding listening ports: the daemon's port watcher

`sandbox-daemon/preview/port-watcher.ts` polls every `WORKBENCH_PREVIEW_PORT_SCAN_INTERVAL_MS` (2 s). Each scan reads `/proc/net/tcp` and `/proc/net/tcp6` and keeps the rows in state `0A` (LISTEN). That sees every listener in the sandbox's network namespace: servers started from the terminal, and servers the agent starts through its Bash tool.

Why `/proc` and not `ss -ltnp`: `iproute2` is not guaranteed in the base image, and a text parser over `/proc` is a pure function that can be tested with fixtures.

**Pure pieces** (`src/lib/helpers/workbench/`, tested under `tests/unit/workbench/`):

| Helper | Does |
|---|---|
| `parse-proc-net-tcp.ts` | One `/proc/net/tcp{,6}` text → `ProcListeningSocket[]` (`{ port, address, inode }`). It decodes the little-endian hex address, including the IPv4-mapped form in `tcp6`. |
| `to-preview-bind-scope.ts` | An address → `PreviewBindScope.Loopback` (`127.0.0.0/8`, `::1`) or `PreviewBindScope.AllInterfaces` (`0.0.0.0`, `::`, anything else). |
| `reduce-listening-ports.ts` | `(state, scan) → { state, transitions }`. It dedupes a port seen on both `tcp` and `tcp6`, with the wider scope winning. It drops `WORKBENCH_PREVIEW_RESERVED_PORTS` (the daemon's `49152` and envd's `49983`). It emits `opened` on first sight, and `closed` only after `WORKBENCH_PREVIEW_PORT_CLOSE_SCANS` (2) consecutive scans without the port. |
| `to-preview-origin.ts` | `({ template, port }) → string`; substitutes `WORKBENCH_PREVIEW_PORT_PLACEHOLDER`. |

The two-scan close is what keeps a dev server restarting on a config change from producing a closed/opened pair every time.

**Attribution** runs only on `opened`, so its cost is paid once per server, not once per scan:

1. The socket's inode is looked up across `/proc/<pid>/fd/*` for pids owned by `user`, matching the `socket:[<inode>]` link.
2. `/proc/<pid>/comm` gives `processName`, such as `next-server` or `node`. `comm` is the 15-character executable name. `cmdline` is deliberately never read, because a command line can carry a secret and `comm` cannot.
3. `/proc/<pid>/cwd` is matched, longest prefix first, against the worktree paths the daemon already holds from `/bootstrap`. The match gives `worktreeId`, or null when the cwd is outside every worktree.

A pid that has exited between steps leaves `processName` and `worktreeId` null. The port is still reported.

**Outputs, per transition:**

- `opened` → emit `preview_port_opened` through the forwarder, and publish the full `ports` frame.
- `closed` → emit `preview_port_closed` with `openMs`, and publish the full `ports` frame.

The frame is **latest-value**: each one carries the complete list, never a delta. The watcher also republishes it whenever a socket attaches to `control`, so a reconnecting tab needs no replay and an evicted ring entry costs nothing.

---

## The `ports` control frame

`ControlServerFrameKind.Ports = "ports"`, added to `workbenchServerFrameSchema`:

```ts
payload: {
  ports: Array<{
    port: number;              // 1–65535
    bindScope: PreviewBindScope;
    processName: string | null;
    worktreeId: string | null;
    openedAt: number;          // epoch ms, daemon clock
  }>;
}
```

`ListeningPort` is the `z.infer` of the element schema. The browser sends nothing back; there is no client frame.

---

## Turning a port into a URL

E2B's host for a port is `<port>-<sandboxId>.<domain>`, which the SDK's `getHost` builds with no network call. It must stay that way: `Sandbox.connect` would **resume a paused sandbox** just to read a hostname.

- `SandboxProvider` gains `buildPortOriginTemplate(providerSandboxId: string): string | null`. The E2B implementation returns `https://{port}-<providerSandboxId>.<domain>`. It is pure, and it lives in the provider so the browser never learns E2B's format.
- **Drift guard.** Before returning, the implementation substitutes `WORKBENCH_DAEMON_PORT` and compares the result with the row's stored `daemonUrl`, which came from the SDK's own `getHost`. On a mismatch it logs and returns null, and the Preview menu hides rather than rendering links to the wrong host.
- `OpenWorkbenchResult` and `WorkbenchAccess` gain `previewOriginTemplate: string | null`. The template comes back from open, and again from every access re-mint, so a resume that changes nothing about the host costs nothing.
- The browser builds each origin synchronously with `toPreviewOrigin`, so every port renders as a real `<a href>`. Middle-click, copy link and "open in new window" all work, and no popup blocker is involved.

The template reveals nothing new: the browser already holds `daemonUrl`, which has the same sandbox id and domain in it.

---

## Preview-friendly defaults in the terminal

`buildTerminalShellEnv` (`03b`) gains two entries, both subject to the spike:

| Variable | Why |
|---|---|
| `HOST=0.0.0.0` | Servers that read `HOST` (Create React App, Nuxt, several others) bind every interface instead of loopback. Only needed if spike 1 finds loopback is not forwarded. |
| `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.<domain>` | Vite rejects an unrecognised `Host` header, and the forwarded host is unrecognised by construction. It is kept only if spike 2 confirms Vite reads it. |

The env is still built from scratch, per `03b`'s rule, so nothing from the daemon's own environment leaks in. A server the agent starts inherits the agent's environment instead (`06`'s `build-agent-env.ts`). `06` owns keeping the Claude token out of that, and this PR does not widen it.

---

## Frontend

**Store.** `workbench-store` gains a `preview` slice: `{ ports: ListeningPort[]; originTemplate: string | null }`.

- The `ServerFrame` reducer replaces `ports` wholesale on each `ports` frame.
- The existing access dispatches set `originTemplate`.
- `SocketClosed` clears `ports`, so a dead socket never shows a stale server as running.

**Header: `workbench-preview-menu.tsx`.** It sits beside the pane toggles, and uses the `DropdownMenu` shadcn already has installed.

- **Trigger.** A `Browser` icon button with a count `Badge` when ports are listening. It is hidden when `originTemplate` is null.
- **Items.** One per port, sorted ascending: `:3000 · next-server · Main`. Each is `DropdownMenuItem asChild` over `<a href={origin} target="_blank" rel="noopener noreferrer" className="cursor-pointer">`.
- **Loopback ports.** Only when spike 1 says they are not forwarded, a `Loopback` port renders as a disabled item with the hint "Listening on localhost only. Restart it with `--host 0.0.0.0`."
- **Empty state.** "Nothing is running yet. Start your app in the terminal, for example `bun dev`."

**Nudge.** A toast (`06`'s Toaster) fires the first time each port opens in a page session: "Your app is running on port 3000", with an **Open** action that is the same anchor. It fires once per port per mount, not on every reconnect's republished frame, so the component keeps the set of ports it has already announced.

**Telemetry.** The anchor's `onClick` and `onAuxClick` call `useTelemetry().track({ kind: PreviewOpened, payload: { port } })` with the active worktree id. The event is forgeable, since it comes from the browser, and harmless: nothing is scored on it.

---

## Session events

Three new `AssessmentSessionEventKind` values. Each is declared in both the `pgEnum` and the TS enum, with its payload in `sessionEventInputSchema` and its source in `SESSION_EVENT_SOURCES_BY_KIND`:

| Kind | Source | WT | AS | Payload |
|---|---|---|---|---|
| `preview_port_opened` | daemon | O | – | `{ port: int, bindScope: PreviewBindScope, processName: string \| null }` |
| `preview_port_closed` | daemon | O | – | `{ port: int, openMs: int }` |
| `preview_opened` | browser | O | – | `{ port: int }` |

`WT` is optional because a server outside every worktree has no worktree to name. `processName` passes `04`'s NUL and well-formedness guard like every payload string.

These events also fill a gap in `terminal_command_executed`: a `bun dev` that runs all session only produces its command row when it exits, but `preview_port_opened` records the moment it came up. `09` can later read "ran the app before pushing" from the pair. This PR adds no metric.

`PreviewBindScope` (`loopback`, `all_interfaces`) is TS-only: it is validated inside a jsonb payload, not stored as a column.

**Disclosure.** V2's `seen` list gains one line: "when you ran a local server in the workbench and opened its preview (the port and program name, never its pages or traffic)". V2 is not yet the version shown (`ASSESSMENT_VISIBILITY_DISCLOSURE_VERSION` is still `V1`), so it is amended in place. If V2 has gone live by the time this PR starts, the line becomes V3 instead, per the versioning rule.

---

## Lifecycle and cost

- **Pause.** E2B's pause snapshots process memory, so a running dev server survives pause/resume, and the host is the same afterwards because it is derived from the sandbox id.
- **Recreate.** A recreate after `gone` starts a new box with a new id. The server is gone, the new access mint returns a new template, and the candidate starts the server again.
- **Idle pause is unchanged.** `recordDaemonHeartbeat` counts a sandbox as busy while a browser socket is connected or a turn is running. Preview traffic does not count, so a candidate who closes the workbench tab and keeps only the preview tab open is paused after `WORKBENCH_IDLE_PAUSE_MS`, and the preview stops answering. That is deliberate. Counting a listening server as activity would let a forgotten `bun dev` keep a box alive, and paid, indefinitely. The empty-state copy says to keep the workbench open.
- **Freeze.** It terminates the sandbox, and every preview with it.

---

## Security posture

- **Preview hosts are public capability URLs.** E2B's default is public traffic to every forwarded port, with the unguessable sandbox id as the only secret in the URL. That is already true of the daemon's port today, which is why the daemon checks its own token. A preview has no token: anyone holding the link can load the candidate's app while the sandbox runs. The app is the candidate's own code running on the candidate's own data, so v1 accepts this, and the candidate is the only person the link is shown to.
- **No daemon secrets reach a preview.** Terminal-started servers inherit `03b`'s from-scratch env, which has none of the daemon's secrets.
- **Our app is not exposed.** The preview is a different registrable domain (`e2b.app`), opened `noopener noreferrer`, so it shares no cookies or storage with our origin, and cannot script the workbench tab.
- **The watcher reads metadata only.** It reads socket tables and `comm`/`cwd`, never `cmdline`, request bodies or traffic.

---

## Schema changes

- `assessment_session_event_kind` `pgEnum` gains `preview_port_opened`, `preview_port_closed`, `preview_opened`. The TS enum gains the same three with identical strings.
- No new tables, columns or indexes.

Run `bun run db:generate` and then `bun run db:migrate` after the schema edit.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | three `assessment_session_event_kind` values |
| `src/lib/enums/workbench.ts` | `AssessmentSessionEventKind` +3, `ControlServerFrameKind.Ports`, new `PreviewBindScope`, `WorkbenchDispatchKind` for the preview slice if the frame reducer needs one |
| `src/lib/constants/workbench.ts` | `WORKBENCH_PREVIEW_PORT_SCAN_INTERVAL_MS` (2 000), `WORKBENCH_PREVIEW_PORT_CLOSE_SCANS` (2), `WORKBENCH_PREVIEW_RESERVED_PORTS`, `WORKBENCH_PREVIEW_PORT_PLACEHOLDER` (`"{port}"`); three `SESSION_EVENT_SOURCES_BY_KIND` entries |
| `src/lib/constants/assessments.ts` | the V2 disclosure line |
| `src/lib/schemas.ts` | `listeningPortSchema`, the `ports` server frame, three payload schemas |
| `src/lib/types/workbench.ts` | `ProcListeningSocket`, `ListeningPortsState`, `ListeningPortTransition`, the preview slice; `previewOriginTemplate` on `OpenWorkbenchResult` and `WorkbenchAccess` |
| `src/lib/helpers/workbench/parse-proc-net-tcp.ts`, `to-preview-bind-scope.ts`, `reduce-listening-ports.ts`, `to-preview-origin.ts` | **new**: pure, tested |
| `src/lib/helpers/workbench/build-terminal-shell-env.ts` | the two preview defaults the spike keeps |
| `src/server/sandbox/sandbox-provider.ts`, `e2b-sandbox-provider.ts` | `buildPortOriginTemplate` with the drift guard |
| `src/server/services/workbench/open-workbench.ts`, `refresh-workbench-access.ts` | return `previewOriginTemplate` |
| `sandbox-daemon/preview/port-watcher.ts` | **new**: poll, attribute, emit, publish |
| `sandbox-daemon/index.ts`, `ws/channel-router.ts` | start the watcher; republish `ports` on `control` attach |
| `sandbox-daemon/e2b/build-template.ts` | Node LTS (pinned tarball) and `corepack enable` |
| `src/stores/workbench-store.ts` | the `preview` slice |
| `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/workbench-preview-menu.tsx` | **new** |
| `…/workbench/components/workbench-header.tsx` | mount the menu |
| `tests/unit/workbench/` | `parse-proc-net-tcp` (IPv4, IPv6, IPv4-mapped fixtures), `reduce-listening-ports` (dedupe, reserved ports, the two-scan close, restart without flapping), `to-preview-bind-scope`, `to-preview-origin`, the drift guard |

---

## Key decisions

**Detect, don't ask.** The candidate never types a port. `/proc` sees every listener, including the ones the agent starts, which a "which port?" input would miss exactly when the agent is doing the work.

**The provider owns the URL format; the browser gets a template.** One pure provider method, one substitution in the browser, and plain anchors. That beats a server action per click, which would need a network round trip before `window.open` and runs into popup blockers.

**New tab, not a pane.** A new tab works with every app, keeps the candidate's app on its own origin, and costs no shell layout. The pane is a follow-up once the spike says which apps survive being framed.

**The frame is latest-value.** Each `ports` frame is the whole list and is republished on attach, so the browser holds no delta logic and a reconnect is self-healing.

**Idle pause stays blind to preview traffic.** Cost control wins over the one case, the candidate living in the preview tab with the workbench closed, and the copy says so.

---

## Rejected alternatives

| Alternative | Why not |
|---|---|
| An embedded `<iframe>` preview pane | The preview origin is third-party to ours, so browsers partition or block its cookies, and any login flow in the candidate's app breaks. Apps that send `X-Frame-Options` or `frame-ancestors` refuse to render at all. The shell has no room for a fourth pane before `08` settles the layout. A follow-up, not never. |
| A daemon reverse proxy with its own auth | It would fix loopback binding and make previews private, but it rewrites `Host`, breaks apps and HMR clients that assume their own origin, and puts every asset request through the event loop that also carries terminal bytes. Revisit if a brief needs private previews. |
| `allowPublicTraffic: false` plus E2B's traffic access token | The token is a request header, and a browser navigation cannot send one. |
| Relaying preview traffic through Next | It puts the candidate's app traffic, bandwidth and failure modes on our servers, against the series' rule that our servers never relay the interactive plane. |
| A "which port?" input | The agent starts servers too. Detection is cheap and exact. |
| `ss -ltnp` | Not guaranteed in the base image, and not testable as a pure function. |
| Counting a listening server as activity for idle pause | A forgotten dev server would keep a paid sandbox alive indefinitely. |
| Reading `/proc/<pid>/cmdline` for a richer label | Command lines can carry secrets; `comm` cannot. |

---

## Verification

1. **Spike (step 0)**, recorded in this doc before code.
2. **`bun run check`**: the new pure helpers and their fixtures, and typecheck across the app and the daemon bundle.
3. **Template.** Rebuild with `bun run build:template` in `sandbox-daemon/`, recreate a sandbox, and confirm `node -v`, `npm -v` and `corepack pnpm -v` in the terminal.
4. **Needs the running stack, with cloudflared:**
   - **Next.** `npx create-next-app` or a Next brief repo, then `bun dev`. The toast appears within ~2 s and the header badge reads 1. **Open** loads the app at `https://3000-<id>.e2b.app`, and an edit hot-reloads.
   - **Vite.** `bun create vite` then `bun dev`. The page loads with no "Blocked request" error, and HMR works.
   - **Loopback.** `python3 -m http.server --bind 127.0.0.1 8000` behaves as spike 1 found: either it opens, or it shows the loopback hint.
   - **Restart.** Editing `next.config` restarts the server with no closed/opened pair on the events page.
   - **Agent.** Asking the agent to start the server makes the port appear, attributed to the right worktree.
   - **Stop.** Ctrl-C removes the item within ~4 s, and `preview_port_closed` carries a plausible `openMs`.
   - **Pause and resume.** The same link works after resume. After a recreate, the old link is dead and the menu is empty until the server is restarted.
   - **Closed workbench.** With the workbench tab closed, the sandbox pauses after 15 minutes and the preview stops answering, as documented.
   - **Events page.** `/org/…/assessments/<id>/events` shows the three new kinds with readable payloads.
   - **Memory.** Run `next dev` and an agent turn at once and watch the box's memory. Raise `memoryMB` if it approaches the ceiling.

---

## Open questions

- **Should the company see the live app?** The org assessment page could list preview links while the sandbox runs. The daemon's `preview_port_opened`/`closed` events already say which ports are up, so no new plumbing is needed. But it is a live window into a candidate's work in progress, which V2's "not seen: a live feed of your activity" spirit argues against, and a reviewer's traffic might resume a paused sandbox, depending on spike 3. Currently: candidate-only.
- **Runtimes beyond Node and Bun.** A Python or Go brief needs its toolchain in the image. The options are one fat template, or a per-brief template id on `assessment_brief` next to `environment`. The second is a schema change and a template per stack, so it waits for the first non-JS brief.
- **Private previews.** If a brief's app handles anything sensitive, public capability URLs stop being acceptable, and the daemon proxy from Rejected alternatives becomes the design.
- **An embedded pane.** After `08`, and after the spike says which common stacks can be framed.
