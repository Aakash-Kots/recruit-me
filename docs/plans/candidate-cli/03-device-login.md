# 03 — `recruit-me login` via device authorization

## Goal

Give the CLI a real user identity. After this PR:

- `recruit-me login` prints a short code and opens the browser. The signed-in candidate approves it on `/dashboard/device`, and the CLI stores a Better Auth session token (mode 0600).
- `recruit-me whoami` and `recruit-me logout` work.
- A new Hono route group, `/api/cli`, authenticates that token with the existing `authMiddleware` and serves `GET /me` and `GET /assessments`.

This is the foundation for `submit` (04) and every later user-scoped command.

## Depends on

- **02**, for the package name, the Node runtime, and `runtime/origins.ts` (web and API origins).
- **Existing:**
  - `src/server/auth-config.ts:73`: the `plugins` array already includes `bearer()`.
  - `src/lib/auth-client.ts`
  - `src/middleware.ts`: `PROTECTED_ROUTES` already covers `AppRoute.Dashboard`.
  - `server/middleware/auth.ts`: `authMiddleware` calls `auth.api.getSession({ headers })`, which accepts `Authorization: Bearer <session token>` through the bearer plugin.
  - `server/index.ts:47-50`: route mounting.
  - `listCandidateAssessments` (`src/server/services/assessments/list-candidate-assessments.ts`).
- **Better Auth's `deviceAuthorization` plugin.** It's present in the installed `better-auth` (1.4.22 resolves from `~1.4.18`), at `better-auth/plugins`. Its endpoints are `/device/code`, `/device/token`, `/device`, `/device/approve` and `/device/deny`.

---

### 1. Server: the plugin

The plugin is appended to `plugins` in `src/server/auth-config.ts`:

```ts
deviceAuthorization({
  expiresIn: CLI_DEVICE_CODE_EXPIRES_IN,       // "10m"
  interval: CLI_DEVICE_POLL_INTERVAL,          // "5s"
  verificationUri: `${env.NEXT_PUBLIC_APP_URL}${AppRoute.DashboardDevice}`,
  // One first-party client. Anything else asking for a code is refused.
  validateClient: (clientId) => clientId === RECRUIT_ME_CLI_CLIENT_ID,
}),
```

- **Constants** go in a new `src/lib/constants/cli.ts`: `RECRUIT_ME_CLI_CLIENT_ID = "recruit-me-cli"` and the two durations. They're bundle-safe, so the CLI imports the client id from here through its `@/lib` inlining.
- **Route.** `AppRoute.DashboardDevice = "/dashboard/device"` is added to `src/lib/enums/routes.ts`.
- **Client.** `src/lib/auth-client.ts` adds `deviceAuthorizationClient()` to `createAuthClient({ plugins: [...] })`.

### 2. Web: the approval page

The page is `src/app/dashboard/(shell)/device/page.tsx`. Middleware and the dashboard gate already require a signed-in user; a signed-out visitor goes to login with `callbackPath` set and comes back.

- The page reads `?user_code=`, which the CLI opens as `verification_uri_complete`. It renders a new `components/approve-device-card.tsx` client component:
  - a code input, prefilled from the query and uppercased as the candidate types;
  - the copy: "Approve **recruit-me CLI** to act as {user.email}? It will be able to submit your assessments.";
  - Approve and Deny buttons (shadcn `Button`, `cursor-pointer`).
- On submit it calls `authClient.device({ query: { user_code } })` to validate the code, then `authClient.device.approve({ userCode })` or `.deny(...)`.
- Result states:
  - approved: "You can close this tab"
  - denied
  - expired or invalid: "Run `recruit-me login` again"
- All copy is candidate-facing and names what's being granted. The page is deliberately plain: it's a security prompt, not a feature.

### 3. Hono: `/api/cli`

The new route file is `server/routes/cli.ts`, mounted with `app.route("/api/cli", cliRoutes)` in `server/index.ts`. Every route uses `authMiddleware` with `AuthEnv`. CORS is irrelevant because the CLI isn't a browser.

- **`GET /me`** returns `{ id, email, name }`.
- **`GET /assessments`** calls `listCandidateAssessments({ userId })`, which gains `repositoryFullName: string | null` through a left join on `assessmentRepository` by `assessmentId`. `AssessmentCandidateSummary` in `src/lib/types/assessments.ts` gains the field. The dashboard list ignores it. 04 uses it to match `git remote` to an assessment, and it's what a future `recruit-me assessments` prints.

Responses are named types in `src/lib/types/cli.ts` (`CliMe`, `CliAssessmentSummary`), and the CLI parses them against schemas in `src/lib/schemas.ts` (`cliMeSchema`, `cliAssessmentSummarySchema`). A typed service error maps to 4xx the same way `server/routes/harness.ts` does it today.

### 4. CLI: commands

**`commands/login.ts`**
1. `POST {web}/api/auth/device/code` with `{ client_id: RECRUIT_ME_CLI_CLIENT_ID }`.
2. Print:
   ```text
   recruit-me: open https://…/dashboard/device and enter  WDJB-MJHT
   ```
   Then try to open `verification_uri_complete` with the platform opener (`open` / `xdg-open` / `start`, via `node:child_process`). If that fails, printing is enough.
