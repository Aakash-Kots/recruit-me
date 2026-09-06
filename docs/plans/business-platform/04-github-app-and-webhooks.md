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
| Contents | Read & write | Diffs, commit history via GraphQL, writing the brief into `README.md` at creation |
| Metadata | Read | Mandatory |
| Pull requests | Read | PR facts, reviews, diff bodies |
| Checks | Read | CI results |

**Settled: `Contents` is read & write.** The brief goes into the repository's `README.md` at provisioning, which is where the candidate reads it first, and that one `PUT` needs write. It is settled here rather than in `06` because permissions cannot be widened later without every installation re-accepting — event subscriptions can, permissions cannot.

**Organization permissions:** none. **Account permissions:** none.

**Events subscribed:** `repository`, `member`, `push`, `pull_request`, `pull_request_review`, `pull_request_review_comment`, `check_suite`, `check_run`.

> `installation` and `installation_repositories` are **not** in that list and have no checkboxes. GitHub delivers them to every App by default and states they cannot be subscribed to manually. They still arrive; there is just nothing to tick.

**Request user authorization (OAuth) during installation: checked.** **User authorization callback URL:** `/api/github/setup`. There is no Setup URL — the field disappears once OAuth-on-install is enabled, and the two are mutually exclusive. See *Installation flow* below for why this is the OAuth leg and not the setup leg.

### Environment

`src/env.ts`, server section:

```ts
GITHUB_APP_ID: z.string().min(1),
GITHUB_APP_SLUG: z.string().min(1),
GITHUB_APP_CLIENT_ID: z.string().min(1),
GITHUB_APP_CLIENT_SECRET: z.string().min(1),
GITHUB_APP_PRIVATE_KEY: z.string().min(1),
GITHUB_APP_WEBHOOK_SECRET: z.string().min(1),
```

Six, not four: `GITHUB_APP_CLIENT_ID` and `GITHUB_APP_CLIENT_SECRET` are the **App's own** OAuth credentials, needed for the authorization leg below. They are entirely separate from the existing `GITHUB_CLIENT_ID`/`GITHUB_CLIENT_SECRET` that candidate sign-in uses; nothing about the sign-in app changes.

The private key is a PEM. It is stored base64-encoded in the environment so newlines survive every `.env` loader and dashboard, and decoded **lazily** in `src/server/github/app-auth.ts` — `next build` collects page data with `SKIP_ENV_VALIDATION=1`, where every `GITHUB_APP_*` value is undefined, so decoding at module scope would break the build. The decoder rejects anything not starting with `-----BEGIN`, because pasting the raw PEM instead of its base64 is the likeliest operator mistake. GitHub issues PKCS#1 keys and `@octokit/auth-app` accepts them as-is; no `openssl pkcs8` conversion is needed. `.env.example` documents all six with the registration steps, next to the existing OAuth block.

---

## Installation flow

```text
settings page ──► "Connect GitHub" ──► beginGithubInstallation (signs state, sets nonce cookie)
                                          │
                                          ▼
                    https://github.com/apps/<slug>/installations/new?state=<token>
                                          │
     ┌────────────────────────────────────┘
     ▼
/api/github/setup?installation_id=…&setup_action=install&state=<token>&code=<oauth code>
     │
     ├── verify state (HMAC over organizationId + userId + nonce + expiry, keyed on BETTER_AUTH_SECRET)
     ├── consume the httpOnly nonce cookie, and require state.userId === session user
     ├── assertOrganizationRole(owner | admin)
     ├── exchange `code` ──► GET /user/installations ──► the incoming installation_id
     │     MUST be in that list, else GithubInstallationNotFoundError
     │     (the same response carries account login, target_type, and permissions)
     └── upsert github_app_installation (organizationId ↔ installationId)
           ──► redirect /org/<slug>/settings?github=connected
```

**The `state` alone does not secure this binding.** It proves *which workspace* started the flow; it proves nothing about *who owns the installation*. Anyone signed in can create a workspace, obtain a legitimately signed state for it, and hand-edit `installation_id` — a small sequential integer — to a victim company's. HMAC verifies, the role check passes, and the row binds the victim's installation to the attacker's workspace.

