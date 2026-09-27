# 11 — Google mailbox connection

## Goal

A member connects their own Google account and the platform gains permission to read the correspondence that member already has with candidates. It never sends, never drafts, never replies, and never reads on behalf of anyone who did not click Connect themselves.

Nothing user-visible ships beyond a *Connect Gmail* card in workspace settings and a banner when a connection needs re-consent. This is the PR that makes `12` possible and does nothing else.

## Depends on

`01-organizations.md` (membership, the settings shell, the role check). Nothing else.

This PR owns one module the rest of the platform can reuse: `src/server/lib/crypto/encrypt-secret.ts` and the `INTEGRATION_ENCRYPTION_KEY` it reads (see *Credentials are sealed at rest*). The workbench's `05-claude-credential.md` seals with the same helper; whichever lands first brings the module and the other becomes its second caller.

**Nothing depends on `11`.** A deployment that never connects a mailbox behaves exactly as `02` shipped it.

---

## Why reading a mailbox is admissible when sending is not

`09` records a hard "no email provider" line, and this PR does not cross it. Reading a mailbox someone already owns is a different *category* of dependency from sending mail as the workspace, in six ways.

| | Sending email (still refused) | Reading a connected mailbox (this PR) |
|---|---|---|
| Scope | Deployment-wide, all-or-nothing | Per member, opt-in, one Google account |
| Environment variables | A provider key and a verified sending domain the deployment cannot work without | Two, and they are `.optional()` (see *Budget*) |
| Absence | Nobody is ever notified of anything | Correspondence is simply not mirrored |
| Direction | The platform acts *outward*, as the workspace, at someone who did not opt into hearing from it | The platform reads *inward*, over mail a member already received, and writes nothing outward |
| Who is exposed | Every candidate the platform holds an address for | The connecting member, over the messages `12`'s query selects |
| Reversal | Rip out the call sites `09` enumerates | Revoke in Google, delete this PR; every lead reads exactly as `02` shipped it |

The test this PR and `12` have to keep passing, the same one any opt-in integration has to pass: **every row they write is a row a member could have pasted into a lead note.**

Two concessions belong in this section, or the table above is a sales pitch rather than an argument.

**The environment-variable row is a real loss.** An integration whose credentials a member pastes into workspace settings could say "none required", because everything it needs arrives per workspace. A Google OAuth client is a deployment-wide registration, so `11` cannot. The mitigation is that both variables are `.optional()` in `src/env.ts` and one boolean, `isMailboxConnectionAvailable()`, gates every surface that mentions the feature. `04` could make its six variables required, because the assessment track does not exist without them. `11` cannot, because `02`'s lead page must keep working without them.

**`09`'s notification gap is unchanged, and `gmail.send` is never requested.** A reader will notice that sending is one scope away. It is — and asking for it later is a re-consent campaign across every connected member, the same one-way door `02-github-ingestion.md` recorded and README Constraint 3 refused for GitHub. **The scope list is the enforcement mechanism**, which is why there is exactly one scope and why it is settled here rather than in `12`.

---

## An independent Google OAuth client, never Better Auth's social provider

The obvious design is `socialProviders.google` with `gmail.readonly` added, or `linkSocial` with extra scopes. Four arguments against, strongest last:

- **`account` stores tokens in plaintext.** `account.accessToken` and `account.refreshToken` are bare `text`. This PR establishes that a long-lived third-party credential is sealed at rest, and a Gmail refresh token is the strongest case for it: it reads private correspondence and it lasts until revoked. Routing it into `account` stores the platform's most sensitive credential in the one place the posture does not reach. Encrypting `account` instead means a Better Auth `databaseHooks` seal/open pair on a table the framework reads and writes on the sign-in path.
- **It couples sign-in to mailbox scopes.** Once "sign in with Google" and "mirror my mail" are the same row, disconnecting one threatens the other, and widening scopes later re-prompts everyone who signs in.
- **`accountLinking: { allowDifferentEmails: true }`.** That table's stated invariant is that its address *may* differ from the user's. The connected mailbox address is `12`'s dedup key and its matching key, so it has to be an authoritative fact about which mailbox was read.
- **Multiplicity.** `account` is effectively one Google account per user, platform-wide. What is needed is per `(member, workspace)`: a fractional recruiter mirrors one mailbox into three startups, and a founder in two workspaces may want it in one and not the other. `account` can express neither.

