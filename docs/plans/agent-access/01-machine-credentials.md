# 01 — Machine Credentials

## Goal

A workspace can mint a scoped, revocable API key, and the Hono server can turn a bearer token on a request into an actor — an `organizationId` plus a scope set — that every later route authorizes against. Nothing is readable yet; this PR builds the door and the lock, and `02-read-api.md` puts rooms behind it.

## Depends on

`business-platform/01-organizations.md` — shipped at `63611bd`. The `organization`, `member` and `organizationJoinLink` tables and the `/org/[orgSlug]/settings` page all exist.

---

## Why a new credential rather than the one already enabled

`bearer()` is in the plugin list in `src/server/auth-config.ts` today. It would take a session token from a signed-in recruiter and accept it on the `Authorization` header, and it would work this afternoon. It is the wrong answer for three reasons that all bite later rather than now.

A session token is **user-bound**. Every read an agent performs is attributed to a person's login, so revoking a credential that leaked into a config file signs that person out of the web app, and a password change silently breaks the integration in a way whose cause is two weeks in the past by the time anyone notices.

A session token is **unscoped**. It carries whatever the user can do, which after `04-write-verbs.md` includes moving people through a hiring pipeline. A read-only research agent should not hold a credential that can advance a candidate to an offer stage.

A session token has **no independent lifetime**. There is no expiry a workspace admin chooses, no `lastUsedAt` to notice a key nobody uses, and no name to tell two integrations apart in an audit log.

The organization plugin's join links already solved a strictly easier version of this problem — a token, a role, an expiry, a revocation, and a use count — and the shape carries over almost unchanged.

## Settle the plugin question first

`01-organizations.md` chose Better Auth's `organization` plugin on a stated principle: a plugin that ships with the pinned version costs no new dependency and no new table conventions, so take it and switch off the paths you do not want. The same test has to be run here, not assumed either way.

**Before writing any code, check the pinned `better-auth` for an `apiKey` plugin and answer one question: can its key model express *organization* scoping, or only user scoping?** If keys are user-bound, the plugin fails on the first requirement in this doc and the hand-rolled table below is the answer. If it supports arbitrary metadata plus a `permissions` map, the plugin is very likely the answer and this doc's `api_key` table shrinks to a set of plugin options.

The decision changes roughly a hundred lines and no product behaviour. It is called out here because discovering it halfway through is how a table ends up half-owned by a plugin — which is exactly the failure `01-organizations.md` avoided by switching off `allowUserToCreateOrganization` and `disableOrganizationDeletion` rather than living beside the plugin's parallel write paths.

The schema below is written for the hand-rolled branch. It is also a fair specification of what the plugin branch must produce.

## Schema changes

```ts
/** What a machine credential is permitted to do. */
export const apiKeyScopeEnum = pgEnum("api_key_scope", [
  "search:read",
  "candidates:read",
]);

export const apiKey = pgTable(
  "api_key",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // What the settings page calls this key. There is no other way to tell two
    // credentials apart once the secret is gone.
    name: text("name").notNull(),
    // Stored in the clear so the UI can show `rm_live_a1b2c3d4…` beside the name.
    keyPrefix: text("key_prefix").notNull(),
    // SHA-256 of the secret. Unique so lookup is an index hit, not a scan.
    keyHash: text("key_hash").notNull().unique(),
    scopes: apiKeyScopeEnum("scopes").array().notNull(),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    lastUsedAt: timestamp("last_used_at"),
    expiresAt: timestamp("expires_at"),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("api_key_org_idx").on(table.organizationId)],
);
```

`ApiKeyScope` mirrors `apiKeyScopeEnum` in `src/lib/enums/agent-access.ts`, identical strings, per the two-copies rule. `04-write-verbs.md` adds members to both in the same change.