So the callback is the **OAuth-during-installation** leg, not a Setup URL: GitHub also returns a `code`, which is exchanged for a user-to-server token, and `GET /user/installations` (paginated at `per_page: 100`) must contain the incoming id. That is the actual proof of ownership. The state and its single-use cookie remain, as CSRF and workspace-selection, not as authorization. `connectGithubInstallation` additionally refuses to rebind an installation already held by a different workspace (`GithubInstallationAlreadyConnectedError`).

That one paginated call is the *only* GitHub request Connect makes: `/user/installations` returns `account`, `target_type`, and `permissions` inline, so the ownership proof and the installation facts come from the same response. `target_type` drives `GithubAccountType`, not `account.type` — `account` is nullable on some enterprise installations.

**The callback is a Route Handler, not a page.** The callback URL is one static field on the registration and cannot carry `[orgSlug]`; Next.js forbids deleting cookies during a page render, which the single-use nonce requires; and there is nothing to render. Failures redirect to `/org?github=<code>`, which lists the person's workspaces and forwards the banner on to the one they pick — on the failure path the service threw before it could return a slug.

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

**`@octokit/auth-app` + `@octokit/rest`** own this, so the hand-rolled RS256 JWT, the `POST /app/installations/{id}/access_tokens` call, and the `Map<installationId, {token, expiresAt}>` memo this doc originally specified are all gone. `src/server/github/app-auth.ts` is three factories over the library:

```ts
/** Octokit authenticated as the App itself (JWT) — installation metadata only. */
export function createAppOctokit(): Octokit;

/** Octokit authenticated as one installation, optionally narrowed to some repositories. */
export async function createInstallationOctokit(input): Promise<Octokit>;

/** Octokit acting as the person who just authorized during installation. */
export async function createUserOctokit(input): Promise<Octokit>;
```

The last two are `async` because the token is minted here and handed to a plain `Octokit`, rather than left to the strategy — that is what makes every caller share one `createAppAuth` instance and therefore one token cache. Narrowing uses the `repositoryNames` option, which takes **bare repository names, not `owner/repo`**. The cache key is `[installationId, repositoryIds, repositoryNames, permissions].filter(Boolean).join("|")`, so the narrowing is part of the key and a narrowed token can never be served to an account-wide caller. TTL is 59 minutes, LRU max 15000, per process.

> **A token never crosses an Inngest step boundary.** Activities build their own client, as the GitHub ingestion activities already re-read the OAuth token from the database.

**Token success is never the authorization gate.** The cache is per process, so revocation lags: a suspended or uninstalled installation's cached token keeps working for up to an hour in every process holding one. Anything acting on a workspace's behalf reads the `github_app_installation` row and checks `status` first.

### REST errors

There is no `rest-client.ts`; Octokit is the client. What remains is the mapping, in `src/server/github/to-github-rest-error.ts`: 401 → `GithubTokenInvalidError`, 404 → `GithubResourceNotFoundError`, 403/429 with `x-ratelimit-remaining: 0` or a `retry-after` header → `GithubRateLimitError(resetAt)`, other 4xx including a plain 403 (a permission the installation was not granted, which no retry fixes) → `GithubRestError`, ≥ 500 or no numeric status → `GithubTransientError`.

It **duck-types on `status`** rather than importing `RequestError`, which is a transitive of `@octokit/rest` — the same breakage this doc rejected `jose` for, and the same duck-typing `graphql-client.ts` already does. The reset-header parsing is extracted to `src/lib/helpers/github/resolve-rate-limit-reset.ts` and both clients share it. The subtle part: the old private helper used `Reflect.get(headers, name)`, which works on Octokit's plain-object headers and silently returns `undefined` on a `Headers` instance, so every REST rate-limit reset would quietly fall back to the 60-second default. The shared helper branches on `instanceof Headers`. `toTransportError` is deliberately *not* extracted — the two clients disagree on their catch-all and only REST maps 404.

