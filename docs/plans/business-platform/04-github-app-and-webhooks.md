# 04 — GitHub App and Webhooks

## Goal

Everything the assessment track needs from GitHub that the sign-in OAuth app must never provide: a GitHub App the company installs on its own account, a way to mint short-lived installation tokens, and a signed webhook ingress on the Hono server that logs every delivery before anything processes it.

Nothing user-visible beyond a "Connect GitHub" section in workspace settings. This is the PR that makes 05–08 possible.

## Depends on

`01-organizations.md`. Independent of `02` and `03`.

---

## Why a second GitHub integration

The existing integration is a classic OAuth App on Better Auth's default scopes, and `02-github-ingestion.md` is explicit that widening those is a re-consent campaign across every user who ever signed in. It is also the wrong *kind* of token: it belongs to a candidate and acts as them.

Creating a repository in a company's account, inviting a candidate to it, and reading its pull requests is work done *on behalf of the company*, scoped to *repositories the platform created*. That is exactly the GitHub App model: the company installs it, GitHub issues installation tokens that expire in an hour, and the permission set is declared once on the App rather than requested per user.

> **The candidate's OAuth token is used for one thing in this series: reading `github_account.login` so the repository knows whom to invite.**

---

## The App

Registered once by the platform operator, at the organization or user level that owns the production deployment. Two registrations — development and production — for the same reason there are two OAuth Apps.

**Repository permissions**

| Permission | Level | Needed for |
|---|---|---|
| Administration | Read & write | Create repositories, add and remove collaborators, archive |
| Contents | Read | Diffs, commit history via GraphQL, writing the brief into `README.md` at creation |
| Metadata | Read | Mandatory |
| Pull requests | Read | PR facts, reviews, diff bodies |
| Checks | Read | CI results |

Contents is **read** except at provisioning, where `README.md` is written through the same `Contents` permission — GitHub Apps need `Contents: write` for that one call. Decide whether the brief goes into the repository (needs write) or only into the platform (read is enough); this series assumes write, narrowly used. See Open questions.

**Organization permissions:** none. **Account permissions:** none.

**Events subscribed:** `installation`, `installation_repositories`, `repository`, `member`, `push`, `pull_request`, `pull_request_review`, `pull_request_review_comment`, `check_suite`, `check_run`.

**Setup URL:** the workspace settings page, with "Redirect on update" enabled so an install lands back on the platform carrying `installation_id`.

### Environment

`src/env.ts`, server section:

```ts
GITHUB_APP_ID: z.string().min(1),
GITHUB_APP_SLUG: z.string().min(1),
GITHUB_APP_PRIVATE_KEY: z.string().min(1),
GITHUB_APP_WEBHOOK_SECRET: z.string().min(1),
```

The private key is a PEM. It is stored base64-encoded in the environment so newlines survive every `.env` loader and dashboard, and decoded once in `src/server/github/app-auth.ts`. `.env.example` documents all four with the registration steps, next to the existing OAuth block.

---

## Installation flow

```text
settings page ──► "Connect GitHub" ──► https://github.com/apps/<slug>/installations/new?state=<token>
                                                         │
     ┌───────────────────────────────────────────────────┘
     ▼
/org/[slug]/settings/github?installation_id=…&setup_action=install&state=<token>
     │
     ├── verify state (HMAC over organizationId + expiry, keyed on BETTER_AUTH_SECRET)
     ├── GET /app/installations/{id} with an App JWT ──► account login, type, permissions
     └── upsert github_app_installation (organizationId ↔ installationId)
```

The `state` parameter is what binds an installation to a workspace: without it, any member of any workspace could paste an `installation_id` they do not own into the callback. It is signed, single-use within a short window, and checked before any GitHub call.

`installation` webhooks (`created`, `deleted`, `suspend`, `unsuspend`, `new_permissions_accepted`) keep the row in sync afterwards. A `deleted` event marks the installation `removed`; it does not delete the row, because assessments reference it.