`onDelete: "cascade"` from `organization` means deleting a workspace revokes its credentials by construction rather than by a service remembering to. `createdByUserId` is `set null` for the same reason `organizationJoinLink` is: a person leaving should not delete the record that a key exists.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`. Never run these autonomously.

### The secret

Thirty-two bytes from `crypto.randomBytes`, base64url-encoded, prefixed `rm_live_`. Returned once, in the response to the create action, and never again — the same show-once contract `join-links-manager.tsx` already implements for a join token, and the same UI affordance.

`keyPrefix` stores `rm_live_` plus the first eight characters, which is enough to match a key in a log against a key in the settings list without being enough to use.

The hash is a single round of SHA-256, not bcrypt or argon2. A slow KDF exists to make dictionary attack expensive against low-entropy human passwords; the input here is 256 bits of CSPRNG output, where a dictionary does not exist and the KDF only buys per-request latency on the hot path. Because the lookup is *by* `keyHash` — the middleware hashes the presented secret and queries the unique index — there is also no secret-to-secret comparison, so nothing to make timing-safe.

## The middleware, and the dead file it revives

`server/middleware/auth.ts` exists, is documented in `.claude/rules/api-conventions.md` as the way Hono routes authenticate, and is imported by nothing. `git log -- server/` is one commit. This PR is its first real use, and it should be **generalized rather than duplicated**.

The problem with adding `server/middleware/api-key.ts` beside it is two context shapes. `AuthEnv` sets `user` and `session`; an API-key env would set `organizationId` and `scopes`; and every route after this PR would have to know which kind of caller it was written for. A route should authorize against an actor, not against a credential format.

So: both middlewares resolve into one `Variables` shape carrying the organization and the scope set, with the credential kind as a discriminant. A session-bearer caller resolves their scopes from their `member` role; an API-key caller resolves them from the key row. `AuthEnv` stays the single exported context type the rules already mandate, and `server/lib/types/agent-access.ts` holds the actor type.

The API-key path does, in order: read the bearer token, reject anything without the `rm_live_` prefix before touching the database, SHA-256 it, look up by hash, reject when `revokedAt` is set or `expiresAt` has passed, and set the actor. Scope enforcement is per-route and belongs in `02-read-api.md`, not here — the middleware answers *who*, the route answers *may they*.

`lastUsedAt` is written on success, but not synchronously on the request path. A write per request turns every read into a read plus a write on a row under contention from every concurrent agent call. Buffer it: update at most once per key per minute, tracked in Redis alongside the rate limiter that `02` adds. `lastUsedAt` exists so an admin can spot a key nobody uses; minute-granularity is far more precision than that needs.

## Key management UI

`/org/[orgSlug]/settings`, a new panel beside the existing workspace settings form, gated on `ORGANIZATION_MANAGER_ROLES` — the same gate `join-links-manager.tsx` uses, for the same reason: a credential that can read every candidate in the corpus is not a `member`-level affordance.

The panel is close to a copy of the join-links manager. Create with a name, a scope selection and an optional expiry; list with name, prefix, scopes, created-by, last-used and expiry; revoke with a confirmation. The one-time secret is shown in a copy-once block that does not survive a refresh, because it cannot.

Services follow the folder-per-operation shape: `src/server/services/agent-access/{create-api-key,list-api-keys,revoke-api-key,resolve-api-key}.ts`, throwing typed errors, framework-agnostic, no `server-only`. `resolve-api-key.ts` is the one Hono imports, which is why none of them may reach for `getUser()`.

Actions go in the existing `src/app/org/[orgSlug]/actions.ts` via `createAuthenticatedAction`, per the rule that feature-scoped actions do not get their own subfolder.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `apiKeyScopeEnum`, `apiKey` table |
| `src/lib/enums/agent-access.ts` | **new** — `ApiKeyScope`, `ApiCredentialKind` |
| `src/lib/constants/agent-access.ts` | **new** — key prefix, secret byte length, scope labels and descriptions, `lastUsedAt` write interval |
| `src/lib/errors/agent-access.ts` | **new** — `ApiKeyNotFoundError`, `ApiKeyInvalidError`, `ApiKeyRevokedError`, `ApiKeyExpiredError`, `ApiKeyScopeRequiredError` |
| `src/lib/schemas.ts` | `createApiKeySchema`, `revokeApiKeySchema` |
| `src/lib/types/agent-access.ts` | **new** — `ApiKeySummary` (the list row, secretless by construction) |
| `src/server/services/agent-access/create-api-key.ts` | **new** |
| `src/server/services/agent-access/list-api-keys.ts` | **new** |
| `src/server/services/agent-access/revoke-api-key.ts` | **new** |
| `src/server/services/agent-access/resolve-api-key.ts` | **new** — hash → actor; the one Hono imports |
| `src/server/services/agent-access/helpers.ts` | **new** — secret generation and hashing |
| `server/middleware/auth.ts` | generalized: one actor-shaped `AuthEnv` for both credential kinds |
| `server/lib/types/agent-access.ts` | **new** — the actor type |
| `src/app/org/[orgSlug]/components/api-keys-manager.tsx` | **new** — modelled on `join-links-manager.tsx` |
| `src/app/org/[orgSlug]/components/settings-panel.tsx` | render the new manager |
| `src/app/org/[orgSlug]/actions.ts` | create / list / revoke actions |
| `tests/unit/agent-access/api-key-secret.test.ts` | **new** — prefix shape, hash stability, no secret on `ApiKeySummary` |
| `tests/unit/agent-access/resolve-api-key.test.ts` | **new** — revoked, expired, unknown, malformed prefix |

## Key decisions

**Keys belong to the workspace, not to a member.** A key is infrastructure a team configures once, and tying it to a person means it dies when they leave. The cost is that the access log `02` writes says "Acme" rather than "Priya at Acme", which matters for `05-consent-and-candidate-transparency.md` and is the open question below. Adding `userId` later is a nullable column; splitting an org-scoped key into per-member keys later is a migration nobody wants.

**One actor shape, two credential kinds.** Routes authorize against `{ organizationId, scopes }` and never branch on how the caller authenticated. This is what keeps `02` from growing a session path and a key path with subtly different behaviour, and it is why `authMiddleware` is generalized instead of joined by a sibling.

**Scopes are an array column, not a bitfield or a join table.** Postgres enum arrays are queryable, readable in `psql`, and there will be single-digit scopes for the life of the product. A `api_key_scope` join table would be three more files for a list that fits in a tweet.

**Reject on prefix before hitting the database.** A malformed or foreign bearer token — a session token, a stale key from another environment, a paste error — should cost a string comparison, not a query. It also means session-bearer and API-key callers are distinguishable without a lookup.

## Rejected alternatives

- **`bearer()` session tokens.** Covered above: user-bound, unscoped, no independent lifetime.
- **JWTs with scopes in the claims.** Stateless verification is the selling point and revocation is the cost. Revoking a leaked credential immediately is the whole point of this table, and a revocation list to fix that is a database lookup — which is what the opaque token already does, with less machinery.
- **A `permissions` JSON column instead of a scope enum.** Loses the two-copies enum guarantee, is unqueryable in practice, and invites per-key exceptions that nobody can audit.
- **Reusing `organizationJoinLink` with a new role.** It is a *join* link: it grants membership on use and increments a use count. Overloading it would make a credential that reads candidates indistinguishable from one that adds people to a workspace.
- **bcrypt/argon2 for the hash.** Per-request latency for a defence that only applies to low-entropy secrets.

## Verification

1. `bun run check` passes.
2. Creating a key returns the secret exactly once; refetching the list never contains it, and `ApiKeySummary` has no field it could hide in.
3. The stored `keyHash` matches SHA-256 of the returned secret, and the stored `keyPrefix` is a strict prefix of it.
4. A revoked key, an expired key, an unknown hash and a token without the `rm_live_` prefix each fail resolution with a distinct typed error, and the last one does so without a query.
5. A `member`-role user cannot see or create keys; an `admin` and an `owner` can.
6. Deleting a workspace deletes its keys; deleting the user who created one leaves the key with a null creator.
7. `server/middleware/auth.ts` is imported by something for the first time, and `AuthEnv` is declared in exactly one place.

## Open questions

- **Does a key carry a member identity?** Org-scoped is the assumption. If `05` concludes a candidate should see *who* read them and "Acme" is not a good enough answer, this becomes a nullable `createdOnBehalfOfUserId` — cheap now, and worth deciding before the settings UI is built around one model.
- **Is there a default expiry, or do keys live forever until revoked?** Join links default to seven days because a link circulating in a Slack channel is a standing risk. A key in a deployment config is not the same object, and a key that silently expires mid-quarter is an outage. Leaning: no default, an optional expiry, and a `lastUsedAt`-driven nudge in the settings UI instead.
- **How many keys may one workspace hold?** Unbounded invites a workspace to mint one per script and never revoke any. A cap is arbitrary. Possibly neither — a count in the UI may be the whole answer.
- **Should `rm_live_` have a `rm_test_` counterpart?** Only meaningful once there is an environment worth separating, which there is not yet. Noted so the prefix is not designed as though it can never gain a sibling.