Endpoints this series uses, so the scope is visible:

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

`@octokit/plugin-retry` and `@octokit/plugin-throttling` are deliberately **not** installed: retry policy belongs to Inngest via `to-inngest-error.ts`, and a client-side retry loop inside a `step.run` would fight it.

---

## Webhook ingress

```text
POST /api/webhooks/github          (Hono, server/routes/github-webhooks.ts)
  │
  ├── await c.req.text()                              (before any JSON parse)
  ├── verify X-Hub-Signature-256 (HMAC-SHA256, timing-safe compare)      → 401
  ├── require X-GitHub-Delivery, X-GitHub-Event, and a JSON object body  → 400
  ├── insert webhook_delivery { provider: github, deliveryId, event, action,
  │     installationId, repositoryGithubId, payload }
  │     onConflictDoNothing on (provider, deliveryId)
  ├── on conflict: read the existing row's status
  │     already past pending → 200, nothing re-sent
  │     still pending        → fall through and re-send (see below)
  ├── inngest.send({ id: `github-webhook-${deliveryId}`,
  │                  name: GITHUB_WEBHOOK_PROCESS, data: { webhookDeliveryId } })
  └── 202
```

**The signature is verified before the header-presence check**, so an unsigned request never influences what gets logged. Anything thrown (the database being down) becomes a 500 through `app.onError`, which is correct: GitHub redelivers.

**Event data is our row's PK, not GitHub's delivery id** — the latter is unique only *per provider* on a shared table. The Inngest event **`id`** stays `github-webhook-<X-GitHub-Delivery>`, because that is the dedup key and it should be the operator-visible one.

The delivery table is provider-agnostic from the start. `10-cal-com-scheduling.md` is the second writer, and the recovery sweep and retention purge in `09` are written once rather than per provider. See *One delivery table* below.

**Log first, process later.** GitHub redelivers on timeout and operators redeliver by hand; the unique `(provider, deliveryId)` makes both a no-op. The Inngest event is keyed on the same id, so a route that crashed between insert and send can be recovered by a sweep that sends for any `pending` delivery older than a minute (`09-operations.md`). The raw payload is what makes replay possible after a bug in a processor — reprocessing reads from the table, not from GitHub.

**Signature over the raw bytes.** `zValidator("json", …)` parses before a handler runs and would consume the body; this route reads `await c.req.text()` itself, verifies, then parses. `c.req.text()` and not `c.req.raw.text()`: Hono caches the former in its `bodyCache`, while the latter consumes the stream once. There is no `authMiddleware` either — the signature *is* the authentication. The `cors({ origin: [FRONTEND_URL] })` middleware matches `/api/*` but is a no-op here, because GitHub sends no `Origin`. This applies to every signed ingress, not just this one — `10` repeats it for Cal.com. The parsed object is validated against `githubWebhookEnvelopeSchema` in `src/lib/schemas.ts` — only the fields the dispatcher needs (`installation.id`, `repository.id`, `action`), with the rest left as `unknown` for the per-event processors in `07`.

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
    payload: jsonb("payload").$type<WebhookDeliveryPayload>().notNull(),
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

**Shared table and shared route shape; a separate Inngest function per provider.** The ingress body — timing-safe HMAC compare, parse, insert `onConflictDoNothing` — is factored into `server/lib/helpers/webhooks/log-delivery.ts` (under `helpers/`, because nothing lives loose at the `server/lib/` root), parameterized on the provider, the signature header, the signature *prefix* (`"sha256="` for GitHub, `""` for a bare digest), the secret, and a delivery-fact extractor. Three departures from the original sketch: it takes `{ headers, rawBody }` rather than a Hono `Context`, so it is unit-testable without a request and reusable from `10`'s different route shape; it is parameterized on a prefix string rather than a signature builder, keeping the HMAC in one place; and **it does not call `inngest.send`** — the event name is per-provider and typed against the `InngestEvents` record, so the route sends. There is no `read-raw-body.ts`: its whole body would be `return c.req.text()`. Processing is *not* shared: GitHub's dispatcher has nothing to say about bookings, and one function switching on `provider` would make the per-repository concurrency key meaningless for half its rows.


