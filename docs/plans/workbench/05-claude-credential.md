# 05 — Claude credential

## Goal

Let a candidate put their own Claude Code subscription behind the agent, without the token ever touching a company screen, a browser variable, or a telemetry row. The candidate runs `claude setup-token` inside their sandbox — the daemon drives it in a dedicated terminal, parses the resulting OAuth token straight out of the PTY stream, redacts it before a byte reaches the browser, and escrows it to Hono. The server seals it with AES-256-GCM, stores the ciphertext keyed to the candidate (not the assessment), and injects the plaintext only into that candidate's own sandbox environment. A missing or bad credential blocks the agent surface with a "Connect Claude" panel; a revoked one is destroyed at rest.

This is the credential half of the "candidate's own subscription" decision (README Constraint 2). `06` runs the agent on the token this PR escrows.

## Depends on

- `03` — the daemon (`sandbox-daemon/`), the WebSocket envelope with its `control` and `terminal:<ptyId>` channels and the in-memory ring buffer, `server/routes/workbench-daemon.ts` mounted at `/api/workbench/daemon`, `server/middleware/sandbox-auth.ts` (hashes the bearer token and matches a live sandbox row, so it hands the route a `sandboxId` and its `assessmentId`), and the daemon's `hono-client/`.
- `04` — the telemetry forwarder and `POST /telemetry`, which this PR uses to emit `agent_credential_connected`; the `redact-secrets.ts` helper and `WORKBENCH_SECRET_PATTERNS` it reuses for scrubbing; and `AgentTurnErrorKind.credential_invalid` (`04` states it means "the credential is bad").
- `02` — `openWorkbench` and the `SandboxProvider.create` env-injection path; the gated workbench shell the Connect panel mounts inside.
- Existing: `findAssessmentForCandidate` in `src/server/services/assessments/helpers.ts` (the `candidateProfile.userId` join that authorizes a candidate), `ensureCandidateProfile` in `src/server/services/candidate-profile/ensure-candidate-profile.ts`, the `candidate_profile` table (`src/server/db/schema.ts`), the versioned-HMAC precedent `src/server/github/install-state.ts`, and `createAuthenticatedAction` in `src/server/action-helpers.ts`.

`06` depends on this PR. `05` lands before `06`, which has a consequence for verification, called out below.

---

## The crypto helper

`src/server/lib/crypto/encrypt-secret.ts`, `INTEGRATION_ENCRYPTION_KEY` — **the module business-platform `10-cal-com-scheduling.md` and `11-google-mailbox-connection.md` already specified** (`11` seals a Gmail refresh token with it; `10` is its first caller). Whichever of those PRs or this one lands first *creates* the file; the rest become consumers. Nothing about it is workbench-specific, and re-implementing it here would be the duplication the code-style rule forbids.

```ts
/** Seal a plaintext secret as `v1.<iv>.<ciphertext>.<tag>`, all base64url. */
export function encryptSecret(plaintext: string): string;

/** Open a sealed secret, selecting the key by its version prefix. */
export function decryptSecret(sealed: string): string;
```

