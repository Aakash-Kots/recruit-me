# 03a — Daemon, protocol, and git

> `03a` and `03b` together are the `03` that `04`–`09` depend on. `03a` ships the daemon runtime, the WebSocket envelope and its auth, the `control` channel, the Hono daemon API, and everything git. [`03b-terminal.md`](./03b-terminal.md) adds the PTY and the xterm drawer on top of them. Where an earlier doc says "03", read "03a + 03b".

## Goal

Stand up the process that makes a sandbox usable and the wire that reaches it. This PR ships the **workbench daemon** (a Bun app bundled into the E2B template), the **WebSocket protocol** the browser speaks to it directly, and everything **git**: the bootstrap clone into `/home/user/repo`, the candidate's commit identity, an on-demand credential helper that never writes a token to disk, and the default worktree row the whole series builds on.

It also lays the seams the next PRs slot into without reopening this one: `03b` adds the `terminal` channel and the PTY; `04` fills `sandbox-daemon/telemetry/`, adds `POST /telemetry`, and consumes the git-hook IPC this PR installs; `06` defines the `agent` channel on the envelope this PR designs, adds `claimDriver` to `attach`, and extends `/bootstrap` with `agentSessions`. Every one of those is an extension point here, never a rewrite.

After this PR a candidate can open a workbench-mode assessment and watch a real clone complete, and a commit pushed from that clone lands in `assessment_commit` as theirs. After `03b` they can drive it from a browser terminal.

## Depends on

- [`02-sandbox-platform.md`](./02-sandbox-platform.md) — shipped. `assessment_sandbox`, the `SandboxProvider`/E2B create-resume-pause-terminate seam, `openWorkbench` (the server action this PR extends to mint an access token and ensure the default worktree), `E2B_WORKBENCH_TEMPLATE_ID`/`E2B_API_KEY`/`WORKBENCH_DAEMON_SECRET`, the gated `(workbench)` layout, and the resizable pane shell.
- Existing code, all verified:
  - `src/server/github/app-auth.ts` → `createInstallationToken({ installationId, repositoryNames })` for scoped 1-hour git credentials. `repositoryNames` are **bare** names, so split `fullName` on `/`.
  - `src/server/services/assessments/helpers.ts` → `findAssessmentGithubContext` already returns `{ repository, installationId }` where `installationId` is GitHub's **numeric** id, which is exactly what `createInstallationToken` wants. Do not re-derive it.
  - `src/server/github/install-state.ts` — the versioned signed-token precedent (`v1.<payload>.<hmac>`, TTL in the payload, decode returns null rather than throwing).
  - `src/server/services/workbench/helpers.ts` → `buildSandboxEnvs`, `generateDaemonToken`, `hashDaemonToken`, `findLiveSandbox`, `touchSandboxActivity` — all shipped by `02`.
  - `workers/activities/assessment-activity/apply-push-webhook.ts`, `ingest-assessment-commits.ts`, `src/lib/helpers/assessments/to-assessment-commit.ts` — the author-vs-pusher chain.
  - `server/middleware/auth.ts` (`AuthEnv` precedent), `server/index.ts` (route mounting).
  - `scripts/dev/forward-github-webhooks.ts` + `run-dev-stack.ts` (the dev-launcher pattern this PR mirrors).
  - `createAuthenticatedAction`, `findAssessmentForCandidate`, `DbOrTransaction`, and `src/lib/helpers/search/reduce-search-terminal.ts` (the pure-reducer store discipline).

---

## Deviations from the original `03`

The single `03-daemon-terminal-git.md` was split into `03a`/`03b` and six of its decisions changed on contact with the code. `06` quotes the envelope verbatim, so deviation 1 in particular must be read before `06` is built.

### 1. The envelope carries `channel` + `channelId`, not `"terminal:<id>"`

The original sketch could not be constructed. `z.discriminatedUnion("channel", [...])` with a `z.string().startsWith("terminal:")` option throws at module load on zod 4 (`Invalid discriminated union option at index "1"`) — a discriminator must be a literal. The envelope therefore carries a literal `channel` plus a separate parameterized `channelId`:

```ts
{ v: 1, channel: WorkbenchChannel.Control,  seq, kind, payload }              // control
{ v: 1, channel: WorkbenchChannel.Terminal, channelId: ptyId, seq, kind, payload }   // 03b
{ v: 1, channel: WorkbenchChannel.Agent,    channelId: agentSessionId, ... }         // 06
```

The wire string `terminal:<ptyId>` survives as the **ring-buffer and store map key**, produced by the pure helper `toWorkbenchChannelKey({ channel, channelId })`. `attach`'s payload becomes `{ channel, channelId, lastSeq }`, and `claimDriver` is still an optional field on it, so `06` is still not a breaking change.

### 2. The credential helper talks to the daemon over a Unix socket, not to Hono

The original had `git-credential-workbench` call Hono directly with the daemon token. It cannot: git runs as the candidate, so `WORKBENCH_DAEMON_TOKEN` would have to be in the candidate's shell environment — the exact thing `02`'s `buildSandboxEnvs` comment says it avoids ("command-scoped rather than sandbox-scoped so the terminal 03 opens never inherits them"). It cannot use the daemon's HTTP port either, because E2B forwards `49152` publicly.

So the daemon opens a local Unix socket at `/home/user/.workbench/daemon.sock` (`Bun.serve({ unix })`, verified working with `curl --unix-socket`), and the helper is a handful of lines of shell. The daemon holds the token and proxies to Hono. This also unifies the original's "local IPC socket": one socket, `POST /git-credentials` (request/response) and `POST /events` (fire-and-forget, what the git hook writes and what `03b`'s shell hook and `04` extend).

### 3. The daemon shares `src/lib`, as a bundled artifact

`02` shipped the daemon as a standalone package with zero shared imports. That was right for a health check and wrong for a protocol that `03b`, `04`, `06` and `08` all extend — four more PRs of hand-mirrored zod schemas is drift waiting to happen. `sandbox-daemon/tsconfig.json` gains `"@/*": ["../src/*"]`, the daemon is bundled with `bun build --target=bun`, and only the bundle ships into the image.