Only `owner` and `admin` roles can connect or disconnect (`assertOrganizationRole`). One installation per workspace in this PR; the unique index says so.

### Schema

```ts
export const githubAppInstallation = pgTable(
  "github_app_installation",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .unique()
      .references(() => organization.id, { onDelete: "cascade" }),
    installationId: text("installation_id").notNull().unique(),
    accountLogin: text("account_login").notNull(),
    accountType: githubAccountTypeEnum("account_type").notNull(),
    status: githubInstallationStatusEnum("status").notNull().default("active"),
    // What GitHub granted, not what the App asked for: the two diverge when an
    // App's permission set is widened and an installation has not re-accepted.
    grantedPermissions: jsonb("granted_permissions").$type<GithubGrantedPermissions>().notNull(),
    connectedByUserId: text("connected_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
);
```

`github_installation_status`: `active`, `suspended`, `removed`. `github_account_type`: `user`, `organization` — a company can install on a personal account, and repository creation uses a different endpoint for each.

---

## Installation tokens

`src/server/github/app-auth.ts`:

1. **App JWT.** RS256 over `{ iat: now - 60, exp: now + 540, iss: GITHUB_APP_ID }`, signed with Node's `crypto.sign("RSA-SHA256", …)` and assembled by hand — three base64url segments, about twenty lines. No JWT library: `jose` is present only as Better Auth's transitive dependency and importing a transitive is a future breakage.
2. **Installation token.** `POST /app/installations/{installationId}/access_tokens` with the JWT, optionally narrowed with `repositories` and `permissions` in the body. Returns a token valid for one hour.
3. **Per-process memo.** `Map<installationId, { token, expiresAt }>` with a five-minute safety margin. Not Redis: `@/server/redis` carries `import "server-only"` and workers cannot import it, and minting is one cheap call. A process restart re-mints.

> **A token never crosses an Inngest step boundary.** Activities call `getInstallationToken` themselves, as the GitHub ingestion activities already re-read the OAuth token from the database.

`installationTokenFor({ installationId, repositoryFullName })` narrows the token to one repository whenever the caller knows which one. A token that can only see the assessment repository is the token that should be in memory during an assessment run.

### REST client

`src/server/github/rest-client.ts` — `githubRestRequest<T>({ token, method, path, body, accept })`. A `fetch` wrapper that sets `Accept: application/vnd.github+json` (overridable, because diffs want `application/vnd.github.diff`), `X-GitHub-Api-Version`, and maps status codes onto the existing error classes in `src/lib/errors/github.ts`: 401 → `GithubTokenInvalidError`, 403/429 with `Retry-After` or `x-ratelimit-remaining: 0` → `GithubRateLimitError(resetAt)`, 5xx and non-JSON → `GithubTransientError`, 404 → a new `GithubResourceNotFoundError`. The GraphQL client is reused as-is for history reads, since it already takes a bearer token.

Endpoints this series uses, so the wrapper's scope is visible:

```text
GET  /app/installations/{id}
POST /app/installations/{id}/access_tokens
POST /repos/{template_owner}/{template_repo}/generate
POST /orgs/{org}/repos                      POST /user/repos
PUT  /repos/{o}/{r}/contents/README.md
PUT  /repos/{o}/{r}/collaborators/{username}
DELETE /repos/{o}/{r}/collaborators/{username}
GET  /repos/{o}/{r}/pulls?state=all          GET /repos/{o}/{r}/pulls/{n}   (+ .diff)
GET  /repos/{o}/{r}/pulls/{n}/files          GET /repos/{o}/{r}/pulls/{n}/reviews
GET  /repos/{o}/{r}/commits/{ref}/check-runs
GET  /repos/{o}/{r}/languages
PATCH /repos/{o}/{r}                         (archive)
```

If the user prefers `@octokit/rest` and `@octokit/auth-app` — a reasonable preference, and the retry and throttling plugins would replace `to-inngest-error.ts` logic — this file becomes an adapter and nothing above it changes. The choice needs their say-so because it is a package add.