- **AES-256-GCM** via `node:crypto` (`createCipheriv("aes-256-gcm", key, iv)`), the same standard-library choice as `install-state.ts`'s `createHmac`/`timingSafeEqual`. This helper lives in `src/server/lib/` and is imported only by Next and the Bun Hono process — both have `node:crypto` — so, unlike `03`'s WebSocket access-token codec, it does **not** need Web Crypto for bundle-safety. It must never be imported from `src/lib/`.
- **Key.** `INTEGRATION_ENCRYPTION_KEY` is a 32-byte key, base64-encoded in the environment and decoded once at module load; a wrong length throws at boot, not at first encrypt.
- **IV** is 12 random bytes per call (GCM's nominal nonce size); the 16-byte auth tag is appended. GCM is chosen over CBC so tampering with the ciphertext fails `decryptSecret` rather than yielding garbage plaintext.
- **Key rotation lives in the version prefix.** `v1` selects `INTEGRATION_ENCRYPTION_KEY`; a future `v2` selects a new key while `decryptSecret` still opens `v1` rows. No stored value is ambiguous about which key sealed it, which is the whole reason the version is in the string rather than implied.

If `10`/`11` shipped a different function or env name, this PR uses theirs verbatim and this section is wrong; see Open questions.

---

## The connect flow

The candidate never types a token and the company never sees one. The daemon owns the whole exchange; the browser only renders a terminal and a button.

```text
browser (Connect panel)                 daemon (in sandbox)                         Hono / Postgres
──────────────────────                  ───────────────────                         ───────────────
"Connect Claude" ──► control: claude_connect_start
                                         spawn PTY: `claude setup-token`
◄── terminal:<ptyId> bytes (redacted) ── stream stdout through the redacting reader
   xterm renders the login URL
candidate opens URL in a new tab,
logs in, copies the code
types code ──► terminal:<ptyId> input ─► PTY stdin
                                         CLI exchanges code → prints token
                                         reader detects `sk-ant-oat…`, captures it,
                                         replaces it with [redacted] in the stream
                                         setup-token exits 0
                                         POST /agent-credentials { provider, token } ─► saveAgentCredential
                                                                                        encrypt, upsert, active
                                         hold token in process memory (for 06)
                                         emit agent_credential_connected ────────────► POST /telemetry
◄── control: agent_credential_changed ── { status: active, tokenHint }
   panel dismisses, agent surface unlocks
```

**A dedicated PTY on a `control`-initiated `terminal` sub-flow.** The browser sends a `control` frame (`claude_connect_start`); the daemon spawns a PTY running `claude setup-token` and streams it over a `terminal:<ptyId>` channel using `03`'s existing terminal machinery, so xterm renders it with no new transport. It is not one of `03`'s interactive shell PTYs: it runs one command, its output goes through a redacting reader, and it is not wired to `04`'s shell hook (so it produces no `terminal_command_executed` events).

**Token detection, and why it is defensive.** The reader scans the PTY byte stream for the OAuth token by its prefix — `sk-ant-oat` followed by the token body (regex `/sk-ant-oat[\w-]+/`). **Verify the current `claude setup-token` output format against the pinned CLI**: the exact prefix, the token's character set and length, and — critically — whether the token is printed to stdout at all or only written to the CLI's credential file (`~/.claude`), in which case the daemon reads it from there after a clean exit instead of from the stream. Two robustness rules the implementer must keep:

- **Straddled chunks.** A PTY delivers bytes in arbitrary chunks, so the token can split across two reads. The reader keeps a small trailing window (longer than the longest possible token) across chunks, or the redaction misses and the raw token reaches xterm.
- **Redact before buffer, before broadcast.** The captured match is replaced with `[redacted]` in the copy that enters `03`'s ring buffer and the copy forwarded to the browser, using `04`'s `redactSecrets` over `WORKBENCH_SECRET_PATTERNS` (which already covers `sk-ant-` keys and OAuth tokens). The candidate never sees their own token echoed, so a screen-share or a replayed session cannot leak it either. The unredacted match exists only in the reader's memory long enough to POST it.

**The token's only paths off the reader** are the in-memory hold (for `06`'s agent) and one HTTPS POST to Hono. It is never put on the WebSocket, never in a store, never in a `04` event payload. `agent_credential_connected` carries `{ provider }` and nothing else (`04`'s taxonomy).

### Hono: escrow

Two routes on `server/routes/workbench-daemon.ts` (`03`), behind `sandbox-auth`, response shape `{ data }` / `{ error: { code, message } }`:

```text
POST /api/workbench/daemon/agent-credentials   Authorization: Bearer <daemonToken>
  sandbox-auth               → sandboxId + assessmentId, or 401
  zValidator saveAgentCredentialBodySchema { provider, token }   → 400
  resolve candidateProfileId from the assessment (helpers.ts)
  saveAgentCredential({ candidateProfileId, provider, token })
  200 { data: AgentCredentialView }            (status, tokenHint, connectedAt — never the token)

POST /api/workbench/daemon/agent-credentials/invalid
  sandbox-auth → assessmentId → candidateProfileId
  zValidator { provider }
  markAgentCredentialInvalid({ candidateProfileId, provider })
  200 { data: AgentCredentialView }
```

`candidateProfileId` is resolved from the authenticated sandbox's assessment, never from the body — the daemon proves which sandbox (and therefore which assessment, and therefore which candidate) it is through `sandbox-auth`, exactly as `04`'s telemetry edge does. `token` is validated only for shape and length; its correctness is a runtime fact, not a schema one.

### The escrow service

`src/server/services/workbench/save-agent-credential.ts` — framework-agnostic, throws typed errors, no `getUser`, no Zod:

```ts
type SaveAgentCredentialInput = {
  candidateProfileId: string;
  provider: AgentProviderKind;
  token: string;
  database?: DbOrTransaction;
};

/** Seal and upsert a candidate's agent token; returns a view without the token. */
export async function saveAgentCredential(
  input: SaveAgentCredentialInput,
): Promise<AgentCredentialView>;
```

It computes `tokenHint = token.slice(-4)`, seals the token with `encryptSecret`, and upserts on the `(candidateProfileId, provider)` unique index: on conflict it overwrites `encryptedToken`, `tokenHint`, sets `status = active`, `connectedAt = lastVerifiedAt = now`, and nulls `revokedAt`/`invalidatedAt`. Reconnecting the same account therefore reuses the one row (no history of past tokens accumulates — a destroyed secret should not leave a trail of prior ciphertexts). The returned `AgentCredentialView` (`src/lib/types/workbench.ts`) is `{ provider, status, tokenHint, connectedAt, lastVerifiedAt }` — never `encryptedToken`.

Companion services in `src/server/services/workbench/`:

- `mark-agent-credential-invalid.ts` — `markAgentCredentialInvalid({ candidateProfileId, provider })`: `status = invalid`, `invalidatedAt = now`. Idempotent; a second call from a second failing turn changes nothing.
- `revoke-agent-credential.ts` — the disconnect service (below).
- `find-agent-credential.ts` — two reads: `findAgentCredentialView({ candidateProfileId })` for the UI (no token), and `findActiveAgentCredentialToken({ candidateProfileId })`, which returns the **decrypted** token for injection and is called only by `openWorkbench`. The decrypting read is deliberately a separate function from the view so no UI or action path can reach plaintext by accident.
- `helpers.ts` — `resolveCandidateProfileForSandbox` / assessment→candidate resolution shared by the two daemon routes.

---

## Injection into the sandbox

The daemon needs the plaintext in its process memory; `06`'s `build-agent-env.ts` reads it into the agent subprocess as `CLAUDE_CODE_OAUTH_TOKEN` (its env allow-list). There are exactly three ways it gets there, and none of them is Postgres-at-runtime for a live sandbox:

| Path | When | How the token reaches daemon memory |
|---|---|---|
| First connect | The candidate has no credential yet | The setup-token reader captures it and writes it to the daemon's in-memory credential store directly. The DB copy is for *later* sandboxes. |
| Sandbox create / recreate | A credential already exists | `openWorkbench` calls `findActiveAgentCredentialToken`, decrypts, and passes `CLAUDE_CODE_OAUTH_TOKEN` in the process-start env (`provider.create`'s `commands.run(..., { envs })`, `02`), so the secret lives only in process env, never in a template snapshot. The daemon reads it at boot into the same in-memory store. |
| Resume from pause | The sandbox was paused and reopened | Nothing to inject: E2B snapshots process memory, so the store already holds the token. |

`sandbox-daemon/agent-credential/credential-store.ts` is that in-memory holder: `{ get(): string | null; set(token); clear() }`. `build-agent-env.ts` (`06`) reads `get()`; `05`'s reader writes `set()`; the auth-failure path (`06`) calls `clear()`. Boot seeds it from `process.env.CLAUDE_CODE_OAUTH_TOKEN` when create-injection supplied one.

**Never in plaintext where it can persist.** The token is not returned in `openWorkbench`'s payload to the browser, not written to an Inngest step's output (`02`'s create/resume run inside a workflow; the token stays inside the step's activity, never in its return — the same rule `04`/business-platform impose on access tokens crossing step boundaries), and not logged. `findActiveAgentCredentialToken` is the only function that produces plaintext, and only into an env var or the daemon's memory.

**No active credential is not an error.** `openWorkbench` injects nothing and returns normally; the workbench opens and the Connect panel (below) blocks the agent surface until the candidate connects. Enforcement is here rather than at acceptance because the sandbox does not exist at accept time (contract §7): V2 acceptance text *states* the subscription requirement, `05` *enforces* it.

---

## Verifying the credential works

Two checks, at two moments:

**At connect — the exchange is the check.** `claude setup-token` only exits 0 after Anthropic's OAuth exchange succeeds, so a clean exit with a captured token is already evidence the token is live; `saveAgentCredential` records `lastVerifiedAt = connectedAt` on that basis. This PR does not add a second network call at connect, because the agent SDK that would make a cheap probe call does not arrive until `06`, and `05` lands first.

**At first use — the real turn is the check.** `06`'s agent runs the token; an authentication failure surfaces as `agent_error { credential_invalid }` (`04`'s `AgentTurnErrorKind`) — "the credential is bad". `06`'s supervisor, once per token, calls `POST /agent-credentials/invalid`, drops the in-memory token, disposes every agent handle, and sends a `control` frame that makes the composer show "Reconnect Claude". The credential row goes `invalid`; the next open re-prompts.

**The forward seam.** `06` owns the daemon-side `AgentProvider` type. This PR names the seam `06` should expose — `verifyCredential(token) → CredentialVerification` — as the natural home for an optional cheap probe (a minimal `query()` that asks nothing and reads the first `system`/`init` or an auth error). It is optional: the always-on guarantee is the first-real-turn path above, which needs no extra call and no provider cooperation. Whether `06`'s published `AgentProvider` gains `verifyCredential` is `06`'s call; see Open questions.

---

## Disconnect

`src/server/services/workbench/revoke-agent-credential.ts`:

```ts
/** Destroy a candidate's sealed token and mark the row revoked. */
export async function revokeAgentCredential(input: {
  userId: string;
  provider: AgentProviderKind;
  database?: DbOrTransaction;
}): Promise<void>;
```

It resolves the candidate through `ensureCandidateProfile({ userId })` (the ownership gate — a candidate can only revoke their own row), then sets `status = revoked`, `revokedAt = now`, and **nulls `encryptedToken`**. Destroying the ciphertext rather than merely flagging the row is `11`'s rule applied: a row marked revoked that still holds a live sealed token is one bug away from resuming. `tokenHint` stays for the UI's "•••• 4a2f" line; the ciphertext does not.

**Live sandboxes drop the token immediately.** Revocation sends a `control` frame (`agent_credential_revoked`) to any attached socket for that candidate's open assessments; the daemon calls `credentialStore.clear()` and disposes agent handles, so an in-flight or next prompt fails with the missing-credential path rather than running on a token the candidate just disowned. Terminating the sandbox would also work but is heavier than dropping one env value from memory; the sandbox itself (terminal, files, worktrees) is still the candidate's to use. The token is not revoked at Anthropic — it is the candidate's subscription token, and `claude setup-token` has no revoke endpoint we should presume; the honest scope is "this platform forgets it," and the panel says so.

**Freeze does not revoke.** The credential is candidate-owned and reusable across assessments (README Constraint 2: it survives freeze, useful for their next one). `freeze-repository.ts` (`02`) terminates the *sandbox*; it never touches `candidate_agent_credential`.

**Account deletion cascades.** `candidate_agent_credential.candidateProfileId` is `onDelete: "cascade"` from `candidate_profile`, which is itself `onDelete: "cascade"` from `user` (`schema.ts`). A candidate who deletes their account takes the sealed token with them, with no service code to remember.

---

## Future: company-funded agents

The user's recorded next step is a company API key with limits, or a company Claude subscription (README, decision log). The seam is designed here; nothing is built.

- **A new source dimension, additive to this table.** Add `agent_credential_source` (`candidate_subscription`, `company_api_key`, `company_subscription`) as a nullable-then-defaulted column, or — better, because the ownership and cascade differ — a **new, organization-scoped table** (`organization_agent_credential`, cascading from `organization`, keyed by `(organizationId, provider)`), leaving `candidate_agent_credential` untouched. `11` made exactly this call for `member_mailbox_connection` versus `organization_integration`: opposite cascades and opposite owners argue for a second table, not a relaxed one.
- **Injection is the only thing that changes.** A subscription token injects `CLAUDE_CODE_OAUTH_TOKEN`; an API key injects `ANTHROPIC_API_KEY` instead. `build-agent-env.ts` (`06`) gains one branch on the source; `findActiveAgentCredentialToken` gains a resolution order (assessment's organization credential first, else the candidate's). The daemon, the SDK, and the browser are unchanged.
- **Verification and limits** are where a company key differs most: a company key can carry a spend cap the platform must enforce, which is `09`'s spend-controls open question, not this table's shape.

---

## Schema changes

In `src/server/db/schema.ts`, beside `candidate_profile`:

```ts
export const agentProviderEnum = pgEnum("agent_provider", ["claude_code"]);

export const agentCredentialStatusEnum = pgEnum("agent_credential_status", [
  "active",
  "revoked",
  "invalid",
]);

// One agent credential per candidate per provider. Candidate-scoped, not
// assessment-scoped: the subscription is the person's and outlives any freeze.
export const candidateAgentCredential = pgTable(
  "candidate_agent_credential",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    provider: agentProviderEnum("provider").notNull(),
    // AES-256-GCM via src/server/lib/crypto/encrypt-secret.ts; nulled on revoke.
    encryptedToken: text("encrypted_token"),
    // Last 4 chars, for a "•••• 4a2f" display line. Never the token.
    tokenHint: text("token_hint"),
    status: agentCredentialStatusEnum("status").notNull().default("active"),
    connectedAt: timestamp("connected_at").notNull().defaultNow(),
    lastVerifiedAt: timestamp("last_verified_at"),
    revokedAt: timestamp("revoked_at"),
    invalidatedAt: timestamp("invalidated_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("candidate_agent_credential_profile_provider_idx").on(
      table.candidateProfileId,
      table.provider,
    ),
  ],
);
```

- Matching TS enums in `src/lib/enums/workbench.ts`, identical values, same change: `AgentProviderKind { ClaudeCode = "claude_code" }` and `AgentCredentialStatus { Active = "active", Revoked = "revoked", Invalid = "invalid" }`. `AgentProviderKind` is the enum `06` reuses for its session tables.
- `encryptedToken` and `tokenHint` are nullable so revoke can destroy the ciphertext while the row survives as history — the same nullable-credential shape `11`'s `encryptedRefreshToken` uses, for the same reason.
- Row type `CandidateAgentCredential` (`InferSelectModel`) in `src/server/db/types.ts`.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`.

---

## UI

Inside `02`'s gated workbench, in `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/`:

```text
components/
├── claude-connect-panel.tsx     shown over the agent surface whenever there is no active credential
└── claude-setup-terminal.tsx    the xterm view of the setup-token PTY, during connect
```

**The Connect panel blocks the agent surface** — the hard requirement. Whenever the credential status is not `active`, the center pane's agent area renders the panel instead of the composer (the terminal and files stay usable; only the agent is gated). The panel states, in plain words, that the candidate uses their own Claude subscription, that the code they paste stays inside their sandbox, and that the platform stores only a sealed token it can forget. A "Connect Claude" button (Phosphor icon, `cursor-pointer`) sends the `claude_connect_start` control frame and swaps in `claude-setup-terminal.tsx`, which renders the setup-token PTY and a step list ("open the link, log in, paste the code here"). On the daemon's `agent_credential_changed { status: active }` control frame the panel dismisses; on `invalid` it renders the reconnect variant (`06`'s composer reuses the same panel copy).

The panel's initial status comes from the workbench page loader (`02`), which reads `findAgentCredentialView({ candidateProfileId })`; live changes come from the control frame, so no reload is needed after connecting.

**Disconnect lives in the workbench** for v1: a small "Claude connection" row in the panel (or a header menu) showing `•••• <tokenHint>`, connected date, and a Disconnect button that calls the `disconnectAgentCredential` server action. It is discriminated-union UI on `AgentCredentialStatus` (`active` → status + disconnect; `invalid` → reconnect; absent → connect). A candidate whose only assessment is already submitted cannot reach a workbench to disconnect — a `dashboard/github`-style standalone "Connections" page is the recorded home for out-of-assessment management (Open questions), deferred to keep this PR's surface minimal.

`src/app/dashboard/actions.ts` gains `disconnectAgentCredential` via `createAuthenticatedAction` (schema `disconnectAgentCredentialSchema`, handler calls `revokeAgentCredential({ userId, provider })`). No connect action: connecting is a control frame to the daemon, not a Next mutation, because the token must never pass through the web app.

Disclosure V2 (`02`) already names the agent transcript as company-visible; the credential itself is never disclosed and this panel says so.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `candidate_agent_credential`, `agent_provider`, `agent_credential_status` |
| `src/server/db/types.ts` | `CandidateAgentCredential` |
| `src/server/lib/crypto/encrypt-secret.ts` | **new if not already shipped by business-platform `10`/`11`**; `encryptSecret` / `decryptSecret` |
| `src/env.ts`, `.env.example` | `INTEGRATION_ENCRYPTION_KEY` (server section) if not already present |
| `src/lib/enums/workbench.ts` | `AgentProviderKind`, `AgentCredentialStatus` |
| `src/lib/types/workbench.ts` | `AgentCredentialView`, action/service input types |
| `src/lib/errors/workbench.ts` | `AgentCredentialNotFoundError`, `AgentCredentialSaveError` |
| `src/lib/schemas.ts` | `saveAgentCredentialBodySchema`, `markAgentCredentialInvalidBodySchema`, `disconnectAgentCredentialSchema` |
| `src/server/services/workbench/save-agent-credential.ts`, `revoke-agent-credential.ts`, `mark-agent-credential-invalid.ts`, `find-agent-credential.ts` | **new** |
| `src/server/services/workbench/helpers.ts` | assessment→candidate resolution for the daemon routes |
| `src/server/services/workbench/open-workbench.ts` (`02`'s) | inject `CLAUDE_CODE_OAUTH_TOKEN` from `findActiveAgentCredentialToken` on create/recreate |
| `server/routes/workbench-daemon.ts` (`03`'s) | `POST /agent-credentials`, `POST /agent-credentials/invalid` |
| `sandbox-daemon/agent-credential/credential-store.ts`, `setup-token-flow.ts`, `redacting-pty-reader.ts` | **new** — in-memory store, the setup-token PTY driver, the redacting stream reader |
| `sandbox-daemon/` control-channel router (`03`'s) | handle `claude_connect_start`; emit `agent_credential_changed` / `agent_credential_revoked` |
| `sandbox-daemon/hono-client/` (`03`'s) | `POST /agent-credentials`, `/agent-credentials/invalid` |
| `sandbox-daemon/telemetry/` (`04`'s) | emit `agent_credential_connected` on successful escrow |
| `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/claude-connect-panel.tsx`, `claude-setup-terminal.tsx` | **new** |
| `src/app/dashboard/(workbench)/.../workbench/page loader` (`02`'s) | read `findAgentCredentialView` for the initial panel state |
| `src/app/dashboard/actions.ts` | `disconnectAgentCredential` |
| `tests/unit/workbench/parse-setup-token.test.ts`, `encrypt-secret.test.ts` | **new** (the latter shared with `10`/`11` if they added it) |

No new packages: `claude setup-token` uses the CLI the template already ships for `06`; `encrypt-secret` uses `node:crypto`.

---

## Key decisions

**The token never enters the web app.** It is captured in the daemon, escrowed straight to Hono, and injected only into the candidate's own sandbox. The browser renders a terminal and clicks a button; it never holds the value. This is what makes the "company never sees it" claim true rather than aspirational.

**Redact in the PTY stream, before the ring buffer and before xterm.** The candidate does not even see their own token echoed, so a screen-share, a replay, or `04`'s terminal capture cannot leak it. Reusing `04`'s `redactSecrets` keeps one list of secret shapes.

**Candidate-scoped, one row, ciphertext destroyed on revoke.** The subscription is the person's; it survives freeze and is reused across assessments. Revoke nulls the ciphertext rather than flagging a live token.

**Reuse the business-platform crypto helper, don't fork it.** One AES-256-GCM module, one key, version-prefixed for rotation, shared across both series.

**Verification is the exchange, then the first turn.** `setup-token`'s clean exit proves the token is live at connect; `06`'s first real turn is the always-on check, with no extra probe call this PR could not make anyway (the SDK arrives in `06`).

**Enforce in the workbench, not at acceptance.** The sandbox does not exist at accept time; V2 text states the requirement, the Connect panel enforces it.

## Rejected alternatives

- **Paste the token into a form in our UI.** It puts the candidate's live subscription token into browser JS, our request logs, and potentially our error tracker — the exact exposure this whole flow avoids. The daemon already has a terminal; use it.
- **Scrape `~/.claude` after a manual `claude login`.** Couples us to the CLI's on-disk credential format and gives no clean success signal. `setup-token` is the documented, machine-consumable path (verify it still is).
- **Store the token plaintext, or per assessment.** Plaintext is a standing liability for a credential that reads a paid account; per-assessment storage re-prompts the candidate every assessment and multiplies the copies to protect.
- **Revoke on freeze.** Punishes the candidate by discarding a credential they will need next time, for no security gain (the sandbox is already terminated).
- **A shared platform key with per-candidate metering.** The user's decision is the candidate's own subscription; a platform key is the future company-funded variant, designed as a seam, not shipped.
- **A cheap SDK probe at connect in this PR.** The SDK is `06`'s; adding it here would invert the dependency. `setup-token`'s exit is sufficient evidence at connect.

## Verification

1. `bun run check` passes. `db:generate` emits one table and two enums (`agent_provider`, `agent_credential_status`); `db:migrate` applies cleanly.
2. Unit tests: `parse-setup-token` extracts the token from representative PTY output including a token split across two chunks, and finds none in benign output; `encrypt-secret` round-trips (`decryptSecret(encryptSecret(x)) === x`), rejects a tampered tag, and selects the key by version prefix.
3. Ask the user to start the stack and open a workbench with no credential: the agent surface is blocked by the Connect panel; the terminal and file surfaces work.
4. Connect: run the setup-token flow to completion. Confirm one `candidate_agent_credential` row, `status = active`, a `tokenHint` matching the token's last 4, and an `encrypted_token` that is unreadable in the database and decrypts to the real token only through `decryptSecret`.
5. Watch the setup-token terminal and the WebSocket frames during connect: the token appears **nowhere** — not in xterm, not in a `control`/`terminal` frame, not in any `assessment_session_event` payload. Only `agent_credential_connected { provider }` is recorded.
6. After connect, prompt the agent (with `06` present) and confirm it runs on the injected `CLAUDE_CODE_OAUTH_TOKEN`. Pause and resume the sandbox: the agent still runs with no re-inject. Terminate and reopen (recreate): `openWorkbench` re-injects from the sealed row and the agent runs again.
7. Force an authentication failure (`06`'s revoked-token path): the credential row goes `invalid` via `POST /agent-credentials/invalid`, the composer shows "Reconnect Claude", and reconnecting writes a fresh token to the same row.
8. Disconnect from the workbench: `status = revoked`, `encrypted_token` is null, `tokenHint` remains; a live sandbox drops the token (next prompt hits the missing-credential path) without terminating.
9. Submit the assessment: the credential row is untouched (freeze does not revoke). Open a second workbench assessment as the same candidate: it injects the same credential with no re-connect.
10. Delete the candidate's account: the `candidate_agent_credential` row cascades away.
11. `curl` `POST /api/workbench/daemon/agent-credentials` with a wrong daemon token → 401; with a token for another candidate's sandbox, confirm it can only write that sandbox's candidate's row.

## Open questions

- **`src/server/lib/` does not exist in the codebase yet.** Business-platform `10`/`11` specified `src/server/lib/crypto/encrypt-secret.ts` but have not shipped. The workbench contract's fallback ("if `src/server/lib/` does not exist, use `src/server/crypto/`") therefore conflicts with the business-platform path. This doc keeps `src/server/lib/crypto/encrypt-secret.ts` for cross-series consistency and to reuse `10`/`11`'s module verbatim; whichever PR lands first introduces the directory. If the coordinator prefers `src/server/crypto/`, `10`/`11` must move too, or the two series duplicate the helper — which the code-style rule forbids.
- **`encryptSecret`/`INTEGRATION_ENCRYPTION_KEY` names and env requiredness.** If `10`/`11` named the function or the variable differently, this PR adopts theirs. Whether `INTEGRATION_ENCRYPTION_KEY` is required or `.optional()` in `src/env.ts` depends on whether business-platform shipped it optional; the workbench needs it whenever a workbench assessment exists, so at minimum a startup check must fail loudly rather than at first connect.
- **`AgentProvider.verifyCredential`.** This doc names the seam but `06` owns the `AgentProvider` type and did not list it. `06` should decide whether to add an optional `verifyCredential` for a fast connect-time probe, or rely solely on the first-real-turn auth path. Either satisfies this PR.
- **New `control` frame kinds.** `claude_connect_start`, `agent_credential_changed`, `agent_credential_revoked` are not in the contract's channel list; `03` owns the `control` channel and must register them. Flagged for `03`/`06` alignment.
- **`setup-token` output format.** The token prefix, character set, whether it prints to stdout or only writes the credential file, and its exit behavior must be verified against the pinned `claude` CLI before the reader's regex and capture point are trusted. The straddled-chunk window sizing follows from the token's max length.
- **Anthropic ToS for a hosted third-party sandbox.** A subscription token authorizes the subscriber's own use. The candidate uses their own subscription in their own sandbox, which is the intended shape — but whether Anthropic's terms permit driving that subscription through the Agent SDK inside a platform-provisioned E2B container should be confirmed with Anthropic before launch. If not, the company-funded API-key variant (designed above as a seam) becomes the required path, not an optional future.
- **Out-of-assessment management.** A candidate whose assessments are all submitted cannot reach a workbench to disconnect. A standalone `dashboard/github`-style Connections page is the recorded next step; deferred here.
- **Revocation at Anthropic.** The platform forgets the token but cannot revoke it at Anthropic (`setup-token` exposes no revoke path we should assume). The panel says so; a candidate who wants a hard revoke does it in their Anthropic account. Confirm there is no supported programmatic revoke before calling this final.