`event` and `action` are `text`, not enums: GitHub adds event types and actions without notice, and an enum that rejects an unknown delivery at the ingress loses it. The *dispatcher* switches on a TS enum of the events it handles and marks everything else `ignored`.

`webhook_delivery_status`: `pending`, `processed`, `ignored`, `failed`. `webhook_provider`: `github`, `cal_com`.

### The processing function

`workers/workflows/github/process-webhook-delivery.ts`, id `github-process-webhook-delivery`, triggered by `INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS`. One function with a dispatcher rather than one function per event, so ordering per repository can be enforced with a single `concurrency: { key: "event.data.repositoryGithubId", limit: 1 }` later — not added yet, since there is no repository event to order.

**In this PR it handles `installation` only.** `installation_repositories` has nothing to do until `assessment_repository` exists in `06`, so it is recorded and marked `ignored` like every other event, which is exactly the pipe-works check verification asks for. `07` promotes it.

`load-delivery` returns routing facts only (`{ event, action, installationId }`) and **never the payload**: Inngest caps the sum of every step output in a run at 4 MiB, and an `installation_repositories` payload for a large account is not small. `sync-installation` re-reads its own row for the payload, exactly as tokens are re-read.

Action → status is a pure, unit-tested helper (`src/lib/helpers/github-app/to-installation-status.ts`) returning `GithubInstallationStatus | null`, because logic written inside an activity cannot be unit-tested. `markGithubInstallationStatus` is keyed on `installationId` — the only id a webhook carries — and returns `false` for an installation this platform never connected, which is how such a delivery is marked `ignored` instead of failing the run. GitHub delivers `installation` events for every installation of the App, not just ours.

`retries: 3`, `onFailure` marks the delivery `failed` with the error, guarded to `pending → failed` so a late failure handler cannot overwrite a completed run.

### Local development

Webhooks need a public URL. **Use a `smee.io` channel**, configured as the development App's webhook URL:

```bash
npx smee-client --url https://smee.io/<channel> --target http://localhost:4000/api/webhooks/github
```

`gh webhook forward` does **not** work here, despite the obvious appeal: it creates a *repository* webhook signed with a secret the extension manages, so it never delivers `installation` events and its signatures would 401 against `GITHUB_APP_WEBHOOK_SECRET`. smee forwards `X-Hub-Signature-256`, `X-GitHub-Event`, and `X-GitHub-Delivery` verbatim, so the signature check is never bypassed in development.

Two hazards worth stating. The Hono server owns this route, not Next.js — it defaults to `:4000`, but `bun run all` auto-picks frontend+1000. And a development and a production App registration must never point at the same database: `github_app_installation.organization_id` is unique per workspace, so the two would fight over the row.

---

## Files added / changed