---

## Webhook ingress

```text
POST /api/webhooks/github          (Hono, server/routes/github-webhooks.ts)
  │
  ├── read raw body                                   (before any JSON parse)
  ├── verify X-Hub-Signature-256 (HMAC-SHA256, timing-safe compare)      → 401
  ├── require X-GitHub-Delivery, X-GitHub-Event                          → 400
  ├── insert webhook_delivery { provider: github, deliveryId, event, action,
  │     installationId, repositoryGithubId, payload }
  │     onConflictDoNothing on (provider, deliveryId)
  ├── if inserted: inngest.send({ id: deliveryId, name: GITHUB_WEBHOOK_PROCESS, data: { deliveryId } })
  └── 202
```

The delivery table is provider-agnostic from the start. `10-cal-com-scheduling.md` is the second writer, and the recovery sweep and retention purge in `09` are written once rather than per provider. See *One delivery table* below.

**Log first, process later.** GitHub redelivers on timeout and operators redeliver by hand; the unique `(provider, deliveryId)` makes both a no-op. The Inngest event is keyed on the same id, so a route that crashed between insert and send can be recovered by a sweep that sends for any `pending` delivery older than a minute (`09-operations.md`). The raw payload is what makes replay possible after a bug in a processor — reprocessing reads from the table, not from GitHub.

**Signature over the raw bytes.** `zValidator("json", …)` parses before a handler runs and would consume the body; this route reads `c.req.raw.text()` itself, verifies, then parses. This applies to every signed ingress, not just this one — `10` repeats it for Cal.com. The parsed object is validated against `githubWebhookEnvelopeSchema` in `src/lib/schemas.ts` — only the fields the dispatcher needs (`installation.id`, `repository.id`, `action`), with the rest left as `unknown` for the per-event processors in `07`.

**Ignore what is not ours.** A processor that cannot match `repository.id` to an `assessment_repository` row (`06`) marks the delivery `ignored` and stops. The App may be installed on an account with hundreds of repositories; only the ones the platform created are ever read.

### Schema

```ts
export const webhookDelivery = pgTable(
  "webhook_delivery",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    provider: webhookProviderEnum("provider").notNull(),
    // Provider-supplied where one exists (GitHub's X-GitHub-Delivery); a hash of
    // the raw body where none does (Cal.com, see 10). Unique per provider.
    deliveryId: text("delivery_id").notNull(),
    event: text("event").notNull(),
    action: text("action"),
    // GitHub-only denormalizations, kept for the index and the future
    // concurrency key rather than re-read from the payload on every sweep.
    installationId: text("installation_id"),
    repositoryGithubId: text("repository_github_id"),
    payload: jsonb("payload").$type<WebhookPayload>().notNull(),
    status: webhookDeliveryStatusEnum("status").notNull().default("pending"),
    error: text("error"),
    receivedAt: timestamp("received_at").notNull().defaultNow(),
    processedAt: timestamp("processed_at"),
  },
  (table) => [
    uniqueIndex("webhook_delivery_provider_delivery_idx").on(table.provider, table.deliveryId),
    index("webhook_delivery_status_received_idx").on(table.status, table.receivedAt),
    index("webhook_delivery_repo_idx").on(table.repositoryGithubId),
  ],
);
```

**One delivery table, and what it costs.** `installationId` and `repositoryGithubId` are GitHub routing columns on a shared table and are null for every Cal.com row; the eventual `concurrency: { key: "event.data.repositoryGithubId", limit: 1 }` stays GitHub-only. That sparseness is the price. What it buys is one recovery cron, one retention purge, and one replay runbook in `09` instead of a copy per provider. The envelope — `provider`, `deliveryId`, `event`, `payload`, `status`, timestamps — is genuinely shared, and the envelope is the part the operations doc touches.