### 4. Stage boundaries shift slightly; the enum values do not

Git config must exist *before* the clone (the credential helper is what authenticates it), so `cloning` covers "write global config + helper, then clone" and `configuring_git` covers "repo-local identity + install the `reference-transaction` hook". `WorkbenchBootstrapStage`'s values are unchanged, so `04`'s `sandbox_booted` payload is unaffected.

### 5. `createdFromSha` comes from `assessment_repository.baselineSha`

The row is created by Next before the daemon has cloned anything, and a daemon→Next callback just to report a SHA is not worth an endpoint. `baselineSha` *is* the head of `origin/<defaultBranch>` for a repo only the candidate pushes to. The column is nullable, so a null baseline is fine. `07` can revisit when it creates worktrees from arbitrary points.

### 6. `POST /git-credentials` takes no body

The original's table showed `{ repository }` but its prose said the body is ignored and the repo comes from the authenticated row. The prose wins: no body, no `zValidator`, nothing a caller can influence.

---

## Topology of this PR

```text
 browser (workbench page)                          E2B sandbox
 ────────────────────────                          ─────────────────────────────────────
 use-workbench-socket.ts                           sandbox-daemon (Bun, bundled artifact)
   │  1. openWorkbench() ─────► Next server action │  ws/  Bun.serve upgrade + token verify
   │     { sandboxStatus, daemonUrl, accessToken } │  ├─ channel-router → ring buffer (≈500/ch)
   │                                               │  ├─ git/  clone, identity, cred helper
   └─ 2. wss://<daemonUrl>/ws?token=<accessToken> ─┼─►│  ├─ bootstrap/ GET /bootstrap → materialize
       control: bootstrap progress, status         │  ├─ ipc/  unix socket ◄─ cred helper, git hook
       (terminal 03b · agent 06 · fs 08 reserved)  │  ├─ hono-client/  bearer daemon token
                                                   │  └─ telemetry/  (empty; 04 fills)
 reconnect: refreshWorkbenchAccess() ─► fresh token│            │ git push
                                                   │            ▼
 Hono :4000  /api/workbench/daemon (sandbox-auth) ◄┼─ /bootstrap · /git-credentials · /heartbeat
   GET /bootstrap  POST /git-credentials  POST /heartbeat       GitHub ─► webhooks ─► 04/07 ingest
```

Two authentication planes, deliberately different (README topology): the **browser→daemon** WebSocket is guarded by a short-TTL HMAC **access token** minted by a Next server action; the **daemon→Hono** calls are guarded by the long-lived per-sandbox **daemon token** injected at create. The browser never holds the daemon token; the daemon never holds a session cookie. The "web app never fetches Hono" rule survives — the browser talks to Next (server actions) and to the daemon (the one documented WebSocket exception), never to Hono.

---

## The daemon

### Module layout (`sandbox-daemon/`)

Its own app with its own `package.json`, importing only bundle-safe `src/lib/**` from the main repo (schemas, enums, types, the access-token codec, the pure helpers). No `src/server/**`, no `import "server-only"`, no infra clients — the repo rule that keeps `src/lib/` client-safe is exactly what keeps it daemon-safe.