| Path | Change |
|---|---|
| `package.json` | `@octokit/auth-app`, `@octokit/rest` |
| `src/env.ts`, `.env.example` | six `GITHUB_APP_*` variables |
| `src/server/db/schema.ts` | `github_app_installation`, `webhook_delivery`, four enums |
| `src/server/db/types.ts` | two row types |
| `src/lib/enums/github-app.ts` | **new** — `GithubAccountType`, `GithubInstallationStatus`, `GithubWebhookEvent`, `GithubInstallationAction` |
| `src/lib/enums/webhooks.ts`, `server/lib/enums/webhooks.ts` | **new** — `WebhookProvider`, `WebhookDeliveryStatus`; `WebhookIngressOutcome` |
| `src/lib/types/{github-app,webhooks}.ts` | **new** — split so `10` never imports a GitHub file to talk about Cal.com |
| `src/lib/errors/github.ts` | `GithubResourceNotFoundError`, `GithubRestError`, `GithubInstallationNotFoundError`, `GithubInstallationAlreadyConnectedError`, `GithubInstallStateInvalidError`, `GithubAppConfigurationError` |
| `src/lib/errors/webhooks.ts` | **new** — `WebhookDeliveryPersistenceError`, `WebhookDeliveryNotFoundError`, provider-agnostic like the table |
| `src/lib/constants/{github-app,github}.ts`, `server/lib/constants/github-webhooks.ts` | state TTL/version/cookie, retry count, header names and signature prefix |
| `src/lib/constants/inngest-events.ts` | `INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS` |
| `src/lib/schemas.ts` | `githubWebhookEnvelopeSchema`, `githubInstallationCallbackSchema`, the event payload |
| `src/lib/helpers/github/resolve-rate-limit-reset.ts` | **new** — extracted from `graphql-client.ts`, which is refactored onto it |
| `src/lib/helpers/{github-app,webhooks}/*.ts` | **new** — `to-installation-status`, `to-granted-permissions`, and the pgEnum readers |
| `src/server/github/install-state.ts` | **new** — sign/verify, in `src/server/` because `src/lib/` is bundle-safe |
| `src/server/github/app-auth.ts` | **new** — the three Octokit factories |
| `src/server/github/to-github-rest-error.ts` | **new** — status → typed error |
| `server/lib/helpers/webhooks/{log-delivery,verify-signature}.ts` | **new** — the provider-agnostic ingress body; `10` is its second caller |
| `server/lib/helpers/github-webhooks/extract-delivery-facts.ts` | **new** — the GitHub half of the parameterization |
| `src/server/services/webhooks/*.ts` | **new** — `record-delivery`, `mark-delivery-status`, `find-delivery` |
| `src/server/services/github-app/*.ts` | **new** — `connect-installation`, `disconnect-installation`, `find-installation`, `mark-installation-status` |
| `server/routes/github-webhooks.ts` | **new** — first real Hono route; mounted in `server/index.ts` at `/api/webhooks/github` |
| `workers/workflows/github/process-webhook-delivery.ts` | **new**; registered in `functions.ts` |
| `workers/activities/github-app/*.ts` | **new** — `load-delivery`, `sync-installation`, `mark-delivery`, `to-inngest-error` |
| `workers/workflows/inngest-client.ts` | the new event |
| `src/app/api/github/setup/route.ts` | **new** — the callback, a route handler rather than a page |
| `src/app/org/[orgSlug]/components/github-installation-panel.tsx` | **new** — a third Card on the existing settings panel, not a `settings/github` page |
| `src/app/org/page.tsx`, `src/app/org/components/workspace-entry-redirect.tsx` | forward `?github=<outcome>` on to the chosen workspace's settings |
| `src/app/org/[orgSlug]/actions.ts` | `beginGithubInstallation`, `disconnectGithub` |

---

## Key decisions

**A GitHub App, installed by the company.** Constraint 3 in the README.

**OAuth-during-install, not a Setup URL.** The binding between a GitHub installation and a workspace is the single most important authorization fact in the assessment track. The signed `state` is necessary and not sufficient: only `GET /user/installations` proves the person connecting actually administers the installation.

**Single-use via an httpOnly nonce cookie.** Not Redis (`enableOfflineQueue: false` means a blip would break Connect outright, and nothing else here makes Redis load-bearing on a write path) and not a table (a whole migration for a ten-minute value). `sameSite: "lax"` is load-bearing — GitHub's return is a cross-site top-level GET, which `lax` permits and `strict` drops. Residual, stated rather than discovered later: within ten minutes a user can replay their own state, which only lets them do what they are already authorized to do.

**Disconnect uninstalls.** `DELETE /app/installations/{id}` with the App JWT, then the row is marked `removed` — never deleted, because `06`'s `assessment_repository.installationId` will reference it. Leaving the App installed while the platform says "disconnected" is the confusing state. The install URL is composed server-side and returned as `{ installUrl }`, so `GITHUB_APP_SLUG` never reaches the client bundle.

**Log-then-process webhooks.** Idempotent, auditable, replayable, and payload size stops being Inngest's problem.