So: a separate OAuth client, registered twice (development and production), exactly as `04` registered a separate GitHub App rather than bumping the sign-in app's scopes. Same decision, same reason, README Constraint 3.

### One scope

```text
https://www.googleapis.com/auth/gmail.readonly
```

That is the entire list. `users.getProfile` is covered by it, so **the ownership proof costs no extra scope**. No `userinfo.email`, no `gmail.modify`, no `gmail.send`.

**`gmail.metadata` is rejected, and the reason is counterintuitive.** It is narrower on paper — headers only, no bodies — but it **forbids the `q` parameter**, which is the exact mechanism `12`'s narrow-scoping depends on. Taking the narrower scope would force a full-mailbox walk to find anything, so the more restricted grant produces the worse privacy posture. That trade is real and belongs in the doc rather than in a reviewer's head.

Three operational facts that are cheap now and expensive to discover late:

- `gmail.readonly` is a **restricted scope**. Production use requires OAuth verification and an annual CASA security assessment. Until then the client is capped at 100 test users behind an unverified-app interstitial. This is a cost and a timeline, not a footnote — see *Budget* and *Open questions*.
- `access_type=offline&prompt=consent` is required, or Google issues no refresh token at all.
- **A client whose publishing status is "Testing" issues refresh tokens that expire after 7 days.** Every developer hits this, and it looks exactly like revocation. Documented next to local development the way `04` documented the `gh webhook forward` trap.

---

## The flow

```text
settings ──► "Connect Gmail" ──► beginMailboxConnection      signs state, sets the nonce cookie
                                     │  returns { authorizationUrl }
                                     ▼
   https://accounts.google.com/o/oauth2/v2/auth
     ?client_id=…&redirect_uri=<APP_URL>/api/google/mailbox/callback
     &response_type=code&scope=…gmail.readonly
     &access_type=offline&prompt=consent&state=<signed>
                                     │
   /api/google/mailbox/callback?code=…&state=…&scope=…
     ├── verify state          HMAC over organizationId + userId + nonce + expiry
     ├── consume the nonce     httpOnly cookie, deleted here; state.userId must be the session user
     ├── assertOrganizationMember                       member, not owner/admin — see below
     ├── POST oauth2.googleapis.com/token               → refresh_token, access_token, scope
     ├── require gmail.readonly in the GRANTED scope    else MailboxScopeDeniedError, no row
     ├── GET users.getProfile                           → emailAddress, historyId
     └── upsert member_mailbox_connection, sealing the refresh token
                                     │
                                     ▼
              /org/<slug>/settings?mailbox=connected
```

**A Route Handler, not a page**, at `src/app/api/google/mailbox/callback/route.ts`. The same three reasons as `04`, all of which hold here: the redirect URI is one static field on the Google client and cannot carry `[orgSlug]`; consuming a single-use nonce means deleting a cookie, which a render cannot do; and there is nothing to render. Failures redirect to `/org?mailbox=<outcome>` and the existing `workspace-entry-redirect.tsx` forwards the banner to the chosen workspace, exactly as it already does for `?github=`.

### Why `users.getProfile` is mandatory, and what it is not

`04` needed `GET /user/installations` because `installation_id` arrived as a small integer in a URL anyone could hand-edit, and only that call proved the person connecting administers the installation. **There is no analogous hole here.** The code is exchanged over a back channel with the client secret, and Google will not mint a token for a mailbox the person at the consent screen does not control. Manufacturing a parallel would be theatre.

`users.getProfile` is still mandatory, for three different reasons:

