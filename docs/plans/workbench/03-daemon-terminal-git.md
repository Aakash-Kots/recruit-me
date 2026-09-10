# 03 — Daemon, terminal, and git

## Goal

Stand up the process that makes a sandbox usable and the wire that reaches it. This PR ships the **workbench daemon** (a Bun app baked into the E2B template), the **WebSocket protocol** the browser speaks to it directly, the **terminal** (one PTY per worktree over that socket), and everything **git**: the bootstrap clone into `/home/user/repo`, the candidate's commit identity, an on-demand credential helper that never writes a token to disk, and the default worktree row the whole series builds on.

It also lays the seams the next two PRs slot into without reopening this one: `04` fills `sandbox-daemon/telemetry/`, adds `POST /telemetry`, and consumes the shell-hook and git-hook IPC this PR installs; `06` defines the `agent:` channel on the envelope this PR designs, adds `claimDriver` to `attach`, and extends `/bootstrap` with `agentSessions`. Every one of those is an extension point here, never a rewrite.

After this PR a candidate can open a workbench-mode assessment and get a real terminal on a real clone that pushes back to GitHub. That is already a usable deployment (README PR index).

## Depends on

- `02-sandbox-platform.md` — `assessment_sandbox`, the `SandboxProvider`/E2B create-resume-pause-terminate seam, `openWorkbench` (the server action this PR extends to mint an access token and ensure the default worktree), `E2B_WORKBENCH_TEMPLATE_ID`/`E2B_API_KEY`, the gated `(workbench)` layout, and the resizable pane shell the terminal drawer mounts into. `02` is not yet written; this doc uses the contract's names and notes divergences under Open questions.
- Existing code, all verified:
  - `src/server/github/app-auth.ts` → `createInstallationToken({ installationId, repositoryNames })` for scoped 1-hour git credentials.
  - `src/server/github/install-state.ts` — the versioned signed-token precedent (`v.<payload>.<hmac>`, TTL, `timingSafeEqual`).
  - `src/server/services/github/find-github-account-token.ts` and the `github_account` table (`login`, `githubUserDatabaseId`) for the commit identity.
  - `workers/activities/assessment-activity/apply-push-webhook.ts`, `ingest-assessment-commits.ts`, and `src/lib/helpers/assessments/to-assessment-commit.ts` for the author-vs-pusher check.
  - `server/middleware/auth.ts` (`AuthEnv` precedent), `server/index.ts` (route mounting).
  - `scripts/dev/forward-github-webhooks.ts` + `GITHUB_APP_WEBHOOK_PROXY_URL` (the dev-tunnel pattern this PR mirrors).
  - `createAuthenticatedAction` (`src/server/action-helpers.ts`), `findAssessmentForCandidate` (`src/server/services/assessments/helpers.ts`), `DbOrTransaction` (`src/server/db/client.ts`), `src/lib/helpers/search/reduce-search-terminal.ts` (the pure-reducer store discipline).

---

## Topology of this PR

```text
 browser (workbench page)                         E2B sandbox
 ────────────────────────                         ─────────────────────────────────────
 use-workbench-socket.ts                          sandbox-daemon (Bun, bundled artifact)
   │  1. openWorkbench() ─────► Next server action │  ws/  Bun.serve upgrade + token verify
   │     { daemonStatus, daemonUrl, accessToken }  │  ├─ channel-router → ring-buffer(≈500/ch)
   │                                               │  ├─ pty/  one PTY per worktree (cwd=path)
   └─ 2. wss://<daemonUrl>/ws?token=<accessToken> ─┼─►│  ├─ git/  clone, identity, cred helper
       control: bootstrap progress, status         │  ├─ bootstrap/ GET /bootstrap → materialize
       terminal:<ptyId>: input/output/resize/exit  │  ├─ ipc/  local socket ◄─ shell hook, git hook
       (agent 06 · fs 08 — reserved)               │  ├─ hono-client/  bearer daemon token
                                                    │  └─ telemetry/  (empty; 04 fills)
 reconnect: refreshWorkbenchAccess() ─► fresh token │            │ git push
                                                    │            ▼
 Hono :4000  /api/workbench/daemon (sandbox-auth)  ◄┼─ /bootstrap · /git-credentials · /heartbeat
   GET /bootstrap  POST /git-credentials  POST /heartbeat        GitHub ─► webhooks ─► 04/07 ingest
```

Two authentication planes, deliberately different (README topology): the **browser→daemon** WebSocket is guarded by a short-TTL HMAC **access token** minted by a Next server action; the **daemon→Hono** calls are guarded by the long-lived per-sandbox **daemon token** injected at create. The browser never holds the daemon token; the daemon never holds a session cookie. The "web app never fetches Hono" rule survives — the browser talks to Next (server actions) and to the daemon (the one documented WebSocket exception), never to Hono.

---

## The daemon

### Module layout (`sandbox-daemon/`)

A new top-level app with its own `package.json`, importing only bundle-safe `src/lib/**` from the main repo (schemas, enums, types, the access-token codec). No `src/server/**`, no `import "server-only"`, no infra clients — the repo rule that keeps `src/lib/` client-safe is exactly what keeps it daemon-safe.