**`text` for event and action.** Rejecting unknown deliveries at the door is the wrong failure.

**Octokit for App auth and REST.** `@octokit/auth-app` mints the App JWT, mints installation tokens, and caches them in-process — the three hand-rolled pieces this doc first specified collapse into one library. What survives unchanged: a token never crosses an Inngest step boundary, and the error mapping stays ours, duck-typed rather than importing a transitive.

**Delivery-logging services are provider-agnostic.** `src/server/services/webhooks/`, not `github-app/` — `10` importing `github-app/record-webhook-delivery` to log a Cal.com booking would look wrong immediately.

---

## Rejected alternatives

- **Widening the OAuth App's scopes.** The one-way door.
- **A platform-owned GitHub organization** as the only installation target. Recorded as an assumption in the README; the schema does not care, so it is a later policy.
- **Processing webhooks inline in the Hono handler.** GitHub's ten-second timeout, no retries, no replay.
- **Sending the full payload as the Inngest event.** Size caps, and the table is the audit trail anyway.
- **Redis for the token memo, and for the single-use state.** For the memo, `@octokit/auth-app` already caches. For the state, an outage would break Connect outright.
- **`gh webhook forward` for local delivery.** It creates a repository webhook with its own secret; `installation` events never arrive and signatures never match.
- **`@octokit/plugin-retry` / `plugin-throttling`.** A client-side retry loop inside a `step.run` fights Inngest's own retry policy.
- **A `settings/github` page.** It existed only to be the Setup URL, which the route handler replaced.

---

## Verification

1. `bun run check` passes. `db:generate` emits **four** enums and two tables — the earlier "three enums" here was wrong; `db:migrate` applies them.
2. With the App registered against a development account and the six variables set, click Connect as an owner; confirm the authorize screen lists the five permissions, that the return lands on settings, and that an `active` installation row exists with account login, type, and granted permissions recorded.
3. **The ownership test.** From a second workspace you own, start Connect, then hand-edit `installation_id` in the callback URL to the first workspace's installation id. It must fail at `GET /user/installations`. With the signed `state` alone it would have succeeded — that is the whole reason the OAuth leg exists.
4. Tamper with `state` by one character; confirm rejection before any GitHub call (the App's Advanced tab shows no request). Reload the original callback a second time; confirm it is also rejected — the nonce is single-use.
5. Sign in as a `member`-role user; confirm the Card is not rendered and calling the action directly returns `ORGANIZATION_ROLE_REQUIRED`.
6. Point smee at the Hono route. Redeliver a `ping`; confirm a `webhook_delivery` row with `provider = github` ending `ignored`.
7. Replay the same delivery from GitHub's UI; confirm exactly one row and one Inngest run.
8. Send a request with a bad signature; confirm 401 and no row.
9. Uninstall the App from GitHub; confirm the `installation.deleted` delivery marks the row `removed` and the settings page offers Connect again. Reconnect, then use the platform's Disconnect; confirm the App disappears from GitHub's installed-apps list too.
10. Mint an installation token twice within a minute from a script; confirm one network call. Mint again narrowed to one repository; confirm a *different* cache entry rather than the broad token.
11. Kill the Hono process between insert and `inngest.send`, then hit Redeliver in GitHub's UI; the delivery completes. The original gap here — a row stuck `pending` until `09` ships a sweep — is closed for the redelivery case: a conflicting insert reads the existing row's status and re-sends while it is still `pending`, and Inngest's 24-hour dedup on the event id makes a redundant send free. `09`'s cron still catches deliveries nobody redelivers.

---

## Open questions

- ~~**`Contents: write` for the README, or keep the brief platform-only?**~~ **Settled: read & write.** The brief goes into the repository at provisioning, which is where the candidate reads it first. Registered that way; see *The App* above.
- **Should the App be installable on the candidate's account instead of the company's, for a "candidate keeps everything" mode?** Possible later — the installation row is per workspace today, and this would make it per assessment.
- **One installation per workspace?** Startups occasionally have two GitHub orgs. The unique index is the cheap thing to relax.