| Path | Role |
|---|---|
| `index.ts` | Entry: read injected env, open the Unix socket, start `Bun.serve` (WS upgrade + `GET /health`), run bootstrap, start the heartbeat loop. |
| `version.ts` | `DAEMON_VERSION`, read from a build-time `--define`. |
| `daemon-env.ts` | `readDaemonEnv()`: read the injected `WORKBENCH_*` vars once at start and fail loudly on a missing one, so a misconfigured box dies at boot rather than mid-clone. |
| `ws/server.ts` | The `Bun.serve` `fetch` upgrade and `websocket` handlers. |
| `ws/authenticate-upgrade.ts` | Verify the access token against the injected derived secret; decide the connection's fate before it is registered. |
| `ws/channel-router.ts` | Parse each client frame with `workbenchClientFrameSchema`, dispatch by `channel` + `kind`; drop and count malformed frames. |
| `ws/broadcast.ts` | Owns the ring-buffer state, assigns `seq`, sends to attached connections, answers `attach` replay. |
| `ws/connection.ts` | Per-connection state: attached channels and their delivered `seq`. `06` adds the driver claim here. |
| `bootstrap/run-bootstrap.ts` | `GET /bootstrap`, drive the stages, broadcast `control` progress, emit `sandbox_booted` (04's kind) at `ready`/`failed`. |
| `git/run-git.ts` | `runGit` / `succeedsGit`: the single spawn point for git, so every invocation shares `GIT_TERMINAL_PROMPT=0` and one stderr-carrying error path. |
| `git/bootstrap-clone.ts` | Global config + helper, clone, repo-local identity, the `reference-transaction` hook, materialize every `active` worktree (in-place checkout for the default, `git worktree add -B` for the rest, so `07` need not reopen the daemon). |
| `hono-client/hono-client.ts` | A typed `fetch` wrapper: base `WORKBENCH_API_PUBLIC_URL`, `Authorization: Bearer <daemonToken>`, `{ data }`/`{ error }` parsing, retry/backoff. |
| `ipc/local-socket-server.ts` | `Bun.serve({ unix })`: `POST /git-credentials` (request/response) and `POST /events` (fire-and-forget). `04` subscribes to the latter. |
| `pty/` | `03b`. |
| `telemetry/` | Empty placeholder. `04` adds `telemetry-forwarder.ts`, `terminal-command-events.ts`, `branch-push-events.ts`. |
| `e2b/` | Template build, the daemon bundle build, the `git-credential-workbench` helper, and the `reference-transaction` hook template. |

### Build vs run-from-source: bundle

The daemon is **bundled** at template-build time — `bun build sandbox-daemon/index.ts --target=bun --outfile dist/daemon.js` — and only `dist/daemon.js` is baked into the image. Reasons:

- **The `@/` alias resolves at build time.** Bun's bundler honours `sandbox-daemon/tsconfig.json` `paths` (`"@/*": ["../src/*"]`) — verified. Running from source would need the whole `src/` tree copied into the image and the alias resolved at runtime, and one stray import could pull a `server-only` module into the candidate's sandbox.
- **Tree-shaking enforces the boundary.** The bundle contains only the `src/lib/**` code actually reached. If a build ever pulls in `node:`-only or infra code it fails at build — which is why `scripts/check.sh` runs both the daemon typecheck and the daemon build, so it fails in CI rather than at runtime in a candidate's sandbox.
- **The version is a build fact.** `--define 'process.env.DAEMON_VERSION="<pkg version>+<short sha>"'` inlines the literal (verified), so `version.ts` is `process.env.DAEMON_VERSION ?? "dev"`. It flows through `POST /heartbeat` into `assessment_sandbox.daemonVersion`, which `02` created and nothing has written yet; `04`'s "version skew degrades to one missing kind" story depends on the server knowing which daemon a sandbox runs.

`03b` adds `--external` for its native PTY module; `03a` bundles with no externals at all and therefore carries no native-module risk.

### Injected environment (set by `02`'s create path, into process env only)

Never in template start-commands, which snapshot before create-time envs exist. All are secrets or ids; everything mutable comes from `/bootstrap`.

| Var | Use | Status |
|---|---|---|
| `WORKBENCH_DAEMON_TOKEN` | Plaintext per-sandbox token; sha256 of it is the stored `daemonTokenHash`. Bearer for Hono. | `02` |
| `WORKBENCH_ACCESS_SECRET` | The derived per-sandbox secret `HMAC-SHA256(WORKBENCH_DAEMON_SECRET, sandboxId)`; verifies access tokens at the WS upgrade. | `02` |
| `WORKBENCH_ASSESSMENT_ID`, `WORKBENCH_SANDBOX_ID` | Identity, so the first `/bootstrap` and `/heartbeat` need no discovery. | `02` |
| `WORKBENCH_DAEMON_PORT` | The port `Bun.serve` binds and E2B forwards. | `02` |
| `WORKBENCH_API_PUBLIC_URL` | Hono origin reachable from the sandbox. | **`03a` adds** |

The **root** `WORKBENCH_DAEMON_SECRET` never enters a sandbox — see *Access token*.

---

## The WebSocket protocol

### Envelope

Schemas in `src/lib/schemas.ts` (per the all-schemas rule), so the daemon, the socket hook, and the store reducers share one definition. Server→client frames carry a per-channel `seq`; client→server frames carry a `requestId` an `error` frame echoes. Payloads are nested under `payload`, so a frame naming another channel does not collide with the envelope's own `channel`. The outer union discriminates on the literal `channel`; each option's body is itself a union on `kind`.

```ts
export const workbenchServerFrameSchema = z.discriminatedUnion("channel", [
  // control — every option repeats `channel: z.literal(Control)` so the outer
  // union can discriminate through the inner one.
  z.discriminatedUnion("kind", [
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      seq: z.number().int().nonnegative(),
      kind: z.literal(ControlServerFrameKind.BootstrapProgress),
      payload: z.object({ stage: z.enum(WorkbenchBootstrapStage), detail: z.string().nullable() }),
    }),
    /* status | replay_gap | error */
  ]),
  // terminal — 03b; agent — 06; fs — 08
]);
```

Two unions rather than `z.object({...}).and(z.discriminatedUnion("kind", …))`: an
intersection is not a discriminated-union option, so the envelope fields are repeated
per option. Verified to construct and to reject an unknown `kind`. The per-frame fields
sit under `payload` rather than flat on the envelope, because `attach` and `replay_gap`
both name a *target* channel, which would collide with the envelope's own `channel`.

`WorkbenchChannel` (TS-only, `src/lib/enums/workbench.ts`): `control`, `terminal`, `agent`, `fs`. `control` is the one channel with no `channelId`. `03a` owns the envelope, the auth, and `control`; it defines no `terminal`, `agent` or `fs` kinds, only leaves room for them in the union.

### Ordering, replay, reconnect

- **`seq` is per channel key and monotonic**, assigned by `ws/broadcast.ts` as each server frame goes out. It belongs to the transport. (`06`'s durable `ordinal` is a different sequence and is not this.)
- **Ring buffer.** Each channel key keeps its last `WORKBENCH_WS_RING_BUFFER_SIZE` (≈500) frames in memory. On `attach { channel, channelId, lastSeq }` the daemon replays everything after `lastSeq`; if `lastSeq` predates the buffer (or the daemon restarted, so `seq` reset), it answers a `replay_gap` control frame and the client re-fetches durable state. For `control` a gap means "re-render from `/bootstrap`"; `03b`'s terminal accepts a fresh scrollback; `06`'s agent channel re-loads the transcript. `attach` is the sole reconnect primitive. The buffer itself is a pure, unit-tested helper in `src/lib/helpers/workbench/workbench-ring-buffer.ts` — immutable append and `readWorkbenchFramesSince` returning `{ frames, hasGap }`.
- **Heartbeat.** The daemon sends WebSocket protocol pings every `WORKBENCH_WS_PING_INTERVAL_MS` (30 s); the browser auto-pongs at the protocol level. No pong within `WORKBENCH_WS_PONG_TIMEOUT_MS` (10 s) → close `4408`. A separate application `control` `status` frame carries sandbox/connection state for the UI; it is not the liveness check.

### Close codes (`WORKBENCH_WS_CLOSE_*` in `src/lib/constants/workbench.ts`)

| Code | Meaning | Client reaction |
|---|---|---|
| `4401` | Access token missing, malformed, or expired | mint a fresh token, reconnect |
| `4403` | Token valid but sandbox mismatch / not this user | stop; surface an error (never auto-retry a forbidden) |
| `4404` | Sandbox not live (paused/terminated) | call `openWorkbench` to resume, then reconnect |
| `4408` | Heartbeat (pong) timeout | reconnect with backoff |
| `1012` | Daemon restarting (pause/redeploy) | reconnect with backoff |
| `1011` | Unexpected daemon error | reconnect with backoff, capped |

**Auth is upgrade-then-close, not reject-the-upgrade.** Rejecting an HTTP upgrade gives the browser a bare `error` event with no code, which makes `4401` (retry with a fresh token) and `4403` (stop) indistinguishable — and the whole table above depends on telling them apart. So `ws/server.ts` always calls `server.upgrade()`, attaches the intended close code to `ws.data`, and `open` closes immediately with that code without registering the connection. Verified: the browser receives both the code and the reason.

### `control` frames

`ControlServerFrameKind` / `ControlClientFrameKind` (TS-only enums):

| Direction | Kind | Payload | When |
|---|---|---|---|
| server | `bootstrap_progress` | `{ stage: WorkbenchBootstrapStage, detail }` | each bootstrap stage transition |
| server | `status` | `{ stage, worktrees: WorkbenchWorktree[] }` | on connect, on change |
| server | `replay_gap` | `{ channel, channelId }` | `attach` predates the ring buffer |
| server | `error` | `{ requestId, code, message }` | rejected client frame (codes from `src/lib/errors/workbench.ts`) |
| client | `attach` | `{ channel, channelId, lastSeq }` (`06` adds `claimDriver`) | connect / reconnect |
| client | `heartbeat` | `{}` | optional app-level keepalive during long idle |

`WorkbenchBootstrapStage` (TS-only): `cloning`, `configuring_git`, `creating_worktrees`, `ready`, `failed`. `07` reuses the same `control` channel for worktree list/create/delete commands — reserved, not defined here.

---

## Access token

`src/lib/helpers/workbench/workbench-access-token.ts` — the codec, bundle-safe. Payload `{ assessmentId, sandboxId, userId, exp }`, format `v1.<base64url payload>.<base64url hmac>`, TTL `WORKBENCH_ACCESS_TOKEN_TTL_MS` (10 min). It only guards the WS upgrade; once the socket is open the daemon relies on the socket's bound identity, so a 10-minute token that expires mid-session is fine — the client already reconnects with a fresh one.

```ts
/** Sign the WS-upgrade claims with the sandbox's derived secret. Async: crypto.subtle. */
export async function mintWorkbenchAccessToken(input: MintWorkbenchAccessTokenInput): Promise<string>;

/** The claims, or null when forged, malformed, or expired. Constant-time via subtle.verify. */
export async function verifyWorkbenchAccessToken(input: VerifyWorkbenchAccessTokenInput): Promise<WorkbenchAccessTokenPayload | null>;
```

**Web Crypto, not `node:crypto`.** `install-state.ts` uses `node:crypto` and that is correct *there* — it lives in `src/server/github/` and runs only in Next. This codec is different: it lives in `src/lib/**` and is imported by **both** the Next mint service and the **Bun daemon**. `crypto.subtle` (HMAC import/sign/verify, `SHA-256`) exists unchanged in Next server, Bun, and the browser, so the one file works in every runtime with no `node:` specifier and no `Buffer` (`TextEncoder` + `btoa`/`atob` for base64url). The tradeoff versus `install-state` is that sign/verify become **async** — callers `await`. `subtle.verify` is constant-time, so it replaces the explicit `timingSafeEqual` guard; the versioned `v1.` prefix, the TTL-in-payload check, and the "return null, never throw" decode guard follow `install-state` exactly.

**The derived per-sandbox secret matters.** Tokens are signed with `HMAC-SHA256(WORKBENCH_DAEMON_SECRET, sandboxId)`, not the root secret. The root never enters any sandbox; only the derived secret is injected (as `WORKBENCH_ACCESS_SECRET`). A candidate who reads their own sandbox's env holds the secret for *their* sandbox and could mint access tokens for it — which lets them reach a daemon they already fully control (README Constraint 3), so nothing is gained — but they cannot forge a token for another candidate's sandbox without the root. Derivation turns "one leaked secret compromises every sandbox" into "one leaked secret compromises one sandbox that was already the candidate's."

- **Mint service** `src/server/services/workbench/mint-workbench-access-token.ts` — framework-agnostic: takes `{ assessmentId, sandboxId, userId }`, recomputes the derived secret, calls the codec. The derivation is extracted out of `buildSandboxEnvs` into `deriveSandboxAccessSecret` in `src/server/services/workbench/helpers.ts` so the two paths cannot drift; the daemon never derives, it reads its injected secret.
- **`openWorkbench` return** gains `accessToken: string | null` and `expiresAt: number | null` (epoch ms, not `Date` — it crosses the server-action boundary). Every path that returns `Running` mints one and ensures the default worktree.
- **`refreshAssessmentWorkbenchAccess`** — a new server action in `src/app/dashboard/actions.ts` via `createAuthenticatedAction`, naming mirroring `openAssessmentWorkbench`: authorize with `findAssessmentForCandidate`, load the live sandbox row, mint, return `{ accessToken, daemonUrl, expiresAt }`. `use-workbench-socket.ts` calls it on every reconnect so a token is never reused past its TTL.

---

## Hono daemon API

### Mounting and middleware

A new domain route `server/routes/workbench-daemon.ts`, mounted in `server/index.ts` with `app.route("/api/workbench/daemon", workbenchDaemonRoutes)` beside the existing `githubWebhookRoutes`.

`server/middleware/sandbox-auth.ts` follows the `AuthEnv` precedent verbatim — a new `SandboxAuthEnv` whose `Variables` carry the resolved sandbox, so routes never redeclare it:

```ts
/** Shared Hono env for daemon routes: the authenticated sandbox row and its assessment. */
export type SandboxAuthEnv = { Variables: { sandbox: AuthenticatedSandbox } };

/** Bearer daemon token → sha256 → a live assessment_sandbox row, or 401. */
export async function sandboxAuthMiddleware(c: Context<SandboxAuthEnv>, next: Next) { /* ... */ }
```

It reads the `Authorization: Bearer` token, hashes it with the shipped `hashDaemonToken`, and looks up an `assessment_sandbox` whose `daemonTokenHash` matches **and** whose `status ∈ {creating, running}` (a paused or terminated sandbox has no live daemon to authenticate). No match → `401 { error: { code, message } }`. The lookup service `src/server/services/workbench/authenticate-sandbox.ts` throws `SandboxNotAuthenticatedError`; the middleware translates. `sandboxId`/`assessmentId` come only from the row, never from the body — this is what lets `04` and `06` trust the emitter identity.

### Endpoints owned here

All responses use the house shape `{ data }` / `{ error: { code, message } }`; validation via `zValidator("json", …)` against `src/lib/schemas.ts`; the heartbeat body capped with `hono/body-limit`.

| Method | Path | Body → Response | Service |
|---|---|---|---|
| `GET` | `/bootstrap` | → `{ data: DaemonBootstrap }` | `load-daemon-bootstrap.ts` |
| `POST` | `/git-credentials` | *(no body)* → `{ data: { username, password } }` | `mint-git-credentials.ts` |
| `POST` | `/heartbeat` | `{ connectedClients, runningTurns, daemonVersion }` → `{ data: { ok } }` | `record-daemon-heartbeat.ts` |

A shared `server/lib/helpers/api/to-daemon-error-response.ts` is the one `AppError` → status mapper the routes use (`NotFoundError` → 404, other `AppError` → 400, unknown rethrown to `app.onError`). There is no existing route-level translation precedent in `server/`; this establishes one.

`DaemonBootstrap` carries the repository (`fullName`, `defaultBranch`), the commit identity, and the assessment's `active` worktree rows. `06`/`07` extend it, so the type stays open.

### `WORKBENCH_API_PUBLIC_URL` and the dev tunnel

`WORKBENCH_API_PUBLIC_URL` is added to the `server` section of `src/env.ts` (and `.env.example`) as **optional**, so `bun dev` alone still boots; `buildSandboxEnvs` throws `SandboxConfigurationError` when it is missing, so a misconfigured stack fails at sandbox create rather than three minutes later at clone.

In production it is the public Hono origin. In development the sandbox cannot reach `localhost`, which is the problem `scripts/dev/forward-github-webhooks.ts` solves for GitHub — except the direction is opposite (inbound to Hono, not relayed from a channel), so this is a tunnel, not smee. `scripts/dev/tunnel-workbench-api.ts` spawns `cloudflared tunnel --url http://localhost:<scanned Hono port>`, parses the `trycloudflare.com` URL out of its output, and hands it back. `run-dev-stack.ts` resequences around it: scan ports → spawn Hono → spawn cloudflared → await the URL → spawn Next (with `WORKBENCH_API_PUBLIC_URL` injected) and Inngest. Ordering matters because `buildSandboxEnvs` runs in the Next process. An explicit `.env` value always wins and skips the tunnel; a missing `cloudflared` binary logs a warning and continues, so everything except sandbox git still works.

---

## Git

### Clone and configuration (bootstrap stages)

`git/bootstrap-clone.ts`, driven by `bootstrap/run-bootstrap.ts` and broadcast as `control` `bootstrap_progress` frames:

1. **`cloning`** — write the global git config and register the credential helper (it is what authenticates the clone), then `git clone https://github.com/<fullName>.git /home/user/repo`.
2. **`configuring_git`** — repo-local `user.name` / `user.email` from `/bootstrap`, and install the `reference-transaction` hook.
3. **`creating_worktrees`** — create `workbench/main` from `origin/<defaultBranch>` and leave `/home/user/repo` checked out on it.
4. **`ready`** or **`failed`** — `04`'s `sandbox_booted` is emitted here.

**Bootstrap is idempotent.** An existing `/home/user/repo/.git` skips the clone; an existing `origin/workbench/main` is checked out rather than re-created. E2B resume restores the daemon process, so bootstrap normally runs once per sandbox, but a daemon restart must never destroy work.

### The credential helper

`sandbox-daemon/e2b/git-credential-workbench` is a small executable on `PATH`, configured with `git config --global credential.helper workbench`. Git's credential-helper protocol: for each authenticated request git runs `git-credential-workbench get`, writes `protocol`, `host` and `path` as `key=value` lines to its stdin, then reads `username=…` / `password=…` from its stdout. Our helper `curl --unix-socket`s the daemon's local socket (deviation 2) and prints `username=x-access-token` and `password=<installation token>` to **stdout only** — the token is never written to a file, never passed as an argv (visible in `/proc`), and the helper implements no `store`/`erase`, so git never persists it. The daemon is what holds the bearer and calls Hono. Every fetch/push mints a fresh short-lived token.

`GIT_TERMINAL_PROMPT=0` is set in the template so a helper failure errors immediately instead of hanging on an interactive prompt.

### Commit identity, and why ingestion is already correct

The identity in `/bootstrap`, built by the pure helper `to-git-commit-identity.ts`:

- `user.name` = the candidate's GitHub `login` (from `github_account`).
- `user.email` = `<githubUserDatabaseId>+<login>@users.noreply.github.com`.

`github_account` stores both `login` and `githubUserDatabaseId`, keyed by `candidateProfileId`; `assessment.candidateProfileId` joins to it. The noreply form is the address GitHub attributes to that exact account.

The pusher is the **App bot** (pushes use the installation token from the credential helper). Whether commit ingestion still counts these as the candidate's was checked in code, and it does:

- `apply-push-webhook.ts` walks the pushed ref via `ingestAssessmentCommits` **regardless of who pushed** — it reads `ref`, `deleted` and `repository`, never `pusher` or `sender`.
- `ingestAssessmentCommits` pulls each commit's `author.user.login` through GraphQL and hands it to `toAssessmentCommit`.
- `to-assessment-commit.ts` sets `isCandidateAuthored = authorLogin !== null && authorLogin.toLowerCase() === candidateGithubLogin.toLowerCase()` — a comparison against the **commit author's** resolved login, with no reference to the pusher anywhere.

**There is no code gap.** The single requirement is that the email carry the candidate's *real* numeric id and login: a wrong id leaves `author.user` unresolved and the commit reads as not the candidate's. That is why the identity is sourced from `github_account.githubUserDatabaseId`, not guessed. Because `07`'s webhook ingestion is still unverified at runtime, the verification below exercises the pipeline end to end rather than asserting it.

### The default worktree

This PR ships `assessment_worktree` and creates exactly the default row: name `Main`, slug `main`, branch `workbench/main`, path `/home/user/repo`, `isDefault = true`, `createdFromSha = assessment_repository.baselineSha` (deviation 5). `openWorkbench` **ensures the row** (`ensure-default-worktree.ts`, idempotent on the `(assessmentId, slug)` unique index); the daemon **materializes** it at `creating_worktrees`. `07` adds further rows at `/home/user/worktrees/<slug>` on `workbench/<slug>`; nothing here presumes more than one.

### `branch_pushed` capture: `reference-transaction`

The terminal (`03b`) can `git push` directly, so a daemon-performed-push wrapper is insufficient; a git hook is required. This PR installs a **`reference-transaction`** hook (into `.git/hooks/reference-transaction`, written by bootstrap from the `e2b/` template) rather than `pre-push`, for two reasons:

- **It confirms the remote accepted the push.** A successful `git push` updates `refs/remotes/origin/<branch>`, and that update fires `reference-transaction` in the `committed` phase. `pre-push` fires *before* the network exchange and would report pushes the remote later rejects, so it would need a second confirmation step; `committed` already means "accepted". `04`'s `branch_pushed` section is written to this exact contract.
- **It captures every push uniformly** — from the terminal, from a future daemon-performed push, or from the agent's Bash tool — because they all update the remote-tracking ref.

The hook is fire-and-forget: for each `refs/remotes/origin/<branch>` update in the `committed` phase it writes one `{ kind: "branch_pushed", branch, previousRemoteSha, headSha }` line to the local socket's `POST /events` and exits immediately, never blocking git. Branch deletions (all-zero new sha) and tag refs are ignored. `04` owns the event: it maps the ref to a `worktreeId`, computes `pushedShas` via `git rev-list`, and emits `branch_pushed`. This PR owns the hook, its installation, and the IPC line; nothing consumes `POST /events` yet.

---

## Daemon heartbeat

A loop in `index.ts` posts `POST /heartbeat { connectedClients, runningTurns, daemonVersion }` every `WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS` (60 s). `connectedClients` is the count of live WebSocket connections; `runningTurns` is `0` until `06`'s supervisor reports it. `record-daemon-heartbeat.ts` calls `touchSandboxActivity` only when `connectedClients > 0 || runningTurns > 0`, and always writes `daemonVersion` — the first thing to ever populate that column. This is the signal that keeps `02`'s idle cron from pausing a sandbox with a browser attached. Fire-and-forget with backoff; a missed heartbeat is not fatal, and a `401` means the sandbox row is no longer live, so the daemon stops beating.

---

## Browser

### `use-workbench-socket.ts`

`src/hooks/use-workbench-socket.ts` owns exactly one WebSocket per page, modelled on `src/hooks/use-event-stream.ts` (a null input leaves it idle; one effect naming the external system; teardown always returned). It:

- opens `wss://<daemonUrl>/ws?token=<accessToken>` from the `openWorkbench` result;
- validates every incoming frame with `workbenchServerFrameSchema` before dispatch — a daemon runs in a candidate's sandbox, so its frames are parsed, not trusted;
- dispatches parsed frames into the store from the socket's message handler, outside React render, so a burst of frames never re-renders the page;
- on close, reconnects with exponential backoff + jitter (`WORKBENCH_WS_RECONNECT_*`), first calling `refreshAssessmentWorkbenchAccess` for a fresh token; on `4403` it stops and surfaces an error. The current token lives in a ref so a refresh does not tear the socket down;
- on (re)connect, replays `attach { channel, channelId?, lastSeq }` for every channel key the page currently cares about (`control` here; `03b`/`06`/`08` add theirs), using the store's last delivered `seq`.

`requestId`s for client frames are generated here (outside the reducers, passed in as data), matching the deterministic-id discipline `06` relies on.

### `workbench-store` (the slices this PR seeds)

`src/stores/workbench-store.ts` already exists — `02` created it with `connection` and `paneLayout`. This PR **extends** it: `connection` gains `socketStatus`, `lastErrorMessage` and `reconnectAttempt`; `bootstrap`, `worktrees` and `activeWorktreeId` are new. `paneLayout` and `setPaneOpen` are untouched. `03b` adds the terminal slice, `06` the agent slices, `08` the editor/diff slices.

A single `dispatch(action: WorkbenchDispatch)` switches on `WorkbenchDispatchKind` and calls the matching pure reducer — `reduce-workbench-connection.ts` and `reduce-workbench-bootstrap.ts` here — following `reduce-search-terminal.ts`: the store is wiring, the reducer is the tested logic, ids are deterministic, switches are exhaustive with no `default`.

### Bootstrap progress in the center pane

Until `control` reports stage `ready`, the center pane shows a bootstrap progress view (`cloning → configuring_git → creating_worktrees`) driven by `bootstrap_progress` frames; `failed` shows the failure and a retry that re-invokes `openAssessmentWorkbench`. Semantic tokens, Phosphor icons, `cursor-pointer`. The Terminal pane keeps `02`'s placeholder until `03b`.

---

## Schema changes

In `src/server/db/schema.ts`, beside `assessment_sandbox` (02):

```ts
export const worktreeStatusEnum = pgEnum("worktree_status", ["active", "deleted"]);

// Postgres holds the worktree record; the daemon materializes it from /bootstrap.
// PR 03a creates only the default row; 07 adds more at /home/user/worktrees/<slug>.
export const assessmentWorktree = pgTable(
  "assessment_worktree",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id").notNull().references(() => assessment.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    branchName: text("branch_name").notNull(),
    path: text("path").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    status: worktreeStatusEnum("status").notNull().default("active"),
    createdFromSha: text("created_from_sha"),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [uniqueIndex("assessment_worktree_slug_idx").on(table.assessmentId, table.slug)],
);
```

The matching TS enum `WorktreeStatus { Active = "active", Deleted = "deleted" }` goes in `src/lib/enums/workbench.ts` with identical values (the two-copies rule). After the edit, tell the user to run `bun run db:generate` and then `bun run db:migrate`.

---

## UI

- A bootstrap-progress view in the center pane until `ready`, with a retry on `failed`. Semantic tokens, Phosphor icons, `cursor-pointer` on the retry.
- No recruiter-facing surface. Behavioral capture wiring is `04`; disclosure text is `02`'s V2.

---

## Files added / changed

| File | Change |
|---|---|
| `sandbox-daemon/package.json`, `tsconfig.json` | `version` + `build` script; `@/*` → `../src/*` |
| `sandbox-daemon/index.ts`, `version.ts`, `daemon-env.ts` | entry: env, socket, WS server, bootstrap, heartbeat |
| `sandbox-daemon/ws/{server,authenticate-upgrade,channel-router,broadcast,connection}.ts` | **new** — WS transport |
| `sandbox-daemon/bootstrap/run-bootstrap.ts` | **new** — stage machine + `control` progress |
| `sandbox-daemon/git/{run-git,bootstrap-clone}.ts` | **new** — one git spawn point; config, clone, hook install, materialize |
| `sandbox-daemon/hono-client/hono-client.ts` | **new** — bearer daemon-token fetch wrapper |
| `sandbox-daemon/ipc/local-socket-server.ts` | **new** — unix socket: `/git-credentials`, `/events` |
| `sandbox-daemon/telemetry/` | **new** — empty placeholder (04 fills) |
| `sandbox-daemon/e2b/{build-daemon,build-template}.ts`, `git-credential-workbench`, `reference-transaction` | bundle build; template copies the bundle |
| `src/lib/helpers/workbench/{workbench-access-token,workbench-ring-buffer,to-workbench-channel-key,to-git-commit-identity,reduce-workbench-connection,reduce-workbench-bootstrap,reduce-workbench-worktrees}.ts` | **new** — pure, unit-tested (one reducer per store slice) |
| `src/lib/enums/workbench.ts` | `WorktreeStatus`; TS-only `WorkbenchChannel`, `WorkbenchBootstrapStage`, `WorkbenchConnectionStatus`, `ControlServerFrameKind`/`ControlClientFrameKind`, `WorkbenchDispatchKind` |
| `src/lib/schemas.ts` | frame schemas, bootstrap/git-credentials/heartbeat schemas + inferred types |
| `src/lib/types/workbench.ts` | `WorkbenchAccessTokenPayload`, `DaemonBootstrap`, `WorktreeBootstrap`, `AuthenticatedSandbox`, `GitCommitIdentity`, store view types (`WorkbenchConnection`, `WorkbenchBootstrapView`, `WorkbenchWorktreesView`) |
| `src/lib/constants/workbench.ts` | `WORKBENCH_WS_*`, `WORKBENCH_ACCESS_TOKEN_TTL_MS`, `WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS`, close codes, socket/repo paths, `WORKBENCH_GIT_CREDENTIAL_HELPER_NAME`, `WORKBENCH_GIT_HOOK_TEMPLATE_PATH` (shared by the daemon and the template builder rather than duplicated) |
| `src/lib/errors/workbench.ts` | `SandboxNotAuthenticatedError`, `WorkbenchBootstrapError` |
| `src/server/db/schema.ts` | `assessment_worktree`, `worktree_status` |
| `src/server/services/workbench/{mint-workbench-access-token,authenticate-sandbox,load-daemon-bootstrap,mint-git-credentials,record-daemon-heartbeat,ensure-default-worktree,refresh-workbench-access,helpers,open-workbench}.ts` | new services; `helpers` gains `deriveSandboxAccessSecret` + the new env |
| `server/routes/workbench-daemon.ts`, `server/middleware/sandbox-auth.ts`, `server/lib/helpers/api/to-daemon-error-response.ts` | **new** |
| `server/index.ts` | mount `/api/workbench/daemon` |
| `src/app/dashboard/actions.ts` | `refreshAssessmentWorkbenchAccess` |
| `src/hooks/use-workbench-socket.ts` | **new** — the page's socket |
| `src/stores/workbench-store.ts` | **extend** — connection/bootstrap/worktree slices; `setConnection` becomes a merging `setSandbox` so the open path and the socket path each own half of `connection` |
| `.../workbench/components/workbench-bootstrap-progress.tsx` | **new** |
| `src/env.ts`, `.env.example` | `WORKBENCH_API_PUBLIC_URL` (optional) |
| `scripts/dev/tunnel-workbench-api.ts`, `run-dev-stack.ts`, `scripts/check.sh`, `package.json` | dev tunnel; root `daemon:check` script (`tsc --noEmit` + bundle), run as its own phase of `check` |
| `tests/unit/workbench/*.test.ts` | codec sign/verify + tamper/expiry; ring-buffer seq/replay/gap; channel key; identity; the two reducers |

No new packages.

---

## Key decisions

- **The daemon is a bundled artifact** sharing `src/lib`, `@/` resolved at build; only reached code ships into the sandbox, and `daemonVersion` is a build fact. The daemon typecheck and build join `bun run check` so the boundary is enforced in CI.
- **The envelope discriminates on a literal `channel` with a separate `channelId`**, because a zod discriminator cannot be a prefixed string. `terminal:<ptyId>` survives only as a derived map key.
- **Web Crypto for the access-token codec**, because it is imported by both Next and the Bun daemon and must carry no `node:` specifier; sign/verify are async as a result.
- **Per-sandbox derived signing secret**; the root never enters a sandbox, so a leaked secret compromises only its own already-candidate-owned sandbox.
- **Upgrade-then-close for WS auth**, because a rejected upgrade cannot carry a close code and the whole 4401/4403/4404 table depends on carrying one.
- **The credential helper goes through the daemon's Unix socket**, so the daemon token never enters the candidate's shell environment.
- **`sandbox-auth` resolves `sandboxId`/`assessmentId` from the row, never the body** — the trust anchor `04`/`06` build on.
- **`reference-transaction` hook for `branch_pushed`**, because the terminal pushes directly and the `committed` phase confirms the remote accepted, which `pre-push` cannot.
- **Commit ingestion is already correct** for App-bot pusher + candidate noreply author; the identity is sourced from `github_account.githubUserDatabaseId` so `author.user` resolves.
- **`WORKBENCH_API_PUBLIC_URL` is optional in env but required at sandbox create**, so `bun dev` boots without a tunnel but a workbench cannot start misconfigured.
- **Envelope leaves `terminal`, `agent`, `fs` and worktree `control` commands as extension points**; `attach`'s `claimDriver` is optional so `06` is not a breaking change.

## Rejected alternatives

- **Run the daemon from source in the sandbox.** No build step, but it ships the whole `src/` tree, resolves the alias at runtime, and risks pulling a `server-only` module into a candidate's box on one wrong import.
- **Keep the daemon standalone with hand-mirrored schemas** (what `02` shipped). Zero coupling, but `03b`, `04`, `06` and `08` all extend the protocol, and four PRs of duplicated zod is drift waiting to happen.
- **`node:crypto` in the codec.** Sync and familiar, but a `node:` import in a `src/lib/` module bundled by both Next and Bun invites polyfill and runtime friction; the async cost is one `await`.
- **One shared signing secret for all sandboxes.** Simpler injection, but one extracted secret would forge tokens for every sandbox.
- **The credential helper calling Hono directly.** One fewer hop, but it needs the daemon token in the candidate's environment, which is exactly what the injected-env design avoids.
- **Rejecting the WS upgrade on a bad token.** Conventional, but the browser gets no close code and cannot tell "refresh and retry" from "stop".
- **`pre-push` hook.** Fires before the network exchange, so it reports pushes the remote may reject and needs a second confirmation the `committed` phase gives for free.
- **Commit as the App bot.** Would make `isCandidateAuthored` false for every workbench commit; authorship must stay the candidate's, pusher may be the bot.
- **A daemon→Next callback to report the cloned head SHA.** An endpoint's worth of machinery for a value `assessment_repository.baselineSha` already holds.

## Verification

1. `bun run check` passes — now including the daemon typecheck and bundle — and the new unit tests pass.
2. After `bun run db:generate` + `bun run db:migrate`: `assessment_worktree` exists with the `worktree_status` enum and the `(assessment_id, slug)` unique index.
3. `rg "server-only" sandbox-daemon` is empty; the daemon build emits `dist/daemon.js` with a stamped `DAEMON_VERSION`.
4. `bun run all` prints a `[tunnel]` line; `curl <tunnel-url>/health` returns the local Hono's health payload.
5. Rebuild the template, kill any stale sandbox, open a workbench-mode assessment. The center pane walks `cloning → configuring_git → creating_worktrees → ready`.
6. In the sandbox: `git -C /home/user/repo config --list` shows `credential.helper=workbench` and the noreply `user.email`; `branch --show-current` is `workbench/main`; `grep -r ghs_ /home/user` finds nothing; `git fetch` succeeds (the helper mints on demand).
7. **End-to-end authorship**: commit and `git push origin workbench/main` from inside the sandbox. The push succeeds under the installation token (pusher = App bot). Once the webhook lands, `select is_candidate_authored from assessment_commit where sha = '<sha>'` is `true` — the full `apply-push-webhook` → `ingest-assessment-commits` → `to-assessment-commit` pipeline exercised against a real push, which `07` never verified at runtime.
8. **Token forgery rejected**: tampered token → close `4401`; a valid token for a *different* sandbox → `4403`; expired → `4401`; signed with the root instead of the derived secret → `4401`.
9. **Daemon token**: `curl /api/workbench/daemon/bootstrap` with a wrong bearer → `401`; after the sandbox row leaves `creating`/`running`, the previously-valid token → `401`; `/git-credentials` scopes to the row's own `assessment_repository` and ignores any body.
10. **Heartbeat keeps it awake**: with a browser attached, `assessment_sandbox.lastActiveAt` advances every ~60 s and `daemonVersion` is populated for the first time; close all tabs and it stops advancing, so `02`'s cron can pause it.
11. **Reconnect**: toggle the browser offline and back — the socket re-`attach`es, `control` `status` re-renders, and bootstrap does not run twice.

## Open questions

- **Dev tunnel durability.** `cloudflared tunnel --url` gives a fresh `trycloudflare.com` hostname per run, so a sandbox created in one dev session cannot reach Hono in the next. Acceptable for development (recreate the sandbox), but a named tunnel would be the fix if it bites.
- **Bun version pinning.** Nothing in the repo pins Bun (no `.bun-version`, no `engines`; the Dockerfile says `oven/bun:1`) and the template installs whatever `bun.sh/install` serves. Harmless for `03a`; `03b`'s native PTY module makes it load-bearing, so a `.bun-version` should land with whichever PR needs it first.
- **Daemon-token hardening.** Running the daemon as a separate Unix user so the candidate's shell cannot read `WORKBENCH_DAEMON_TOKEN`/`WORKBENCH_ACCESS_SECRET` from `/proc` raises the forgery bar (it does not close it — the hooks report from candidate context, and the Unix socket would need group permissions). `04` names this too; it is a template decision to take with `03b`.
- **`DaemonBootstrap` shape.** Kept minimal deliberately; `06` adds `agentSessions` and `07` adds the rest of the worktrees, so the type must stay open.