| Path | Role |
|---|---|
| `index.ts` | Entry: read injected env, start `Bun.serve` (WS upgrade + a minimal HTTP surface for readiness), run bootstrap, open the local IPC socket, start the heartbeat loop. |
| `ws/server.ts` | The `Bun.serve` `websocket` handler and `fetch` upgrade. |
| `ws/authenticate-upgrade.ts` | Verify the access token against the injected derived secret; bind the connection to this sandbox or reject the upgrade. |
| `ws/channel-router.ts` | Parse each client frame with `workbenchClientFrameSchema`, dispatch by `channel`+`kind`; drop and count malformed frames. |
| `ws/ring-buffer.ts` | Per-channel monotonic `seq`, a bounded ring (`WORKBENCH_WS_RING_BUFFER_SIZE`, ≈500), and `attach` replay. |
| `ws/connection.ts` | Per-connection state: attached channels and their delivered `seq`. `06` adds the driver claim here. |
| `pty/pty-manager.ts` | One PTY per worktree, output pump, resize, exit; maps `ptyId`↔`worktreeId`. |
| `pty/terminal-channel.ts` | The `terminal:<ptyId>` frame handlers. |
| `git/bootstrap-clone.ts` | Clone, write git config + identity, install the credential helper and the push hook, materialize worktrees. |
| `bootstrap/run-bootstrap.ts` | `GET /bootstrap`, drive the stages, broadcast `control` progress, emit `sandbox_booted` (04's kind) at `ready`/`failed`. |
| `hono-client/hono-client.ts` | A typed `fetch` wrapper: base `WORKBENCH_API_PUBLIC_URL`, `Authorization: Bearer <daemonToken>`, `{ data }`/`{ error }` parsing, retry/backoff. |
| `ipc/local-ipc-server.ts` | A Unix-domain socket the in-sandbox hooks write to; fire-and-forget line-delimited JSON. `04` subscribes. |
| `telemetry/` | Empty placeholder. `04` adds `telemetry-forwarder.ts`, `terminal-command-events.ts`, `branch-push-events.ts`. |
| `e2b/` | `Dockerfile`, template config, the `git-credential-workbench` helper script, `shell-hook.sh`, and the `reference-transaction` hook template. |

### Build vs run-from-source: bundle

The daemon is **bundled** at template-build time — `bun build sandbox-daemon/index.ts --target=bun --external node-pty --outfile dist/daemon.js` — and the artifact is baked into the image; only `dist/daemon.js` plus the natively-installed `node-pty` ship in the sandbox. Reasons:

- **The `@/` alias resolves at build time.** Bun's bundler honours `sandbox-daemon/tsconfig.json` `paths` (`"@/*": ["../src/*"]`); verify against the pinned Bun. Running from source would instead need the whole `src/` tree copied into the image and the alias resolved at runtime, and one stray import could pull a `server-only` module into the candidate's sandbox.
- **Tree-shaking enforces the boundary.** The bundle contains only the `src/lib/**` code actually reached. If a build ever pulls in `node:`-only or infra code, it fails at build, in CI, not at runtime in a candidate's sandbox.
- **The version is a build fact.** The build stamps `daemonVersion` (package version + short git sha) into the artifact; it flows through `sandbox_booted` and `POST /heartbeat` and is stored on `assessment_sandbox.daemonVersion` (02). `04`'s "version skew degrades to one missing kind" story depends on the server knowing which daemon a sandbox runs.
- **`node-pty` stays external** — it is a native addon and must be `bun install`ed and compiled in the template, not bundled.

### Injected environment (set by `02`'s create path, into process env only)

Never in template start-commands, which snapshot before create-time envs exist (contract §7). All are secrets or ids; everything mutable comes from `/bootstrap`.

| Var | Use |
|---|---|
| `WORKBENCH_DAEMON_TOKEN` | Plaintext per-sandbox token; sha256 of it is the stored `daemonTokenHash`. Bearer for Hono. |
| `WORKBENCH_ACCESS_SECRET` | The derived per-sandbox secret `HMAC-SHA256(WORKBENCH_DAEMON_SECRET, sandboxId)`; verifies access tokens at the WS upgrade. |
| `WORKBENCH_API_PUBLIC_URL` | Hono origin reachable from the sandbox. |
| `WORKBENCH_ASSESSMENT_ID`, `WORKBENCH_SANDBOX_ID` | Identity, so the first `/bootstrap` and `/heartbeat` need no discovery. |

The **root** `WORKBENCH_DAEMON_SECRET` never enters a sandbox — see *Access token*.

---

## The WebSocket protocol

### Envelope

Schemas in `src/lib/schemas.ts` (per the all-schemas rule), so the daemon, the socket hook, and the store reducers share one definition. Server→client frames carry a per-channel `seq`; client→server frames carry a `requestId` the response echoes.

```ts
export const workbenchServerFrameSchema = z.discriminatedUnion("channel", [
  // control
  z.object({ v: z.literal(1), channel: z.literal(WorkbenchChannel.Control), seq: z.number().int(),
    ...controlServerBody /* discriminated on kind */ }),
  // terminal:<ptyId>
  z.object({ v: z.literal(1), channel: z.string().startsWith("terminal:"), seq: z.number().int(),
    ...terminalServerBody }),
  // agent:<id> reserved for 06; fs reserved for 08
]);

export const workbenchClientFrameSchema = z.discriminatedUnion("channel", [
  z.object({ v: z.literal(1), channel: z.literal(WorkbenchChannel.Control), requestId: z.string(),
    ...controlClientBody }),
  z.object({ v: z.literal(1), channel: z.string().startsWith("terminal:"), requestId: z.string(),
    ...terminalClientBody }),
]);
```

`WorkbenchChannel` (TS-only, `src/lib/enums/workbench.ts`): `control`, `agent`, `terminal`, `fs`. `control` is the fixed-name channel; `terminal:<ptyId>`, `agent:<agentSessionId>` (06), and `fs` (08; payloads carry `worktreeId`) are the parameterized ones. This PR owns the envelope, the auth, `control`, and `terminal`; it defines no `agent` or `fs` kinds, only leaves room for them in the union.

### Ordering, replay, reconnect

- **`seq` is per channel and monotonic**, assigned by `ring-buffer.ts` as each server frame is broadcast. It belongs to the transport. (`06`'s durable `ordinal` is a different sequence and is not this.)
- **Ring buffer.** Each channel keeps its last `WORKBENCH_WS_RING_BUFFER_SIZE` (≈500) frames in memory. On `attach { channel, lastSeq }` the daemon replays everything after `lastSeq`; if `lastSeq` predates the buffer (or the daemon restarted, so `seq` reset), it answers a `replay_gap` control frame and the client re-fetches durable state from Postgres. For `control` and `terminal` a gap means "re-render from `/bootstrap` and accept a fresh scrollback"; `06`'s agent channel re-loads the transcript. `attach` is the sole reconnect primitive, and `06` extends it with `claimDriver` — the field is optional here so adding it later is not a breaking change to the schema.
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

### `control` frames

`ControlServerFrameKind` / `ControlClientFrameKind` (TS-only enums):

| Direction | Kind | Payload | When |
|---|---|---|---|
| server | `bootstrap_progress` | `{ stage: WorkbenchBootstrapStage, detail? }` | each bootstrap stage transition |
| server | `status` | `{ sandboxStatus, connectionStatus: TerminalConnectionStatus, worktrees: WorktreeBootstrap[] }` | on connect, on change |
| server | `replay_gap` | `{ channel }` | `attach` predates the ring buffer |
| server | `error` | `{ requestId, code, message }` | rejected client frame (codes from `src/lib/errors/workbench.ts`) |
| client | `attach` | `{ channel, lastSeq }` (`06` adds `claimDriver`) | connect / reconnect |
| client | `heartbeat` | `{}` | optional app-level keepalive during long idle |

`WorkbenchBootstrapStage` (TS-only): `cloning`, `configuring_git`, `creating_worktrees`, `ready`, `failed`. `07` reuses the same `control` channel for worktree list/create/delete commands — reserved, not defined here.

### `terminal:<ptyId>` frames

`TerminalClientFrameKind` / `TerminalServerFrameKind`:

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

## Access token

`src/lib/helpers/workbench/workbench-access-token.ts` — the codec, bundle-safe. Payload `{ assessmentId, sandboxId, userId, exp }`, format `v1.<base64url payload>.<base64url hmac>`, TTL `WORKBENCH_ACCESS_TOKEN_TTL_MS` (10 min). It only guards the WS upgrade; once the socket is open, the daemon relies on the socket's bound identity, so a 10-minute token that expires mid-session is fine — the client already reconnects with a fresh one.

```ts
/** Sign the WS-upgrade claims with the sandbox's derived secret. Async: crypto.subtle. */
export async function mintWorkbenchAccessToken(
  input: MintWorkbenchAccessTokenInput,
): Promise<string>;

/** The claims, or null when forged, malformed, or expired. Constant-time via subtle.verify. */
export async function verifyWorkbenchAccessToken(
  input: VerifyWorkbenchAccessTokenInput,
): Promise<WorkbenchAccessTokenPayload | null>;
```

**Web Crypto, not `node:crypto`.** `install-state.ts` uses `node:crypto` (`createHmac`, `timingSafeEqual`) and that is correct *there* — it lives in `src/server/github/`, runs only in Next. This codec is different: it lives in `src/lib/**` and is imported by **both** the Next mint service and the **Bun daemon**. A `node:crypto` import in a `src/lib/` module ties that module to a Node-shaped runtime and to Next's bundler polyfills; `crypto.subtle` (HMAC import/sign/verify, `SHA-256`) exists unchanged in Next server, Bun, and the browser, so the one file works in every runtime with no `node:` specifier. The tradeoff versus `install-state` is that sign/verify become **async** (subtle is promise-based) — callers `await`. `subtle.verify` is constant-time, so it replaces the explicit `timingSafeEqual` guard; the versioned `v1.` prefix and TTL check follow `install-state` exactly.

**The derived per-sandbox secret matters.** Tokens are signed with `HMAC-SHA256(WORKBENCH_DAEMON_SECRET, sandboxId)`, not the root secret. The root secret never enters any sandbox; only the derived secret is injected (as `WORKBENCH_ACCESS_SECRET`). A candidate who reads their own sandbox's env holds the secret for *their* sandbox and could mint access tokens for it — which lets them reach a daemon they already fully control (README Constraint 3), so nothing is gained — but they cannot forge a token for another candidate's sandbox, because that needs a different derived secret they cannot compute without the root. Derivation turns "one leaked secret compromises every sandbox" into "one leaked secret compromises one sandbox that was already the candidate's."

- **Mint service** `src/server/services/workbench/mint-workbench-access-token.ts` — framework-agnostic: takes `{ assessmentId, sandboxId, userId }`, recomputes the derived secret from `env.WORKBENCH_DAEMON_SECRET` + `sandboxId`, calls the codec. No `getUser`, no Zod. The derivation helper is server-side (`src/server/services/workbench/helpers.ts`); the daemon never derives, it reads its injected secret.
- **`openWorkbench` return** gains `accessToken` (contract §7). This PR wires the mint into `02`'s server action after the sandbox is `running`.
- **`refreshWorkbenchAccess`** — a new server action in `src/app/dashboard/actions.ts` via `createAuthenticatedAction`: authorize with `findAssessmentForCandidate`, load the live `assessment_sandbox` row, mint a fresh token, return `{ accessToken, daemonUrl, exp }`. `use-workbench-socket.ts` calls it on every reconnect so a token is never reused past its TTL.

---

## Hono daemon API

### Mounting and middleware

A new domain route `server/routes/workbench-daemon.ts`, mounted in `server/index.ts` with `app.route("/api/workbench/daemon", workbenchDaemonRoutes)` beside the existing `githubWebhookRoutes`.

`server/middleware/sandbox-auth.ts` follows the `AuthEnv` precedent verbatim — a new `SandboxAuthEnv` whose `Variables` carry the resolved sandbox, so routes never redeclare it:

```ts
/** Shared Hono env for daemon routes: the authenticated sandbox row + its assessment id. */
export type SandboxAuthEnv = {
  Variables: { sandbox: AuthenticatedSandbox };
};

/** Bearer daemon token → sha256 → a live assessment_sandbox row, or 401. */
export async function sandboxAuthMiddleware(c: Context<SandboxAuthEnv>, next: Next) { /* ... */ }
```

It reads the `Authorization: Bearer` token, sha256-hashes it (Web Crypto, to match how `02` stored `daemonTokenHash`), and looks up an `assessment_sandbox` whose `daemonTokenHash` matches **and** whose `status ∈ {creating, running}` (a paused or terminated sandbox has no live daemon to authenticate). No match → `401 { error: { code, message } }`. The lookup service `src/server/services/workbench/authenticate-sandbox.ts` throws `SandboxNotAuthenticatedError`; the middleware translates. `sandboxId`/`assessmentId` come only from the row, never from the body — this is what lets `04` and `06` trust the emitter identity.

### Endpoints owned here (contract §6)

All responses use the house shape `{ data }` / `{ error: { code, message } }`; validation via `zValidator("json", …)` against `src/lib/schemas.ts`; bodies capped with `hono/body-limit` (verify against `hono` 4.12).

| Method | Path | Body → Response | Service |
|---|---|---|---|
| `GET` | `/bootstrap` | → `{ data: DaemonBootstrap }` | `load-daemon-bootstrap.ts` |
| `POST` | `/git-credentials` | `{ repository }` → `{ data: { username, password } }` | `mint-git-credentials.ts` |
| `POST` | `/heartbeat` | `{ connectedClients, runningTurns }` → `{ data: { ok: true } }` | `record-daemon-heartbeat.ts` |

`04` adds `POST /telemetry` to this same file and behind this same middleware; `05` adds `/agent-credentials`. This PR defines only the three above.

**`load-daemon-bootstrap.ts`** returns `{ assessmentId, sandboxId, repository: { fullName, defaultBranch, baselineSha }, gitIdentity: { name, email }, worktrees: WorktreeBootstrap[] }`. It reads `assessment_repository` (`fullName`, `defaultBranch`, `baselineSha`) and, for the identity, joins `assessment → github_account` on `candidateProfileId` for `login` and `githubUserDatabaseId` (see *Git*). `worktrees` is every `active` row of the assessment, so the daemon materializes what Postgres already decided. Next is the authority for worktree *records*; the daemon only *materializes* them. `06` extends the response with `agentSessions: AgentSessionBootstrap[]` — leave the shape open.

**`mint-git-credentials.ts`** calls the existing `createInstallationToken({ installationId, repositoryNames: [repositoryName] })` and returns `{ username: "x-access-token", password: <token> }`. `installationId` and the repo name come from `assessment_repository` for the authenticated sandbox's assessment, never from the request body — a daemon cannot ask for credentials to a repo that is not its own. The token is scoped to the one repository and lives ~1 hour; the helper fetches a fresh one whenever git needs it.

**`record-daemon-heartbeat.ts`** sets `assessment_sandbox.lastActiveAt = now()` when `connectedClients > 0 || runningTurns > 0`, and refreshes `daemonVersion`. `02`'s `workbench-pause-idle-sandboxes` cron reads `lastActiveAt`, so a live browser or a running turn keeps a sandbox awake.

### `WORKBENCH_API_PUBLIC_URL` and the dev tunnel

`WORKBENCH_API_PUBLIC_URL` is added to the `server` section of `src/env.ts` (and `.env.example`) — the Hono origin the sandbox calls. In production it is the public Hono URL. In development the sandbox cannot reach `localhost`, exactly the problem `scripts/dev/forward-github-webhooks.ts` solves for GitHub: it forwards a smee.io channel to the local Hono route and is launched by `webhooks:forward` / `run-dev-stack.ts`. This PR mirrors that pattern — a `scripts/dev/tunnel-workbench-api.ts` (or a reused generic tunnel) exposes the scanned Hono port publicly and sets `WORKBENCH_API_PUBLIC_URL`, launched from `run-dev-stack.ts` the way the webhook forwarder is. The direction is opposite (inbound to Hono, not relayed from a channel), so this is a tunnel (e.g. an ngrok/cloudflared-style forward), not smee; the shape — "a typed public URL env var, wired into the dev stack launcher" — is the mirror. `WORKBENCH_DAEMON_SECRET` is also added to `src/env.ts` here if `02` has not (both PRs need it; keep one copy).

---

## Git

### Clone and configuration (bootstrap stages)

`git/bootstrap-clone.ts`, driven by `bootstrap/run-bootstrap.ts` and broadcast as `control` `bootstrap_progress` frames:

1. **`cloning`** — `git clone https://github.com/<fullName>.git /home/user/repo`, credentials supplied by the helper below.
2. **`configuring_git`** — write `user.name`, `user.email` (the identity from `/bootstrap`), and register the credential helper and the push hook.
3. **`creating_worktrees`** — check out the default worktree's branch (below).
4. **`ready`** or **`failed`** — `04`'s `sandbox_booted` is emitted here.

### The credential helper

`sandbox-daemon/e2b/git-credential-workbench` is a small executable on `PATH`, configured with `git config --global credential.helper workbench`. Git's credential-helper protocol: for each authenticated request git runs `git-credential-workbench get` and writes `protocol`, `host`, and `path` as `key=value` lines to the helper's stdin, then reads `username=…` / `password=…` lines from its stdout. Our helper reads that stdin, calls Hono `POST /git-credentials` with the daemon token, and prints `username=x-access-token` and `password=<installation token>` to **stdout only** — the token is never written to a file, never passed as an argv (visible in `/proc`), and the helper implements no `store`/`erase`, so git never persists it. Every fetch/push mints a fresh short-lived token; nothing durable sits on disk.

### Commit identity, and why ingestion is already correct

The identity in `/bootstrap`:

- `user.name` = the candidate's GitHub `login` (from `github_account`).
- `user.email` = `<githubUserDatabaseId>+<login>@users.noreply.github.com`.

`github_account` stores both `login` and `githubUserDatabaseId` ("the numeric id Better Auth stores in `account.accountId`"), keyed by `candidateProfileId`; `assessment.candidateProfileId` joins to it. The noreply form `<id>+<login>@users.noreply.github.com` is the address GitHub attributes to that exact account.

The pusher is the **App bot** (pushes use the installation token from the credential helper). The concern is whether commit ingestion counts these as the candidate's. It does, and here is the concrete chain, verified in code:

- `apply-push-webhook.ts` walks the pushed ref via `ingestAssessmentCommits` **regardless of who pushed** — it reads `ref`, `deleted`, and `repository` from the push payload, never `pusher` or `sender`.
- `ingestAssessmentCommits` pulls each commit's `author.user.login` through GraphQL and hands it to `toAssessmentCommit`.
- `to-assessment-commit.ts` sets `isCandidateAuthored = authorLogin !== null && authorLogin.toLowerCase() === candidateGithubLogin.toLowerCase()` — a comparison against the **commit author's resolved GitHub login**, with no reference to the pusher anywhere.

So a push where pusher = App bot and author = `<id>+<login>@users.noreply.github.com` resolves `author.user.login` to the candidate and yields `isCandidateAuthored = true`. **There is no code gap.** The single requirement is that the email carry the candidate's *real* numeric id and login: a wrong id leaves `author.user` unresolved (`null`) and the commit reads as not the candidate's. That is precisely why the identity is sourced from `github_account.githubUserDatabaseId`, not guessed. Because PR-07 webhook ingestion is still unverified at runtime (memory), the verification below exercises the whole pipeline end to end — terminal commit and push, real webhook, row in `assessment_commit` with `isCandidateAuthored = true` — rather than asserting it.

### The default worktree

Per contract §3, this PR ships `assessment_worktree` and creates exactly the default row: name `Main`, slug `main`, branch `workbench/main`, path `/home/user/repo`, `isDefault = true`, `createdFromSha` = the repo's `origin/<defaultBranch>` head at bootstrap. `openWorkbench` **ensures the row** (a new `ensure-default-worktree.ts` service, idempotent on the `(assessmentId, slug)` unique index); the daemon **materializes** it — on `creating_worktrees` it creates `workbench/main` from `origin/<defaultBranch>` and leaves `/home/user/repo` checked out on it. `07` adds further rows at `/home/user/worktrees/<slug>` on `workbench/<slug>`; nothing here presumes more than one.

### `branch_pushed` capture: `reference-transaction`

The terminal can `git push` directly, so a daemon-performed-push wrapper is insufficient; a git hook is required. This PR installs a **`reference-transaction`** hook (into `.git/hooks/reference-transaction`, written by bootstrap from the `e2b/` template) rather than `pre-push`, for two reasons:

- **It confirms the remote accepted the push.** A successful `git push` updates the local remote-tracking ref `refs/remotes/origin/<branch>`, and that update fires `reference-transaction` in the `committed` phase. `pre-push` fires *before* the network exchange and would report pushes that the remote later rejected (non-fast-forward), so it would need a second confirmation step; the `committed` phase already means "accepted." `04`'s `branch_pushed` section is written to this exact contract ("if 03 chose `reference-transaction` on `refs/remotes/origin/*`, the `committed` phase already means that").
- **It captures every push uniformly** — from the terminal, from a future daemon-performed push, or from the agent's Bash tool — because they all update the remote-tracking ref.

The hook is fire-and-forget: for each `refs/remotes/origin/<branch>` update in the `committed` phase it writes one line `{ kind: "branch_pushed", branch, previousRemoteSha, headSha }` to the local IPC socket and exits immediately, never blocking git. Branch deletions (all-zero new sha) and tag refs are ignored. `04` owns the event: it maps the ref to a `worktreeId`, computes `pushedShas` via `git rev-list previousRemoteSha..headSha`, and emits `branch_pushed`. This PR owns the hook, its installation, and the IPC line; `04` owns the event kind.

---

## Terminal

### PTY choice: `node-pty`

`node-pty` is the primary choice, `bun install`ed and compiled in the template (bundled `--external`). It is the mature, reference PTY binding — xterm's own demo server uses it — and gives real PTY semantics the workbench needs: a controlling tty (so `less`, `vim`, and progress bars behave), `resize(cols, rows)` driving `SIGWINCH`, and a clean `exit` with code and signal. **Verify it builds and runs under the Bun version pinned in `sandbox-daemon/package.json`** — it is a native N-API addon and Bun's Node-compat for such addons must be confirmed, not assumed. If it will not build under the pinned Bun, the fallback order is `bun-pty` (pure-Bun, verify it exposes resize + exit) and, last, spawning `commands` with a pty allocated through E2B's SDK from a thin in-sandbox shim (verify the current E2B PTY API name and shape). The decision lives here; whichever ships, its version is pinned and the choice is stated in `sandbox-daemon/package.json`.

### One PTY per worktree

`pty/pty-manager.ts` keeps at most one PTY per worktree, spawned with `cwd` = the worktree path (`/home/user/repo` for `Main`) and a login-ish interactive shell that sources the hook (below). `ptyId` is derived deterministically from `worktreeId`, so a reconnecting client attaches to the same PTY. The PTY outlives a dropped WebSocket (it is the candidate's shell session), and is torn down only when the worktree is deleted (`07`) or the sandbox stops. The shell's environment uses the same explicit allow-list `06` specifies for the agent (`PATH`, `HOME`, `USER`, `SHELL`, `LANG`, `TERM`, and later `CLAUDE_CODE_OAUTH_TOKEN`) — the `WORKBENCH_*` daemon secrets are not exported into it, so a candidate cannot trivially `echo` them (not a security boundary, since they own the sandbox — a hygiene one).

### Bytes, backpressure, resize, exit, scrollback

- **Output decode.** PTY output is UTF-8 chunks; `terminal:<ptyId>` `output` frames carry decoded text. Multi-byte sequences split across chunks are held in a small decoder buffer so xterm never receives half a codepoint.
- **Backpressure.** Output is throttled/coalesced into ~16 ms frames (a chatty build must not produce thousands of tiny frames), and if a socket's buffered amount exceeds `WORKBENCH_TERMINAL_BACKPRESSURE_MAX_BYTES` the manager pauses the PTY read until it drains — an unbounded `cat` of a large file cannot OOM the daemon.
- **Resize.** `resize { cols, rows }` calls the PTY's resize; the daemon debounces a drag.
- **Exit.** Process exit → `exit { exitCode, signal }`; the manager keeps the slot so a re-`open` respawns a fresh shell in the same worktree.
- **Scrollback replay.** Terminal `output` frames go through the ring buffer, so a reconnect's `attach { channel: terminal:<ptyId>, lastSeq }` replays the recent scrollback exactly like any other channel — the browser keeps its xterm instance mounted (below), so replay only needs to cover what was missed while disconnected, and a `replay_gap` degrades to a cleared-then-fresh terminal.

### The shell hook (wiring for `04`)

`e2b/shell-hook.sh` is sourced by the interactive shells the PTY spawns (via the shell rc the template installs; for bash a `bash-preexec`-style `preexec`/`precmd` pair, for zsh the native hooks). After each command returns to the prompt it writes one fire-and-forget line to the local IPC socket: `{ kind: "terminal_command", ptyId, command, exitCode, startedAt, endedAt }`. It never blocks the prompt — a dead daemon means a dropped line, not a hung shell. This PR installs the hook and the IPC endpoint; `04` subscribes, redacts secrets, maps `ptyId → worktreeId`, and emits `terminal_command_executed`. The hook lives only in interactive PTY shells, so the agent's Bash subprocesses (`06`) do not source it — their commands are `agent_tool_used`, not terminal commands.

---

## Daemon heartbeat

A loop in `index.ts` posts `POST /heartbeat { connectedClients, runningTurns }` every `WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS` (60 s). `connectedClients` is the count of live WebSocket connections the WS server holds; `runningTurns` is `0` until `06`'s supervisor reports it. This is the signal that keeps `02`'s idle cron from pausing a sandbox with a browser attached or a turn in flight, and it refreshes `daemonVersion` for `04`'s skew handling. It is fire-and-forget with backoff; a missed heartbeat is not fatal (the next one recovers), and a `401` means the sandbox row is no longer live, so the daemon stops beating.

---

## Browser

### `use-workbench-socket.ts`

`src/hooks/use-workbench-socket.ts` owns exactly one WebSocket per page (README: one socket per page; second tab attaches to the same daemon). It:

- opens `wss://<daemonUrl>/ws?token=<accessToken>` from the `openWorkbench` result;
- validates every incoming frame with `workbenchServerFrameSchema` before dispatch — a daemon is in a candidate's sandbox, so its frames are parsed, not trusted;
- dispatches parsed frames into the stores (below) from the socket's message handler, outside React render, so a burst of `terminal` `output` frames never re-renders the page;
- on close, reconnects with exponential backoff + jitter (`WORKBENCH_WS_RECONNECT_*` constants), first calling `refreshWorkbenchAccess` for a fresh token; on `4403` it stops and surfaces an error;
- on (re)connect, replays `attach { channel, lastSeq }` for every channel the page currently cares about (`control`, each open `terminal:<ptyId>`; `06`/`08` add theirs), using the store's last delivered `seq`.

`requestId`s for client frames are generated here (outside the reducers, passed in as data), matching the deterministic-id discipline `06` relies on.

### `workbench-store` (the slice this PR seeds)

`src/stores/workbench-store.ts` — the repo's first Zustand store, thin over pure reducers in `src/lib/helpers/workbench/reduce-*.ts` (the `reduce-search-terminal.ts` precedent: the store is wiring, the reducer is the tested logic, ids are deterministic). This PR seeds the slices it owns; `06`/`08` add theirs into the same file.

```ts
export type WorkbenchStoreState = {
  connection: WorkbenchConnectionView;   // status, lastError, reconnect attempt   (03)
  bootstrap: WorkbenchBootstrapView;     // stage, per-stage detail                (03)
  worktrees: WorktreeView[];             // Main only here; 07 adds the rest       (03/07)
  activeWorktreeId: string | null;       // (03/07)
  terminal: WorkbenchTerminalView;       // per-worktree PTY view + drawer open     (03)
  // 06 adds tabs/agent slices, 08 adds editor/diff slices, 04 adds paneLayout
};
```

A single `dispatch(action: WorkbenchDispatch)` calls the reducer; `reduce-workbench-connection.ts`, `reduce-workbench-bootstrap.ts`, and `reduce-workbench-terminal.ts` are the pure, unit-tested transitions. `06` explicitly notes it will create this file with the existing slices if `03` has not yet — this PR creates it, so `06` extends.

### Terminal components

In the workbench route's `components/`:

- **`terminal-drawer.tsx`** — the bottom drawer inside `02`'s center pane group; header (worktree name, clear), toggled by `Ctrl/Cmd+`` (backtick). Collapse state is a pane-layout flag `04` will read for its `terminal_toggled` event.
- **`workbench-terminal.tsx`** — an `@xterm/xterm` instance with `@xterm/addon-fit`. It sends `open`/`input`/`resize`/`close` and renders `output`. **One xterm instance per worktree, kept mounted and hidden across worktree switches**, because xterm scrollback cannot be rehydrated from React state — unmounting would lose the buffer that the ring-buffer replay is not meant to fully reconstruct. The theme is derived from CSS variables via `getComputedStyle` on a token probe element and rebuilt on `next-themes` change (semantic tokens only, per the UI rules — no raw palette). A reconnect overlay covers the terminal while `connection.status` is `reconnecting`.

`@xterm/xterm` and `@xterm/addon-fit` are new packages (contract §10); the user approves installs.

### Bootstrap progress in the center pane

Until `control` reports stage `ready`, the center pane shows a bootstrap progress view (`cloning → configuring_git → creating_worktrees`) driven by `bootstrap_progress` frames; `failed` shows the failure and a retry that re-invokes `openWorkbench`. The terminal is disabled until `ready`.

---

## Schema changes

In `src/server/db/schema.ts`, beside `assessment_sandbox` (02):

```ts
export const worktreeStatusEnum = pgEnum("worktree_status", ["active", "deleted"]);

// Postgres holds the worktree record; the daemon materializes it from /bootstrap.
// PR 03 creates only the default row; 07 adds more at /home/user/worktrees/<slug>.
export const assessmentWorktree = pgTable(
  "assessment_worktree",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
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

- The bottom **terminal drawer** in the center pane, toggled by `Ctrl/Cmd+``; a bootstrap-progress view in the center until `ready`; a reconnect overlay on the terminal. All from semantic tokens, Phosphor icons, `cursor-pointer` on the toggle and header buttons.
- No recruiter-facing surface. Behavioral capture wiring is `04`; disclosure text is `02`'s V2.

---

## Files added / changed

| File | Change |
|---|---|
| `sandbox-daemon/package.json`, `tsconfig.json` | **new** — own app; `@/*` → `../src/*`; deps include the chosen PTY lib |
| `sandbox-daemon/index.ts` | **new** — entry: env, WS server, bootstrap, IPC, heartbeat |
| `sandbox-daemon/ws/{server,authenticate-upgrade,channel-router,ring-buffer,connection}.ts` | **new** — WS transport |
| `sandbox-daemon/pty/{pty-manager,terminal-channel}.ts` | **new** — PTYs |
| `sandbox-daemon/git/bootstrap-clone.ts` | **new** — clone, config, hook install, materialize |
| `sandbox-daemon/bootstrap/run-bootstrap.ts` | **new** — stage machine + `control` progress |
| `sandbox-daemon/hono-client/hono-client.ts` | **new** — bearer daemon-token fetch wrapper |
| `sandbox-daemon/ipc/local-ipc-server.ts` | **new** — local socket for the hooks (04 subscribes) |
| `sandbox-daemon/telemetry/` | **new** — empty placeholder (04 fills) |
| `sandbox-daemon/e2b/{Dockerfile,template config,git-credential-workbench,shell-hook.sh,reference-transaction}` | **new** — template + helper + hooks |
| `src/lib/helpers/workbench/workbench-access-token.ts` | **new** — Web Crypto codec |
| `src/lib/enums/workbench.ts` | `WorktreeStatus`; TS-only `WorkbenchChannel`, `WorkbenchBootstrapStage`, `TerminalConnectionStatus`, `ControlServerFrameKind`/`ControlClientFrameKind`, `TerminalServerFrameKind`/`TerminalClientFrameKind` |
| `src/lib/schemas.ts` | `workbenchServerFrameSchema`, `workbenchClientFrameSchema`, bootstrap/git-credentials/heartbeat schemas + inferred types |
| `src/lib/types/workbench.ts` | `WorkbenchAccessTokenPayload`, `DaemonBootstrap`, `WorktreeBootstrap`, `AuthenticatedSandbox`, store view types |
| `src/lib/constants/workbench.ts` | `WORKBENCH_WS_*`, `WORKBENCH_ACCESS_TOKEN_TTL_MS`, `WORKBENCH_TERMINAL_*`, `WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS`, close codes |
| `src/lib/errors/workbench.ts` | `SandboxNotAuthenticatedError`, WS/daemon error codes |
| `src/server/db/schema.ts` | `assessment_worktree`, `worktree_status` |
| `src/server/services/workbench/{mint-workbench-access-token,authenticate-sandbox,load-daemon-bootstrap,mint-git-credentials,record-daemon-heartbeat,ensure-default-worktree,helpers}.ts` | **new** — services |
| `server/routes/workbench-daemon.ts` | **new** — `GET /bootstrap`, `POST /git-credentials`, `POST /heartbeat` |
| `server/middleware/sandbox-auth.ts` | **new** — `SandboxAuthEnv` + middleware |
| `server/index.ts` | mount `/api/workbench/daemon` |
| `src/app/dashboard/actions.ts` | `refreshWorkbenchAccess`; extend `openWorkbench` return with `accessToken` (with 02) |
| `src/hooks/use-workbench-socket.ts` | **new** — the page's socket |
| `src/stores/workbench-store.ts` | **new** — connection/bootstrap/worktrees/terminal slices |
| `src/lib/helpers/workbench/{reduce-workbench-connection,reduce-workbench-bootstrap,reduce-workbench-terminal}.ts` | **new** — pure reducers |
| `.../workbench/components/{terminal-drawer,workbench-terminal}.tsx` | **new** |
| `src/env.ts`, `.env.example` | `WORKBENCH_API_PUBLIC_URL` (+ `WORKBENCH_DAEMON_SECRET` if not in 02) |
| `scripts/dev/tunnel-workbench-api.ts`, `run-dev-stack.ts` | **new/edit** — dev tunnel mirroring the webhook forwarder |
| `tests/unit/workbench/*.test.ts` | codec sign/verify + tamper/expiry; ring-buffer seq/replay/gap; the three reducers; deterministic `ptyId` |

New packages (user approves): `@xterm/xterm`, `@xterm/addon-fit`; daemon-only: the chosen PTY lib.

---

## Key decisions

- **The daemon is a bundled artifact**, `node-pty` external, `@/` resolved at build; only reached `src/lib/**` ships into the sandbox, and `daemonVersion` is a build fact.
- **Web Crypto for the access-token codec**, because it is the one codec imported by both Next and the Bun daemon and must carry no `node:` specifier; `install-state`'s `node:crypto` is correct only because it is server-only. Sign/verify are async as a result.
- **Per-sandbox derived signing secret**; the root secret never enters a sandbox, so a leaked secret compromises only its own (already candidate-owned) sandbox.
- **`sandbox-auth` resolves `sandboxId`/`assessmentId` from the row, never the body** — the trust anchor `04`/`06` build on.
- **`reference-transaction` hook for `branch_pushed`**, because the terminal pushes directly and the `committed` phase confirms the remote accepted, which `pre-push` cannot.
- **Commit ingestion is already correct** for App-bot pusher + candidate noreply author; the identity is sourced from `github_account.githubUserDatabaseId` so `author.user` resolves.
- **One PTY per worktree, one xterm instance kept mounted-and-hidden** across worktree switches, because xterm scrollback cannot rehydrate from React state.
- **`WORKBENCH_API_PUBLIC_URL` + a dev tunnel** mirroring the smee webhook forwarder.
- **Envelope leaves `agent`, `fs`, and worktree `control` commands as extension points**; `attach`'s `claimDriver` is an optional field so `06` is not a breaking change.

## Rejected alternatives

- **Run the daemon from source in the sandbox.** No build step, but it ships the whole `src/` tree, resolves the alias at runtime, and risks pulling a `server-only` module into a candidate's box on one wrong import.
- **`node:crypto` in the codec.** Sync and familiar, but a `node:` import in a `src/lib/` module bundled by both Next and Bun invites polyfill and runtime friction; the async cost is one `await`.
- **One shared signing secret for all sandboxes.** Simpler injection, but one extracted secret would forge tokens for every sandbox.
- **`pre-push` hook.** Fires before the network exchange, so it reports pushes the remote may reject and needs a second confirmation the `committed` phase gives for free.
- **Relay the terminal through Next/Hono over SSE.** Adds a stateful hop to every keystroke and a connection per stream; the direct WebSocket is why xterm is usable and why our deploys don't drop the session.
- **A fresh xterm instance per worktree switch.** Loses the scrollback the ring buffer is not sized to fully rebuild.
- **Commit as the App bot.** Would make `isCandidateAuthored` false for every workbench commit; authorship must stay the candidate's, pusher may be the bot.

## Verification

1. `bun run check` passes; the unit tests above pass.
2. After the user runs `bun run db:generate` and `bun run db:migrate`: the migration creates `assessment_worktree` and the `worktree_status` enum with two values and the `(assessment_id, slug)` unique index.
3. Open a workbench-mode assessment (needs `02`): `openWorkbench` returns `daemonUrl` + `accessToken`; the socket connects; `control` frames drive `cloning → configuring_git → creating_worktrees → ready`; the center pane shows progress until `ready`.
4. **No token on disk**: in the sandbox, `grep -r ghs_ /home/user` returns nothing; `git config --list` shows `credential.helper=workbench`; `git fetch` succeeds (the helper mints on demand).
5. Type in the terminal: `output` streams; `top` renders and redraws on resize; `exit` closes the shell and a re-`open` respawns it in the same worktree.
6. **End-to-end authorship**: from the terminal, `git commit` and `git push origin workbench/main`. The push succeeds under the installation token (pusher = App bot). Once the webhook lands, `select is_candidate_authored from assessment_commit where sha = '<sha>'` is `true`, and the SHA is present — the full `apply-push-webhook` → `ingest-assessment-commits` → `to-assessment-commit` pipeline exercised against a real push.
7. **Reconnect replays scrollback**: run `seq 1 200` in the terminal, kill the WebSocket (offline toggle), restore it → the socket re-`attach`es and the recent output is replayed without a full clear; force a gap (drop > ring size) → `replay_gap` clears then continues cleanly.
8. **Token forgery rejected**: connect with a tampered token → close `4401`; connect with a valid token for a *different* sandbox → `4403`; an expired token → `4401`; a token minted with the wrong (root, not derived) secret → `4401`.
9. **Daemon token**: `curl` `/api/workbench/daemon/bootstrap` with a wrong bearer → `401`; after the sandbox is terminated (its row leaves `creating`/`running`), the previously-valid daemon token → `401`.
10. **Heartbeat keeps it awake**: with a browser attached, `assessment_sandbox.lastActiveAt` advances every ~60 s; close all tabs and it stops advancing (so `02`'s cron can pause it).
11. `git-credentials` for a repo that is not the sandbox's assessment cannot be requested — the endpoint ignores the body and scopes to the row's `assessment_repository`.
12. `rg "server-only" sandbox-daemon` is empty; the daemon bundle builds with `node-pty` external.

## Open questions

- **Contract divergences.** (a) The contract's injected-secret story is honored, but the doc names two concrete injected env vars — `WORKBENCH_ACCESS_SECRET` (the derived secret) and `WORKBENCH_DAEMON_TOKEN` — that the contract implies but does not name; `02` must inject exactly these. (b) `WorkbenchBootstrapStage` and `WorkbenchChannel` are TS-only (contract §4 agrees); the four frame-kind enums (`ControlServerFrameKind`, etc.) are added here and are not in §4's list — `06`'s `AgentServerFrameKind` sets the precedent, so this seems intended. (c) The doc keeps `WorktreeBootstrap`/`DaemonBootstrap` field shapes minimal; `06`/`07` extend `/bootstrap`, so those types must stay open.
- **`node-pty` under Bun is unverified.** The whole terminal rests on it building as a native addon in the pinned Bun. If it does not, the fallback (`bun-pty`, then an E2B-PTY shim) changes `pty/` internals but not the protocol. This must be settled in the template spike before the rest of `03` is built on it.
- **Dev tunnel choice.** The webhook forwarder uses smee because GitHub relays to a channel; the sandbox needs an *inbound* tunnel to Hono, which smee does not provide. Which tool (cloudflared, ngrok, tailscale funnel) and whether it can be as zero-config as `webhooks:forward` is unresolved; production just uses the public Hono URL.
- **Second browser tab on `terminal`.** `06` fences the agent channel with `claimDriver` (last attach drives). The same fence is recommended for the terminal so one "Take over" moves the whole page, but this PR ships a single-driver terminal without the takeover UI; whether two tabs may each hold a live terminal is deferred to `06`'s fencing.
- **Daemon-token hardening.** Running the daemon as a separate Unix user so the candidate's shell cannot read `WORKBENCH_DAEMON_TOKEN`/`WORKBENCH_ACCESS_SECRET` from `/proc` raises the forgery bar (it does not close it — the hooks report from candidate context). `04` names this too; it is a template decision `02`/`03` should take together.