Generalizing now is free: a search-and-replace in a doc that has not started. After `04` ships it is a migration on a table carrying a live 30-day window and an in-flight `pending` set, plus rewrites of both crons and the retention table in `09`. This is the exact case the README's "cheap to change before its PR starts and expensive after" was written to catch, and the table is the right shape even if the second provider turns out to be something other than Cal.com.

**Synthesizing a delivery id where the provider has none.** GitHub's `X-GitHub-Delivery` is both the idempotency key and the Inngest event id. Cal.com sends no per-delivery identifier, so its ingress hashes the raw body: `sha256(rawBody)`, hex. A byte-identical retry dedupes exactly like a GitHub redelivery, and a reschedule carries different timestamps so it hashes differently and lands as a new row. The known limitation, stated rather than discovered later: two genuinely distinct events with byte-identical bodies would collapse into one. Booking created, rescheduled, and cancelled payloads all carry timestamps, so this does not arise in practice.

**Shared table and shared route shape; a separate Inngest function per provider.** The ingress body — read raw, timing-safe HMAC compare, insert `onConflictDoNothing`, `inngest.send`, `202` — is factored into `server/lib/webhooks/log-delivery.ts`, parameterized on the signature header name, the secret resolver, and the delivery-id extractor. This PR calls it once; `10` calls it a second time and adds no infrastructure. Processing is *not* shared: GitHub's dispatcher has nothing to say about bookings, and one function switching on `provider` would make the per-repository concurrency key meaningless for half its rows.


`event` and `action` are `text`, not enums: GitHub adds event types and actions without notice, and an enum that rejects an unknown delivery at the ingress loses it. The *dispatcher* switches on a TS enum of the events it handles and marks everything else `ignored`.

`webhook_delivery_status`: `pending`, `processed`, `ignored`, `failed`. `webhook_provider`: `github`, `cal_com`.

### The processing function

`workers/workflows/github/process-webhook-delivery.ts`, id `github-process-webhook-delivery`, triggered by `INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS`. In this PR it handles only `installation` and `installation_repositories`; `07` adds the repository events. One function with a dispatcher rather than one function per event so ordering per repository can be enforced with a single `concurrency: { key: "event.data.repositoryGithubId", limit: 1 }` later.

`retries: 3`, `onFailure` marks the delivery `failed` with the error, guarded to `pending → failed`.

### Local development