1. **It is the only authoritative source of the connected address.** Taking it from `user.email` is exactly the mistake `allowDifferentEmails: true` warns about: an address the platform did not observe is not evidence of which mailbox it read. This address is `12`'s dedup and matching key.
2. **It is the liveness check.** The member is told "connected" only after a real Gmail read succeeded, never on the strength of a token exchange.
3. **It supplies the first `historyId`.** A connection stored without a watermark either syncs nothing or syncs everything.

The actual authorization gate on the grant is the **granted-scope check**. Google's consent screen lets a user un-tick a scope and the exchange still succeeds with a reduced `scope` string. A connection whose granted scope lacks `gmail.readonly` is refused at the callback, with its own outcome — never stored `active` and discovered failing on the first cron tick. This is `04`'s rule applied: *what the provider granted, not what was asked for.*

One refusal mirrors `GithubInstallationAlreadyConnectedError`: the same address cannot be connected twice in one workspace by two different members (`MailboxAlreadyConnectedError`), enforced by a unique index rather than a check-then-write.

### Who may connect

**Connect is gated on `assertOrganizationMember`. Disconnect is gated on "self, or `owner`/`admin`."**

This diverges from `04`, which gates connecting the GitHub App on `owner | admin`, and the divergence is deliberate rather than an oversight. The credential belongs to the member, not the workspace: an owner cannot connect a mailbox on someone else's behalf, because nobody can consent for them — but an owner must be able to stop the mirror when that person leaves the company. The asymmetry follows from who the grant is about.

---

## Schema changes

### A per-member table, not a generic `organization_integration`

The tempting shape is one workspace-wide integrations table with a `provider` column, ready for whatever is connected next. Three arguments against, and the third is the one that settles it.

1. **A workspace integration's one-per-workspace shape is structural, not incidental.** A webhook-style integration carries a globally unique endpoint token that identifies the workspace in a URL, workspace-level settings, and a previous signing secret kept for a rotation window OAuth does not have. Widening its unique index to `(organizationId, provider, userId)` makes `userId` nullable-and-meaningful, which is a discriminated union pretending to be a column.
2. **A mailbox has a sync lifecycle a webhook integration does not** — a cursor, a floor, a label, a last error. `04` accepted exactly this kind of sparseness on `webhook_delivery` and priced it honestly, but it bought one recovery cron, one purge, and one runbook shared across callers. Here sharing buys nothing: the connect flow differs (OAuth versus paste-a-key), the credential differs, the read path differs (poll versus webhook), and the authorization differs (member versus owner).
3. **The cascade rules are opposites.** `github_app_installation.connectedByUserId` is `set null`, because a workspace's installation outlives the person who clicked Install. **A member's Gmail grant must not outlive the member.**

```ts
export const memberMailboxConnection = pgTable(
  "member_mailbox_connection",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    // The cascade edge. Removing someone from a workspace revokes their grant,
    // which is the opposite of github_app_installation.connectedByUserId's
    // `set null`: a workspace's installation outlives the person who installed
    // it, and a member's Gmail grant must not outlive the member.
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: mailboxProviderEnum("provider").notNull(),
    status: mailboxConnectionStatusEnum("status").notNull().default("active"),
    // What Google reported for the granted token, never user.email:
    // accountLinking.allowDifferentEmails means the two routinely differ, and
    // this is the dedup and matching key 12 reads.
    emailAddress: text("email_address").notNull(),
    // AES-256-GCM via src/server/lib/crypto/encrypt-secret.ts. Nullable because
    // disconnect destroys the credential rather than flagging it: a row marked
    // disconnected that still holds a live token is one bug away from resuming.
    encryptedRefreshToken: text("encrypted_refresh_token"),
    // What Google granted, not what was asked for — the consent screen lets a
    // user un-tick a scope and the exchange still succeeds.
    grantedScopes: jsonb("granted_scopes").$type<MailboxScope[]>().notNull(),
    // Gmail's opaque history cursor. text, not bigint: the only operations
    // defined on it are equality and handing it back.
    historyId: text("history_id"),
    // The floor of any window a re-sync may read. Never moves backwards, so a
    // repeatedly-expiring cursor cannot progressively excavate an archive.
    syncedFromAt: timestamp("synced_from_at").notNull(),
    // Set when the member chooses label-scoped mode in 12. Null is the default
    // address-targeted query.
    syncLabelId: text("sync_label_id"),
    lastSyncedAt: timestamp("last_synced_at"),
    lastSyncError: text("last_sync_error"),
    connectedAt: timestamp("connected_at").notNull().defaultNow(),
    disconnectedAt: timestamp("disconnected_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("member_mailbox_connection_org_user_idx").on(table.organizationId, table.userId),
    uniqueIndex("member_mailbox_connection_org_email_idx").on(table.organizationId, table.emailAddress),
    index("member_mailbox_connection_status_synced_idx").on(table.status, table.lastSyncedAt),
  ],
);
```