3. Poll `POST {web}/api/auth/device/token` at the server's `interval`:
   - `authorization_pending`: keep polling
   - `slow_down`: add 5s to the interval
   - `access_denied` or `expired_token`: stop with a clear message and exit 1
4. On success, `GET {api}/api/cli/me` with the token, then write the credentials file and print `Signed in as <email>`.

**`runtime/credentials.ts`** stores credentials at `${XDG_CONFIG_HOME:-~/.config}/recruit-me/credentials.json` with mode 0600, next to the existing connection files (`runtime/paths.ts`):

```ts
type StoredCredentials = {
  token: string;
  webOrigin: string;
  apiOrigin: string;
  email: string;
  signedInAt: string;
};
```

- **`commands/logout.ts`** calls `POST {web}/api/auth/sign-out` with the bearer token (best-effort), then deletes the file.
- **`commands/whoami.ts`** calls `GET /api/cli/me`. A 401 prints "Session expired. Run `recruit-me login`." and deletes the stale file.
- **`runtime/api-client.ts`** holds a small `callCliApi({ path, method, body })`. It reads the credentials, sets `Authorization: Bearer`, applies a 15s timeout, parses the typed error envelope, and turns a 401 into one `NotSignedInError`. This is the policy the later commands share, so it isn't a pass-through wrapper.
- **`main.ts`**: `HarnessCommand` gains `Login`, `Logout` and `Whoami`, plus the dispatcher cases and usage text.

## Schema changes

The plugin needs Better Auth's `deviceCode` model. Add the matching Drizzle table to `src/server/db/schema.ts` in the same style as the existing Better Auth tables:

```ts
export const deviceCode = pgTable("device_code", {
  id: text("id").primaryKey(),
  deviceCode: text("device_code").notNull(),
  userCode: text("user_code").notNull(),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at").notNull(),
  status: text("status").notNull(),
  lastPolledAt: timestamp("last_polled_at"),
  pollingInterval: integer("polling_interval"),
  clientId: text("client_id"),
  scope: text("scope"),
});
```

`status` stays `text`: the plugin owns its values (`pending` / `approved` / `denied`), and we never branch on them, so there's no `pgEnum` twin to keep in sync. If the Drizzle adapter needs an explicit mapping for the table, it's registered where the other Better Auth tables are. Check how `auth-config.ts` passes `schema`.

> After editing `src/server/db/schema.ts`, run `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/auth-config.ts` | `deviceAuthorization` plugin |
| `src/server/db/schema.ts` | `device_code` table |
| `src/lib/auth-client.ts` | `deviceAuthorizationClient()` |
| `src/lib/constants/cli.ts` | **new**: client id, durations |
| `src/lib/enums/routes.ts` | `AppRoute.DashboardDevice` |
| `src/lib/types/cli.ts`, `src/lib/schemas.ts` | **new** response types and schemas |
| `src/lib/types/assessments.ts`, `src/server/services/assessments/list-candidate-assessments.ts` | `repositoryFullName` |
| `src/app/dashboard/(shell)/device/page.tsx`, `components/approve-device-card.tsx` | **new** approval page |
| `server/routes/cli.ts`, `server/index.ts` | **new** `/api/cli` group |
| `harness-cli/commands/login.ts`, `logout.ts`, `whoami.ts` | **new** |
| `harness-cli/runtime/credentials.ts`, `runtime/api-client.ts`, `runtime/open-browser.ts` | **new** |
| `harness-cli/main.ts`, `harness-cli/README.md` | commands and docs |

## Key decisions

- **Device authorization, not a pasted token.** The candidate never copies a secret, and the approval page names exactly what's being granted.
- **The session token is the credential.** `bearer()` and `authMiddleware` already accept it, so there's no new token type, secret or table beyond the plugin's own.
- **The approval page is inside `/dashboard`.** Existing middleware and gate handle sign-in and the callback.
- **One allowed client id.** A phishing page can't mint codes under another client name.

## Rejected alternatives

- **Reusing the per-assessment push or repo token for user actions.** It proves the assessment, not the person, and agents can read it (README constraint 1).
- **A localhost callback server (OAuth loopback).** It breaks over SSH, in containers and in Codespaces, where device flow works.
- **A personal access token page.** It's more UI and a long-lived secret the candidate has to paste and store themselves.

## Verification

1. `bun run check` passes.
2. Vitest:
   - `/api/cli/me` returns 401 without a bearer token and the user with one. Mock `auth.api.getSession` as `tests/unit` already does for Hono auth, if it does; otherwise mock `authMiddleware`'s dependency.
   - `listCandidateAssessments` returns `repositoryFullName` and `null` when unprovisioned.
3. `bun test` in `harness-cli/`, with a mocked `fetch`:
   - the login polling loop through `authorization_pending`, then `slow_down`, then success;
   - `access_denied` and `expired_token` exits;
   - the credentials file is written with mode 0600;
   - a `whoami` 401 clears the credentials.
4. **Manual, on your running stack:**
   1. Run `node dist/recruit-me.js login --web <app> --api <api>`.
   2. Approve in the browser and confirm `whoami` prints the email.
   3. Deny once and confirm the CLI exits cleanly.
   4. Let a code expire (10 min) and confirm the message.

## Open questions

- Should CLI sessions carry a marker (for example `session.userAgent` starting with `recruit-me-cli/`) so a future account page can list and revoke them separately from browser sessions?
- Should device sessions get a shorter lifetime than browser sessions?