Webhooks need a public URL. `gh webhook forward --repo … --events … --url http://localhost:4000/api/webhooks/github` (the `gh` CLI's webhook extension) or a `smee.io` channel configured as the App's webhook URL in the development registration. Documented in `.env.example` next to the secret. The signature check is never bypassed in development; the forwarder passes the header through.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/env.ts`, `.env.example` | four `GITHUB_APP_*` variables |
| `src/server/db/schema.ts` | `github_app_installation`, `webhook_delivery`, four enums |
| `src/server/db/types.ts` | two row types |
| `src/lib/enums/github-app.ts` | **new** — `GithubAccountType`, `GithubInstallationStatus`, `GithubWebhookDeliveryStatus`, `GithubWebhookEvent` (handled subset) |
| `src/lib/types/github-app.ts` | **new** — `GithubGrantedPermissions`, `GithubWebhookPayload`, token types |
| `src/lib/errors/github.ts` | `GithubResourceNotFoundError`, `GithubInstallationNotFoundError`, `GithubInstallationInactiveError`, `GithubWebhookSignatureError` |
| `src/lib/constants/github-app.ts` | **new** — JWT lifetime, token margin, API version, install URL builder inputs |
| `src/lib/constants/inngest-events.ts` | `INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS` |
| `src/lib/schemas.ts` | `githubWebhookEnvelopeSchema`, `installationCallbackSchema`, the event payload |
| `src/lib/helpers/github-app/build-app-jwt-claims.ts`, `verify-webhook-signature.ts`, `sign-install-state.ts` | **new** — pure, tested with fixed keys and fixtures |
| `src/server/github/app-auth.ts` | **new** — JWT signing, token minting, memo |
| `src/server/github/rest-client.ts` | **new** |
| `src/server/services/github-app/*.ts` | **new** — `connect-installation`, `find-installation`, `mark-installation-status`, `record-webhook-delivery`, `mark-delivery-status` |
| `server/routes/github-webhooks.ts` | **new** — first real Hono route; mounted in `server/index.ts` at `/api/webhooks/github` |
| `server/lib/webhooks/log-delivery.ts` | **new** — the provider-agnostic ingress body; `10` is its second caller |
| `server/lib/helpers/github/read-raw-body.ts` | **new** |
| `workers/workflows/github/process-webhook-delivery.ts` | **new**; registered in `functions.ts` |
| `workers/activities/github-app/*.ts` | **new** — `load-delivery`, `sync-installation`, `mark-delivery` |
| `workers/workflows/inngest-client.ts` | the new event |
| `src/app/org/[orgSlug]/settings/github/page.tsx`, `components/github-installation-panel.tsx` | **new** |
| `src/app/org/[orgSlug]/actions.ts` | `beginGithubInstallation`, `disconnectGithubInstallation` |

---

## Key decisions

**A GitHub App, installed by the company.** Constraint 3 in the README.

**State-bound installation callback.** The binding between a GitHub installation and a workspace is the single most important authorization fact in the assessment track, and `installation_id` alone is guessable.

**Log-then-process webhooks.** Idempotent, auditable, replayable, and payload size stops being Inngest's problem.

**`text` for event and action.** Rejecting unknown deliveries at the door is the wrong failure.

**Hand-rolled JWT and REST wrapper.** No new packages without asking; the surface is small; the error classes exist. Explicitly reversible.

---

## Rejected alternatives

- **Widening the OAuth App's scopes.** The one-way door.
- **A platform-owned GitHub organization** as the only installation target. Recorded as an assumption in the README; the schema does not care, so it is a later policy.
- **Processing webhooks inline in the Hono handler.** GitHub's ten-second timeout, no retries, no replay.
- **Sending the full payload as the Inngest event.** Size caps, and the table is the audit trail anyway.
- **Redis for the token memo.** `server-only` boundary, and it is not worth it.

---

## Verification

1. `bun run check` passes; `db:generate` emits two tables and three enums.
2. With the App registered against a development account and the four variables set, click Connect; confirm the redirect carries a signed `state`, that GitHub returns to the settings page, and that an `active` installation row exists with the granted permissions recorded.
3. Tamper with `state` in the callback URL; confirm rejection before any GitHub call (check the App's advanced tab shows no request).
4. Sign in as a `member`-role user; confirm Connect and Disconnect are refused.
5. Point a forwarder at the Hono route. Trigger a `ping`; confirm a `webhook_delivery` row with `provider = github` and that an unhandled event ends `ignored`.
6. Replay the same delivery from GitHub's UI; confirm exactly one row and one Inngest run.
7. Send a request with a bad signature; confirm 401 and no row.
8. Uninstall the App from GitHub; confirm the `installation.deleted` delivery marks the row `removed` and the settings page offers Connect again.
9. Mint an installation token twice within a minute from a script; confirm one network call.
10. Kill the Hono process between insert and `inngest.send` (breakpoint or fault injection); confirm the delivery sits `pending` — the sweep that recovers it lands in `09`, and until then this is the known gap.

---

## Open questions

- **`Contents: write` for the README, or keep the brief platform-only?** Write is one more permission on the consent screen and it exists only to put the brief where the candidate will read it first. A template repository whose README *is* the brief avoids it entirely. Decide before registering the production App, because widening later means every installation re-accepts.
- **Should the App be installable on the candidate's account instead of the company's, for a "candidate keeps everything" mode?** Possible later — the installation row is per workspace today, and this would make it per assessment.
- **One installation per workspace?** Startups occasionally have two GitHub orgs. The unique index is the cheap thing to relax.