**Two unique indexes, and neither is `(userId, emailAddress)`.** A unique index has to say what is forbidden, and what is forbidden is a member holding two mirrors in one workspace — not a member holding a mirror in two workspaces. `(userId, emailAddress)` says the opposite: it permits five mailboxes in one workspace and forbids nothing anyone would actually do wrong.

- `(organizationId, userId)` — one mailbox per member per workspace, and the upsert key. Reconnecting updates this row rather than replacing it, which is what keeps `12`'s `email_message_source` references intact.
- `(organizationId, emailAddress)` — the same address cannot be connected twice in one workspace. This is what makes "who mirrored this thread" a fact rather than a coin flip, and it is a stronger guarantee than deduplicating after the fact.

`(status, lastSyncedAt)` is the query `12`'s scheduler runs every five minutes.

New enums, each declared twice per the repo rule (`pgEnum` here, TS enum in `src/lib/enums/mailbox.ts`):

- **`mailbox_provider`** — `["gmail"]`. A single-value enum on day one, exactly as `04`'s `webhook_provider` is `["github"]`. It exists so `12`'s ingestion switches on a provider rather than assuming Gmail; Microsoft Graph is the obvious second, and `12`'s schema is provider-neutral by construction because it keys on RFC 5322 headers.
- **`mailbox_connection_status`** — `["active", "reauth_required", "disconnected"]`. Three states, each load-bearing: `reauth_required` is the one `invalid_grant` writes and the only one that renders a banner. A `paused` state is an open question, not a column.

`src/lib/enums/mailbox.ts` also carries two TS-only enums with no `pgEnum`: `MailboxScope` (which `grantedScopes` types, mirroring `04`'s `GithubGrantedPermissions`) and `MailboxConnectOutcome` (the `?mailbox=` values, mirroring `GithubConnectOutcome`).

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`.

---

## Credentials are sealed at rest

**This is a posture change worth naming.** It is the first place this series holds a long-lived third-party credential on a member's behalf. `04` deliberately avoided it — GitHub installation tokens expire in an hour and are minted per call, never stored. A Gmail refresh token is a bearer credential with no expiry short of revocation, which is strictly worse, and it is why `member_mailbox_connection` seals it rather than following `organizationJoinLink`'s plaintext precedent.

`src/server/lib/crypto/encrypt-secret.ts` is the module, and this PR specifies it:

- **AES-256-GCM via `node:crypto`.** A fresh random IV per seal; ciphertext, IV and auth tag stored as one base64 string, so a column is one `text` and never a triple that can drift.
- **`encryptSecret` / `decryptSecret`**, and nothing else exported. A tampered tag throws rather than returning garbage.
- **Keyed on `INTEGRATION_ENCRYPTION_KEY`** — 32 bytes, base64, in the `server` section of `src/env.ts`. It is not derived from `BETTER_AUTH_SECRET`: a separate key rotates independently, and deriving it would make rotating the auth secret also a credential re-encryption.
- **Never returned to a client, never widened to a view model.** Services open the ciphertext inside the activity that uses the token and nowhere else.

The module is deliberately provider-neutral. Any later integration that stores a long-lived credential seals it here rather than growing its own helper.

---

## Token minting

`src/server/google/mailbox-auth.ts`, shaped like `src/server/github/app-auth.ts`:

```ts
/** A live Gmail access token for one connection, minted from its sealed refresh token. */
export async function getMailboxAccessToken(input: GetMailboxAccessTokenInput): Promise<string>;

/** Drop a connection's cached token, so a status change takes effect in this process. */
export function evictMailboxAccessToken(connectionId: string): void;
```

One module-level `LRUCache` keyed on `connectionId`, max 15000, **TTL 55 minutes**. Google issues 3599 seconds; the four-minute margin is chosen for a long-running Inngest step, not copied from `04`'s 59.

> **A token never crosses an Inngest step boundary.** Inherited from `04`, restated rather than re-decided. `12`'s activities mint their own; steps return counts and ids.

**Token success is never the authorization gate.** The cache is per process, so a member who disconnects at 10:00 may leave a working cached token in three workers until 10:55. Every read path loads the connection row and checks `status === MailboxConnectionStatus.Active` first, in the same activity, before it touches a token.

### Errors and revocation

`src/server/google/to-gmail-error.ts`, **duck-typed on `status`** rather than importing a transitive — the same rule and the same stated reason as `to-github-rest-error.ts`.

| Signal | Meaning | Action |
|---|---|---|
| `400 invalid_grant` from the token endpoint | Revoked in the member's Google account, or a Testing-status refresh token aged out at 7 days | Status → `reauth_required`, write `lastSyncError`, evict the cache entry, throw `MailboxReauthRequiredError` (non-retriable) |
| `403 insufficientPermissions` from Gmail | The grant was narrowed after the fact | The same |
| `429`, `403 userRateLimitExceeded` | Quota | `RetryAfterError`; the status is untouched |
| `5xx`, network failure | A Google blip | Retry; the status is untouched |

**Only `invalid_grant` and `insufficientPermissions` change a row's status.** An over-eager flip turns a five-minute Google outage into every member in every workspace re-consenting, which is unrecoverable by any cron. `09` gains a matching runbook entry, sibling to "an installation is suspended or removed".

**Disconnect revokes at Google.** `POST https://oauth2.googleapis.com/revoke`, then null the ciphertext, set `disconnectedAt`, and mark the row `disconnected` — the row itself survives, because `12`'s source rows reference it and because `12` classifies message direction against every connected address, including disconnected ones. This is `04`'s "Disconnect uninstalls" applied: leaving the grant live in the member's Google account while the platform says "disconnected" is the confusing state.

---

## Services

`src/server/services/mailbox/`:

| Service | Notes |
|---|---|
| `connect-mailbox.ts` | The callback's service: exchange, granted-scope check, `getProfile`, seal, upsert. Throws `MailboxScopeDeniedError` and `MailboxAlreadyConnectedError`. |
| `disconnect-mailbox.ts` | Revoke at Google, null the ciphertext, mark the row. Self, or `owner`/`admin`. |
| `find-mailbox-connection.ts`, `list-mailbox-connections.ts` | Reads. Neither ever returns ciphertext or a token. |
| `mark-mailbox-status.ts` | The **single writer** of `status` and `lastSyncError`. `12`'s activities call it rather than updating the row themselves. |
| `list-mailbox-labels.ts`, `set-mailbox-sync-label.ts` | The label picker behind `12`'s strict mode. |

`src/server/google/`: `oauth-client.ts`, `gmail-client.ts`, `mailbox-auth.ts`, `to-gmail-error.ts`.

`src/app/org/[orgSlug]/actions.ts` gains `beginMailboxConnection` (signs the state and sets the httpOnly `sameSite: "lax"` nonce cookie — `lax` is load-bearing for `04`'s reason, since Google's return is a cross-site top-level GET), `disconnectMailbox`, and `setMailboxSyncLabel`.

### The signed-state helper is extracted, not copied

`src/server/github/install-state.ts` already does exactly what this flow needs: HMAC-SHA256 over a base64url JSON payload keyed on `BETTER_AUTH_SECRET`, versioned, TTL-bounded, length-checked before `timingSafeEqual`. A Google copy would be that file with one constant changed.

So it is **extracted** to `src/server/lib/oauth/signed-state.ts`, parameterized on a version constant and a payload shape, and `install-state.ts` is refactored onto it — the move `04` made with `resolve-rate-limit-reset.ts`, which was extracted from `graphql-client.ts` and the client refactored onto it. The payoff is a tripwire rather than tidiness: **`tests/unit/github-app/install-state.test.ts` must pass unmodified**, and `04`'s verification step 4 must still pass. An extraction that needs its existing test rewritten has changed behaviour, and that is checkable rather than a matter of review.

---

## UI

```text
src/app/api/google/mailbox/callback/
  route.ts                                the OAuth return; a handler, not a page
src/app/org/[orgSlug]/settings/components/
  mailbox-connection-panel.tsx            every connected address in the workspace
  mailbox-connection-row.tsx              address, member, status, last synced, disconnect
src/app/org/[orgSlug]/components/
  mailbox-reauth-banner.tsx               rendered only for a reauth_required connection
```

With the environment variables unset, `isMailboxConnectionAvailable()` is false and none of the above renders — no card, no disabled button, no "connect Gmail to enable" panel on a working surface. A workspace that never connects a mailbox is not a second-class citizen of its own product, and the chrome must not suggest otherwise.

The panel lists **every** connection in the workspace, not just the reader's. The mirror writes into shared workspace data, so who mirrored a thread has to be visible to the people reading it. The tension is named in *Open questions*.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | one table, two enums |
| `src/server/db/types.ts` | one row type |
| `src/env.ts`, `.env.example` | two optional `GOOGLE_MAILBOX_*` variables and the Cloud-console checklist |
| `src/lib/enums/mailbox.ts` | **new** — `MailboxProvider`, `MailboxConnectionStatus`, `MailboxScope`, `MailboxConnectOutcome` |
| `src/lib/errors/mailbox.ts` | **new** — `MailboxConnectionNotFoundError`, `MailboxAlreadyConnectedError`, `MailboxScopeDeniedError`, `MailboxReauthRequiredError`, `MailboxConfigurationError` |
| `src/lib/types/mailbox.ts`, `src/lib/schemas.ts` | connection view models; the callback and token-response schemas |
| `src/lib/constants/mailbox.ts` | **new** — scope, state TTL and version, cookie name, token cache TTL |
| `src/lib/helpers/mailbox/to-granted-scopes.ts` | **new** — pure; mirrors `to-granted-permissions.ts` |
| `src/server/lib/crypto/encrypt-secret.ts` | **new unless already shipped** — AES-256-GCM `encryptSecret` / `decryptSecret`; `INTEGRATION_ENCRYPTION_KEY` in `src/env.ts` alongside it |
| `src/server/lib/oauth/signed-state.ts` | **new** — extracted from `install-state.ts`, which is refactored onto it |
| `src/server/google/{oauth-client,gmail-client,mailbox-auth,to-gmail-error}.ts` | **new** |
| `src/server/services/mailbox/*.ts` | **new** |
| `src/app/api/google/mailbox/callback/route.ts` | **new** — a route handler rather than a page |
| `src/app/org/[orgSlug]/settings/components/mailbox-connection-panel.tsx`, `mailbox-connection-row.tsx` | **new** |
| `src/app/org/[orgSlug]/components/mailbox-reauth-banner.tsx` | **new** |
| `src/app/org/page.tsx`, `src/app/org/components/workspace-entry-redirect.tsx` | forward `?mailbox=<outcome>` |
| `src/app/org/[orgSlug]/actions.ts` | `beginMailboxConnection`, `disconnectMailbox`, `setMailboxSyncLabel` |
| `tests/unit/mailbox/to-granted-scopes.test.ts` | **new** |

---

## Budget

### No new packages

- **`googleapis`** — around 20 MB unpacked, generated types for every Google API, `google-auth-library` and `gaxios` pulled in transitively, and its own retry and pagination, which would fight Inngest exactly as `@octokit/plugin-retry` would. `04` rejected that plugin by name. Forty times `@octokit/rest`'s footprint for five endpoints.
- **`google-auth-library` alone** — the real contender, and the argument against it is the interesting one. `@octokit/auth-app` won in `04` because App authentication needed an RS256 JWT, a token-minting endpoint, and a cache: three hand-rolled pieces collapsing into one library. Here the library's entire job is **one `POST` to `oauth2.googleapis.com/token` with four form fields and no signing**, and its `OAuth2Client` caches per instance rather than per process, so the shared-cache property `04` fought for would have to be rebuilt around it anyway. *The thing the library does is the thing that is trivial here.* That is why one repo can rationally pick Octokit for GitHub and a `fetch` wrapper for Google.

Chosen: a hand-rolled wrapper in `src/server/google/`. Bearer auth, plain JSON, error classes already ours. The surface, listed so the scope is visible:

```text
POST https://oauth2.googleapis.com/token           (authorization_code | refresh_token)
POST https://oauth2.googleapis.com/revoke
GET  /gmail/v1/users/me/profile
GET  /gmail/v1/users/me/labels                            (11, the label picker)
GET  /gmail/v1/users/me/history?startHistoryId=&labelId=  (12)
GET  /gmail/v1/users/me/messages?q=                       (12, bounded backfill)
GET  /gmail/v1/users/me/messages/{id}?format=metadata|full (12)
```

Zero new packages, so CLAUDE.md's "never install packages without being asked" is never invoked.

### Environment

```ts
GOOGLE_MAILBOX_CLIENT_ID: z.string().min(1).optional(),
GOOGLE_MAILBOX_CLIENT_SECRET: z.string().min(1).optional(),
```

**`.optional()` is the load-bearing part**, and it is what keeps this from being a deployment dependency: unset means the feature does not exist and nothing else changes.

Named `GOOGLE_MAILBOX_*` rather than `GOOGLE_CLIENT_*` for the reason `04` separated `GITHUB_APP_CLIENT_ID` from `GITHUB_CLIENT_ID`: a future "Sign in with Google" gets the unprefixed pair, and the two must never be the same client. The redirect URI is derived from `NEXT_PUBLIC_APP_URL` rather than becoming a third variable, but it has to be registered verbatim in the Cloud console, and development and production get **two separate clients**, for the same reason `04` registered two Apps.

`INTEGRATION_ENCRYPTION_KEY` is the key `encrypt-secret.ts` reads (see *Credentials are sealed at rest*). It is not a mailbox variable and is not counted in the table above: it seals every long-lived credential the platform holds, and the workbench's credential escrow already requires it. If this PR lands first, it adds the variable to the `server` section.

`.env.example` gains a `# --- Google mailbox (optional) ---` section carrying the console checklist — create a project, enable the Gmail API, configure the consent screen as External, add the restricted scope, add test users, create a Web application client, add the redirect URI — which is the analogue of `04`'s App-registration steps and belongs in the repo rather than a wiki.

---

## Key decisions

**An independent OAuth client, never a scope bump on sign-in.** README Constraint 3, second occurrence. Plaintext tokens, coupled sign-in, and one Google account per user platform-wide are three separate disqualifications.

**One scope, and the ownership proof is free inside it.** `gmail.readonly` covers `users.getProfile`, so nothing is asked for twice.

**The granted scope is checked, not the requested one.** A consent screen with a scope un-ticked still returns a token.

**Connect is a member act; disconnect is a member-or-manager act.** The credential is the member's; the mirror is the workspace's.

**Disconnect revokes at Google and destroys the ciphertext, and the row survives.** Anything else leaves a live grant behind a UI that says otherwise.

**Only `invalid_grant` and `insufficientPermissions` disable a mailbox.** Every other failure is transient by assumption, because the cost of being wrong in that direction is a mass re-consent.

**The signed-state helper is extracted rather than copied**, with `04`'s existing test as the tripwire.

**Optional environment variables are what make this admissible.** If they were required, this PR would be the deployment-wide vendor dependency the series has refused eight times.

---

## Rejected alternatives

- **Better Auth's Google social provider, or `linkSocial` with extra scopes.** Plaintext tokens on the sign-in path, coupled consent, and one account per user.
- **A generic workspace-wide `organization_integration` table.** A nullable-and-meaningful `userId`, and opposite cascade rules.
- **`googleapis`.** Twenty megabytes and a retry policy that fights Inngest.
- **`google-auth-library` alone.** It solves the part that is already trivial, and caches in the wrong place.
- **`gmail.metadata`.** Narrower on paper, worse in practice: no `q`, so no narrow query.
- **A Google Workspace service account with domain-wide delegation.** One admin authorizes the entire domain. It only works for Workspace customers, and it removes the member's own consent from the loop — the enterprise answer, and the wrong one for a per-member opt-in.
- **Storing the access token.** It lasts an hour; the cache is the right place, and a stored one is a credential with no upside.
- **IMAP with an app password.** A permanent full-mailbox credential, no scope, no revocation UI worth the name.

---

## Verification

1. `bun run check` passes; `db:generate` emits **one table and two enums**.
2. With `GOOGLE_MAILBOX_*` unset, confirm there is no Connect card, no banner, and no upsell anywhere in the workspace — and that settings renders exactly as `01` left it.
3. Connect as a signed-in member; confirm one row, `status = active`, a sealed refresh token that is unreadable in the database, and that no server component ships the ciphertext or a token to the client — check the network payload, not just the render.
4. Sign in with a Better Auth email that differs from the Google account's address; confirm the stored `emailAddress` is **Google's**.
5. Un-tick the Gmail scope on the consent screen; confirm `MailboxScopeDeniedError`, an outcome banner, and **no row**.
6. Replay a used `state`; confirm it is refused because the nonce cookie is gone. Tamper with one byte of the signature; confirm refusal.
7. Have a second member connect the same Google address in the same workspace; confirm `MailboxAlreadyConnectedError`. Connect the same address in a *different* workspace; confirm it succeeds.
8. Call `getMailboxAccessToken` twice inside a minute; confirm one network call. Disconnect, then call a read path; confirm the status gate refuses **before** the cache is consulted.
9. Revoke access from Google's third-party-access page; run a token mint; confirm `reauth_required`, a populated `lastSyncError`, and the banner.
10. Return a 503 from the token endpoint; confirm a retry and that the row's `status` is **not** changed.
11. Disconnect; confirm the grant disappears from Google's third-party list, the ciphertext is null, and the row remains. Remove the member from the workspace; confirm the connection row cascades. Delete the user; confirm the same.
12. **Re-run `04`'s verification step 4 unmodified, and `tests/unit/github-app/install-state.test.ts` unmodified.** Both must pass after the signed-state extraction. This is the anti-rot tripwire.

---

## Open questions

- **OAuth verification and CASA.** A restricted scope needs both for production, and the assessment recurs annually with a real cost. Does v1 ship to at most 100 test users behind the unverified interstitial while verification is in flight, or does it block on it? The lean is to ship unverified and start verification in parallel, because the feature is worth nothing unverified either way.
- **A `paused` status.** A member on leave might want the mirror stopped without losing the grant. It is one enum value, and it is deferred because `disconnected` plus reconnect already covers it at the cost of a re-consent.
- **Should every member see which addresses their colleagues connected?** Yes in this design, because the mirror writes into shared workspace data and provenance has to be visible to whoever reads it. The tension is real: the panel tells a workspace which of its members mirror their mail, which is itself a fact about them.
- **Microsoft Graph as the second provider.** `mailbox_provider` exists for it and `12`'s schema is header-keyed rather than Gmail-keyed. Nothing else has been designed.
- **Per-member-global connection with a per-workspace toggle.** One grant, several workspaces, one row per workspace pointing at it. Fewer consent screens for a fractional recruiter; a much worse blast radius, since one revocation stops three workspaces. Not taken, but it is the design to revisit if multi-workspace members become common.
