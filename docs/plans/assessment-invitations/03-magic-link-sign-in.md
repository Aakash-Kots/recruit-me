# 03 — Magic Link Sign-in

## Goal

Give every account a passwordless way back in, and make every sign-in land where the reader was going. This PR installs Better Auth's magic-link plugin (`disableSignUp`, a hasher we own, 15-minute links), adds **Email me a sign-in link** to `/login` behind a per-email Redis limit, turns `/login?error=…` into a recovery screen for dead links, and carries a `callbackURL` through the middleware, `requireUser()`, both auth forms and the GitHub button.

It sends no product email except the sign-in link and writes no domain rows. `04` builds the invitation link on the same plugin config and reuses the hasher, the email normaliser and the `callbackURL` helpers.

README rows delivered: **Signing back in** (the "Email me a sign-in link" route for all three account kinds, and GitHub/password landing on the destination), **Rate limits** (per email on `/login`), **Recovery** (the generic `/login?error` screen; the assessment-scoped **Send a new link** is `04`), and the **Existing behaviour** row "Login and signup always land on `/dashboard`". Decision-log rows implemented: Sign-up through links, Login-page link lifetime, Link storage (hasher only; `currentLinkIdentifier` is `04`), Email normalisation.

## Depends on

`01-email-foundation.md` (the send service, the base template, the console transport used when `RESEND_API_KEY` is unset). Existing: `src/server/auth-config.ts`, `src/server/auth.ts`, `src/middleware.ts`, the `(auth)` terminal components, `src/shared-components/github-auth-button.tsx`, the `RateLimiterRedis` + `RateLimiterMemory` insurance pattern in `src/app/dashboard/actions.ts`, `src/server/redis.ts`.

---

## Plugin configuration

`src/server/auth-config.ts` gains:

```ts
disabledPaths: [MAGIC_LINK_SIGN_IN_PATH],          // "/sign-in/magic-link", file-local constant
plugins: [
  bearer(),
  organization({ … }),                              // unchanged
  magicLink({
    expiresIn: MAGIC_LINK_EXPIRES_IN_SECONDS,       // 15 * 60
    disableSignUp: true,
    storeToken: { type: "custom-hasher", hash: hashMagicLinkToken },
    sendMagicLink,
  }),
],
```

- **`expiresIn`** is seconds (`magic-link/index.mjs:63`). It sets the lifetime of login-page links only; `04`'s adopt step overwrites `verification.expiresAt` with the invitation's.
- **`disableSignUp`**: verify redirects `new_user_signup_disabled` instead of creating a user (`index.mjs:129-138`). Links reach only accounts that exist.
- **`storeToken`**: `hashMagicLinkToken` (`src/lib/helpers/auth/hash-magic-link-token.ts`) is SHA-256 over the UTF-8 token, base64url without padding, via `crypto.subtle`. It is pure, bundle-safe and runs in Next, Bun (Hono) and Inngest workers. `04` calls it to compute `currentLinkIdentifier = hashMagicLinkToken(token)`, which is exactly the `verification.identifier` Better Auth writes (`index.mjs:30-34, 56-58`).
- **`disabledPaths`** removes `POST /api/auth/sign-in/magic-link` from the HTTP router (`api/index.mjs:155-157`). `auth.api.signInMagicLink` does not pass through the router, so server calls still work. Without this, anyone could POST the public endpoint and skip the Redis limit the login action enforces. `GET /magic-link/verify` stays public.
- **No `magicLinkClient()`**. The login page requests links through a server action (below), so nothing in the browser calls `authClient.signIn.magicLink`, and the client plugin would be dead code. `src/lib/auth-client.ts` is unchanged.

The plugin's own `rateLimit` (5 per 60 s per IP) is left at its default and not relied on. It only runs in production, keeps counts in process memory, and never sees `auth.api` calls (README, Rate limits).

---

## Sending the link

`src/server/services/auth/send-magic-link.ts` exports `sendMagicLink({ email, url, token })`, the function handed to the plugin. It is framework-agnostic: no `server-only`, no Zod, no `getUser()`.

1. `normalizedEmail = normalizeEmailAddress(email)`.
2. Send the **sign-in link** email to `normalizedEmail` through `01`'s `sendEmail`, with template `{ kind: EmailTemplateKind.SignInLink, props: { signInUrl: url, expiresInMinutes: MAGIC_LINK_EXPIRES_IN_SECONDS / 60 } }` (`01`'s `sign-in-link-email.tsx`: "works once, expires in 15 minutes").
3. A send failure propagates; nothing is caught or logged here. Better Auth's endpoint wrapper swallows only `APIError` (`api/to-auth-endpoints.mjs`), so `01`'s typed email errors reject `auth.api.signInMagicLink` and the caller answers with a retryable error.

`sendMagicLink` doesn't check whether the account exists. With `/sign-in/magic-link` closed by `disabledPaths`, only two things call `auth.api.signInMagicLink`: `requestSignInLink` (below), which checks for the account first, and `04`'s capture, which issues links for a user it already resolved. Better Auth also passes an endpoint `ctx` as a second argument (`index.mjs:73-77`); the service ignores it.

### Link capture lives in `04`

The README PR index places the link-capture context in `04`. Nothing in `03` issues a link it must not send, so a capture context here would have no production caller (no-dead-code rule). `04` adds `src/server/services/auth/magic-link-capture.ts`, an `AsyncLocalStorage<MagicLinkCaptureSink>` without `server-only` so Inngest workers can use it. It also adds one branch at the top of `sendMagicLink`: when a capture is active, hand `{ url, token }` to the sink and return before step 1. `03` shapes the service so that branch is a prepend, not a rewrite.

### Email normalisation

`src/lib/helpers/auth/normalize-email-address.ts` exports `normalizeEmailAddress(raw)`, which is `raw.trim().toLowerCase()`. It is pure and tested. `03` uses it for the limiter key, the account lookup and the recipient. `02` uses it for `assessment_invitation.recipientEmail`, and `04` uses it before guest lookup and creation.

**Shared with `02`.** `03` shipped the helper and `tests/unit/auth/normalize-email-address.test.ts`; `02` reuses them rather than recreating either.

---

## "Email me a sign-in link"

### The service

`src/server/services/auth/request-sign-in-link.ts` exports `requestSignInLink({ email, callbackPath }): Promise<void>`. It is the only way to issue a sign-in link that gets sent, not captured. Three callers use it: the public `/login` action (`03`), `04`'s authenticated "verify your email" prompt, and `06`'s "verify your account email" step. It is framework-agnostic: no `server-only`, no Zod, no `getUser()`, no `next/headers`.

```text
requestSignInLink({ email, callbackPath })
  1. normalizedEmail = normalizeEmailAddress(email)
     safeCallbackPath = resolveSafeCallbackPath(callbackPath)
  2. signInLinkRateLimiter.consume(normalizedEmail)     RateLimiterRes → throw SignInLinkRateLimitError
  3. user where user.email = normalizedEmail (Drizzle)  none → throw SignInLinkAccountNotFoundError (nothing issued, nothing sent)
  4. auth.api.signInMagicLink({
       body: { email: normalizedEmail, callbackURL: safeCallbackPath,
               errorCallbackURL: buildAuthRouteHref({ route: AppRoute.Login, callbackPath: safeCallbackPath }) },
       headers: new Headers() })                        → sendMagicLink sends
```

- **Limiter.** A module-level `RateLimiterRedis` in the service file (`keyPrefix: "sign-in-link"`, `SIGN_IN_LINK_RATE_LIMIT` = 3 per `SIGN_IN_LINK_RATE_LIMIT_WINDOW_SECONDS` = 900) with a `RateLimiterMemory` insurance limiter, the same pattern as `src/app/dashboard/actions.ts`. `SignInLinkRateLimitError` lives in `src/lib/errors/auth.ts` (code `SIGN_IN_LINK_RATE_LIMITED`). All callers share one budget per email.
- **`src/server/redis.ts` loses `import "server-only"`.** The file uses only `ioredis` and no Next API, so the CLAUDE.md rule doesn't call for the marker. With it, this service couldn't be imported outside Next. No existing service imports Redis today, so this is the first one that needs it.
- **Order matters.** The limit is consumed before the lookup, so asking about unknown emails spends the same budget as asking for a link. Checking for the account *before* `signInMagicLink` means no orphan `verification` row is written for an unknown email. A failure inside `signInMagicLink` (the insert or the send) propagates unwrapped.
- **`new Headers()`.** The endpoint requires headers (`requireHeaders: true`) but reads none for issuance. Passing an empty object keeps the service free of request context. Better Auth's `originCheckMiddleware` skips `auth.api` calls, so step 1 is what checks `callbackPath`; verify checks it again (`index.mjs:83-93`).

### The public action

`requestLoginSignInLink` in the new `src/app/(auth)/actions.ts` is written inline, because `createAuthenticatedAction` requires a session. It only parses `signInLinkRequestSchema` (`email`, `callbackPath`), calls the service, and returns `ActionResult<SignInLinkRequestOutcome>` (`src/lib/enums/auth.ts`: `Sent`, `AccountNotFound`):

- A malformed email returns `VALIDATION_ERROR` (format only).
- A sent link returns `{ ok: true, data: SignInLinkRequestOutcome.Sent }`, and the form shows the sent notice.
- `SignInLinkAccountNotFoundError` returns `{ ok: true, data: SignInLinkRequestOutcome.AccountNotFound }`. It is not a failure to the reader: the form offers sign-up in place, carrying the typed email in page state, never in the URL.
- `SignInLinkRateLimitError` returns `{ ok: false, error }`.
- Anything else is logged through `summarizeErrorForLog` (never the message, which can carry the email or the link) and returns `SignInLinkUnavailableError`'s code and retryable message.

The page no longer hides whether an account exists, because email/password sign-up already reveals it (Key decisions). The limit runs in the service, not in the client SDK, because the Better Auth client would call the HTTP endpoint that `disabledPaths` closes.

---

## `callbackURL` plumbing

### The safe-path rule

`src/lib/helpers/auth/resolve-safe-callback-path.ts` exports `resolveSafeCallbackPath(raw: string | undefined): string`. It is pure, tested, and imports only `AppRoute`, so it is Edge-safe. It returns `raw` only when it matches `^\/(?![\/\\])[\w\-.+/@]*$`: starts with `/`, not `//` or `/\`, and has no scheme, query, fragment or percent-escape. It also must not be `/login` or `/signup`. Anything else returns `AppRoute.Dashboard`.

The rule is deliberately a strict subset of Better Auth's relative-path pattern (`auth/trusted-origins.mjs`), checked both before and after one `decodeURIComponent`. A nested value like `errorCallbackURL=/login?callbackURL=%2Fdashboard%2Fassessments%2F<id>` is decoded once by verify (`index.mjs:85-91, 112`). It must still pass Better Auth's check, and a callback path carrying its own `?` would not.

`src/lib/helpers/auth/build-auth-route-href.ts` exports `buildAuthRouteHref({ route, callbackPath })`. It returns `route` alone when `callbackPath` is `AppRoute.Dashboard`, otherwise `` `${route}?callbackURL=${encodeURIComponent(callbackPath)}` ``. The query key is `CALLBACK_URL_SEARCH_PARAM` (`"callbackURL"`).

### Where it flows

| Site | Change |
|---|---|
| `src/middleware.ts` | Protected route, no cookie → redirect to `buildAuthRouteHref({ route: Login, callbackPath: pathname })`. Protected route with a cookie → `NextResponse.next({ request: { headers } })`, setting `REQUEST_PATHNAME_HEADER` (`x-request-pathname`) to `pathname` and overwriting any client-sent value. The query string is dropped (Open questions). |
| `src/server/auth.ts` `requireUser()` | Reads `REQUEST_PATHNAME_HEADER` from `headers()` and redirects to `buildAuthRouteHref({ route: Login, callbackPath: resolveSafeCallbackPath(header) })`. Still takes no arguments: layouts and server components can't see the pathname, and the middleware already can. |
| `src/server/auth.ts` `redirectSignedInUser({ callbackURL })` | **new**, the **signed-in destination resolver**: `getUser()`; if signed in, `redirect(resolveSafeCallbackPath(callbackURL))`. Shared by both auth pages. **Seam for `04`:** `04`'s invitation `errorCallbackURL` carries `callbackURL=/dashboard/assessments/<id>` beside `assessment=<id>`, so a dead invitation link opened while signed in reaches the assessment through this resolver unchanged. |
| `src/app/(auth)/layout.tsx` | Drops the `getUser()` bounce. Layouts receive no `searchParams`, so only the pages can bounce to the destination. |
| `src/app/(auth)/login/page.tsx`, `signup/page.tsx` | Read `callbackURL` and `error`. `await redirectSignedInUser({ callbackURL })`, then `callbackPath = resolveSafeCallbackPath(callbackURL)`. This also covers a signed-in user who opens a dead link. Pass `callbackPath` and `resolveAuthCallbackError({ rawErrorCode: error, routeMode })` to `AuthTerminal`. |
| `auth-terminal.tsx` → `auth-terminal-flow.tsx` → `auth-terminal-form.tsx` | Thread `callbackPath`. The form's success path becomes `router.replace(callbackPath)` instead of `AppRoute.Dashboard`. |
| `auth-terminal-flow.tsx` → `GithubAuthButton` (SignIn) | `callbackUrl` and `newUserCallbackUrl` = `callbackPath`. `errorCallbackUrl` = `buildAuthRouteHref({ route: AUTH_ROUTE_SELF_HREF[routeMode], callbackPath })`. Better Auth's OAuth error redirect appends `&error=` when the URL already has a query (`api/routes/callback.mjs:58-63`). |
| `src/shared-components/github-auth-button.tsx` | The SignIn variant's three URL props widen from `AppRoute` to `string`. The Link variant keeps `AppRoute`; its only caller, `github-link-card.tsx`, is unchanged. |

---

## Recovery on `/login?error`

Magic-link verify redirects to `errorCallbackURL` with `error` set (`index.mjs:113-138`). The error codes a user can reach become an enum in `src/lib/enums/auth.ts`:

```ts
/** `error` values the magic-link verify endpoint appends on its errorCallbackURL redirect. */
export enum MagicLinkCallbackError {
  ExpiredToken = "EXPIRED_TOKEN",
  InvalidToken = "INVALID_TOKEN",                     // used, replaced, revoked, or mangled
  NewUserSignupDisabled = "new_user_signup_disabled", // account deleted after issue (e.g. 06)
}
```

`src/lib/helpers/auth/resolve-auth-callback-error.ts` exports `resolveAuthCallbackError({ rawErrorCode, routeMode }): AuthCallbackError | null`. It is pure and tested.

- A magic-link code returns `{ message, resumeMode: AuthTerminalMode.SignInLink }`. The message comes from `MAGIC_LINK_CALLBACK_ERROR_MESSAGES`: expired → "That sign-in link has expired." Invalid or signup-disabled → "That link has expired or was already used." Both continue "Enter your email and we'll send a new one."
- Anything else returns `{ message: resolveOAuthErrorMessage(rawErrorCode), resumeMode: routeMode }`. `resolveOAuthErrorMessage` itself is unchanged; `github-panel.tsx` still uses it.

`AuthTerminal`'s `toInitialState` uses `callbackError.resumeMode` in place of `routeMode`. A dead link therefore opens directly on the sign-in-link form, with the message above it and no typewriter. **Seams for `04`.** Invitation links use `errorCallbackURL = /login?callbackURL=<assessment page>&assessment=<id>` (README, Recovery), built with `buildAuthRouteHref`. `04` adds the **Send a new link** branch to the login page for the `assessment` parameter; `redirectSignedInUser` needs no change because `callbackURL` already names the assessment. Better Auth appends `error` itself, so no caller puts `error=` in an `errorCallbackURL`.

---

## State handling

This PR adds no domain tables and no transactions. Its writes are Better Auth's `verification` and `session` rows, a Redis counter, and one email.

| Write | Guard | Transaction | After | Idempotency / retry | Tests |
|---|---|---|---|---|---|
| Limiter consume (`sign-in-link:<normalised email>`, in `requestSignInLink`) | Caller's input (Zod in the `/login` action). Runs before the account lookup, for every caller. | Redis `RateLimiterRedis` atomic increment. On Redis failure, the per-instance `RateLimiterMemory` insurance limiter counts instead. | Over the limit → `SignInLinkRateLimitError`; nothing else runs. | Every attempt counts, including resubmits and `04`/`06` prompts; one budget per email. The window resets after 900 s. | `normalize-email-address` (key stability: case, whitespace); `request-sign-in-link` (consumed before the lookup; a spent budget issues nothing) |
| `verification` insert (Better Auth, inside `auth.api.signInMagicLink`) | Limiter passed. A `user` exists for the normalised email. `callbackPath` already safe. Endpoint body schema (`z.email()`). | Single insert by the adapter. `identifier = hashMagicLinkToken(token)`, `expiresAt = now + 900 s`. | `sendMagicLink` runs. | Each request makes an independent link; earlier ones stay valid until used or expired (`index.mjs:53-78`). The limiter caps live links at 3 per email per window. A retry after a failed send issues a fresh link. | `hash-magic-link-token` (known vector; equals SHA-256 base64url, no padding) |
| Sign-in-link email | Reached only through `requestSignInLink`, so the account exists. | None. The send happens after Better Auth's insert has committed. | Failure propagates: `signInMagicLink` rejects, `requestSignInLink` rethrows, and the `/login` action answers `SIGN_IN_LINK_UNAVAILABLE`. The unsent `verification` row expires unused. | At least once per request. Duplicate deliveries carry distinct links, each single-use. | `send-magic-link` (recipient, template, failure propagates) |
| `verification` delete, `user.emailVerified` update, `session` insert (Better Auth verify GET) | Stored hash found; `expiresAt ≥ now`; user exists (`disableSignUp`); `callbackURL`/`errorCallbackURL` pass Better Auth's origin check. | Adapter calls in order: delete row (expired or not), update `emailVerified` if false, create session, set cookie (`index.mjs:118-145`). | Redirect to `callbackURL`, or to `errorCallbackURL?error=<code>`. | Single use: a second GET finds no row → `INVALID_TOKEN` → recovery. A mail scanner's GET consumes the token the same way (README, Mail scanners). | `resolve-auth-callback-error` (each code → message + resume mode; unknown → OAuth fallback) |
| `x-request-pathname` request header | Protected prefix and cookie present. The value is always overwritten. | — | Read by `requireUser()`, then passed through `resolveSafeCallbackPath`. | Pure function of the request. | `middleware` (header set; callbackURL appended; `/dashboard` stays bare) |

Open-redirect protection has exactly one gate, `resolveSafeCallbackPath`, applied wherever a `callbackURL` or the pathname header is read. Tests cover `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:…`, `/%2F%2Fevil.com`, `/path?x=1`, `/path#x`, `/login`, `/signup`, `undefined`, empty string, and a valid `/dashboard/assessments/<uuid>` and `/org/<slug>/briefs`. `build-auth-route-href` tests cover the Dashboard omission and single encoding.

README numbered invariants: none are established here. The per-email rate-limit rule and "Better Auth's limiter is not relied on" are enforced by `disabledPaths`, which leaves `requestSignInLink` as the only way to issue a sign-in link that gets sent.

---

## Schema changes

None. The `verification` table already exists (Better Auth model registry in `auth-config.ts`). **No migration for this PR.**

---

## UI

All inside the existing auth terminal. Phosphor icons, semantic tokens and `cursor-pointer` throughout.

- **A third flow**: `AuthTerminalMode.SignInLink = "sign_in_link"` (TS-only). Step order `[Email]`, command `login --link`, choice label "Email me a sign-in link", submit "Email me a link", pending "Sending…", email autocomplete `email`. It gets its own entry in every `Record<AuthTerminalMode, …>` in `src/lib/constants/auth-terminal.ts`, and `AUTH_ROUTE_SELF_HREF[SignInLink] = AppRoute.Login`. `AuthModeChoice` already maps `Object.values(AuthTerminalMode)`, so `/login` shows three buttons. The row becomes `flex-wrap`, so the third button falls to its own line on narrow screens.
- **From the password flow**: `AuthTerminalFlow` renders a dotted-underline text button, "email me a sign-in link instead", under the form in `SignIn` mode. It dispatches `ChooseMode(SignInLink)`.
- **Security note per mode**: `AUTH_TERMINAL_SECURITY_NOTE` becomes a `Record<AuthTerminalMode, string>`. SignInLink reads "The link signs you in once and expires in 15 minutes."
- **Submit**: `requestSession` gains a `SignInLink` branch that calls the `requestLoginSignInLink({ email, callbackPath })` action. `AuthFormState` becomes `{ errorMessage, noticeMessage }`. `Sent` sets `noticeMessage` to `SIGN_IN_LINK_SENT_MESSAGE` ("A sign-in link is on its way.") in a `role="status"` row styled like the `error` row, labelled `sent`. `AccountNotFound` shows `SIGN_IN_LINK_ACCOUNT_NOT_FOUND_MESSAGE` beside a **Create an account** offer that carries the email into sign-up. Neither redirects.
- **Recovery**: arrival with a magic-link error opens the SignInLink flow already prompting, with the `error` row above it. A GitHub button is present, as in every flow.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/auth-config.ts` | `magicLink({ … })` plugin; `disabledPaths: [MAGIC_LINK_SIGN_IN_PATH]` |
| `src/server/services/auth/send-magic-link.ts` | **new**: send via `01`, send failure propagates (`04` prepends capture) |
| `src/server/services/auth/request-sign-in-link.ts` | **new**: normalise, per-email limiter, unknown email throws, `auth.api.signInMagicLink` |
| `src/server/redis.ts` | Remove `import "server-only"` (no Next API; lets services import it) |
| `src/server/auth.ts` | `requireUser()` redirects with `callbackURL` from the header; `redirectSignedInUser({ callbackURL })` (the signed-in destination resolver) |
| `src/middleware.ts` | `callbackURL` on redirect; pathname request header; comment about the `(auth)` bounce moves to the pages |
| `src/app/(auth)/actions.ts` | **new**: `requestLoginSignInLink` (Zod, service call, `ActionResult<SignInLinkRequestOutcome>`) |
| `src/app/(auth)/layout.tsx` | Remove the signed-in bounce |
| `src/app/(auth)/login/page.tsx`, `signup/page.tsx` | Read `callbackURL`; bounce; `resolveAuthCallbackError` |
| `src/app/(auth)/components/auth-terminal.tsx` | `callbackError` (replaces `callbackErrorMessage`), `callbackPath`; initial mode from `resumeMode` |
| `src/app/(auth)/components/auth-terminal-flow.tsx` | GitHub URLs from `callbackPath`; "email me a sign-in link instead" |
| `src/app/(auth)/components/auth-terminal-form.tsx` | SignInLink branch; notice row; redirect to `callbackPath`; per-mode note |
| `src/app/(auth)/components/auth-mode-choice.tsx` | `flex-wrap`; variant for the third mode |
| `src/shared-components/github-auth-button.tsx` | SignIn variant URL props `string` |
| `src/lib/enums/auth.ts` | `AuthTerminalMode.SignInLink`, `MagicLinkCallbackError`, `SignInLinkRequestOutcome` |
| `src/lib/constants/auth.ts` | `MAGIC_LINK_EXPIRES_IN_SECONDS`, `SIGN_IN_LINK_RATE_LIMIT`, `SIGN_IN_LINK_RATE_LIMIT_WINDOW_SECONDS`, `CALLBACK_URL_SEARCH_PARAM`, `REQUEST_PATHNAME_HEADER`, `MAGIC_LINK_CALLBACK_ERROR_MESSAGES`, `SIGN_IN_LINK_SENT_MESSAGE`, `AUTH_ROUTE_SELF_HREF[SignInLink]` (stays import-free beyond the two import-free enum files, for the Edge middleware) |
| `src/lib/constants/auth-terminal.ts` | SignInLink entries; `AUTH_TERMINAL_SECURITY_NOTE` per mode |
| `src/lib/errors/auth.ts` | **new**: `SignInLinkRateLimitError`, `SignInLinkAccountNotFoundError`, `SignInLinkUnavailableError` |
| `src/lib/schemas.ts` | `signInLinkRequestSchema` (`email`, `callbackPath`) + `SignInLinkRequestInput` |
| `src/lib/types/auth.ts` | `AuthFormState.noticeMessage`, `AuthCallbackError`, `ResolveAuthCallbackErrorInput`, `BuildAuthRouteHrefInput` |
| `src/lib/helpers/auth/hash-magic-link-token.ts`, `normalize-email-address.ts`, `resolve-safe-callback-path.ts`, `build-auth-route-href.ts`, `resolve-auth-callback-error.ts` | **new**: pure, tested |
| `tests/unit/auth/` | **new**: the five helper tests; `request-sign-in-link`, `request-login-sign-in-link`, `send-magic-link` and `auth-config` (issuing route 404s, verify stays open, nested `errorCallbackURL` passes Better Auth's check); `middleware.test.ts` nested-route expectations gain `?callbackURL=…` and a header case; `resolve-auth-terminal-step.test.ts` SignInLink case |

---

## Key decisions

**One framework-agnostic service owns sending a sign-in link.** `requestSignInLink` holds normalisation, the per-email limit, the unknown-email check and the `auth.api` call. The `/login` action, `04`'s "verify your email" prompt and `06`'s "verify your account email" step therefore share one budget and one rule. `disabledPaths` closes the HTTP route so nothing gets around it; `04`'s capture is the only other caller of `auth.api.signInMagicLink`.

**An unknown email is offered sign-up, not hidden.** Password sign-up already answers "User already exists", so masking the answer on this form alone would not close enumeration. Telling the reader no account uses the email and offering sign-up in place is the better path for a real person who mistyped or never signed up, and it lets failures read as failures instead of masquerading as success. The account is still checked before issuing, because Better Auth calls the sender even with `disableSignUp` and an unknown email would otherwise leave an orphan `verification` row. The limit stays per email only.

**A hasher we own.** `04` must compute the identifier of a link it just captured. Owning SHA-256/base64url in `src/lib/helpers/` keeps that identifier stable even if Better Auth changes its internal `"hashed"` scheme.

**Callback paths are path-only.** Better Auth decodes `errorCallbackURL` once before its origin check. A callback that carries its own query breaks the nesting. Dropping the query keeps one rule true at every hop.

**The pathname reaches `requireUser()` through a middleware request header.** Layouts and server components can't see the URL, and the (shell) layout's `requireUser()` runs beside the page's. A parameter would have to be threaded through every caller and would still miss the layout.

**The signed-in bounce moves from the `(auth)` layout to the pages.** Only pages receive `searchParams`, and the bounce must go to the destination.

**Capture ships with its first caller (`04`).** No-dead-code, and `03` keeps `sendMagicLink` shaped for the prepend.

---

## Rejected alternatives

- **`authClient.signIn.magicLink` + `magicLinkClient()`.** It calls the public endpoint, where the only limiter is Better Auth's per-IP, production-only, in-memory one.
- **Limit and account check inside the `/login` action.** `04` and `06` would each have to copy them, and the budgets would drift.
- **Limiting inside `sendMagicLink`.** It would count `04`'s captured invitation links against the candidate's sign-in budget.
- **Keeping `server-only` on `src/server/redis.ts`.** It makes every service that rate-limits Next-only, and the file uses no Next API.
- **`storeToken: "hashed"` and importing `defaultKeyHasher` from `better-auth/plugins`.** It ties `currentLinkIdentifier` to a Better Auth internal (Key decisions).
- **Carrying `pathname + search` as `callbackURL`.** Nested inside `errorCallbackURL`, the inner `?` fails Better Auth's relative-path regex after its decode, and verify would answer 403 instead of recovering.
- **A `requireUser({ callbackPath })` parameter.** It misses layouts and adds a parameter to every caller.

---

## Verification

1. `bun run check` passes. `db:generate` emits nothing.
2. Render the sign-in-link email through the Next server-action path in dev: with `RESEND_API_KEY` unset, request a sign-in link from `/login` (step 5 below) and confirm the console transport prints it, proving `@react-email/components`' `render` (which loads `react-dom/server`) works from Better Auth's Next route handler (`/api/auth/[...all]`), the first Next-side import of it. Then confirm `bun run build` succeeds with no bundling errors. If Turbopack rejects the import in the server layer, add `serverExternalPackages: ["@react-email/components", "@react-email/render"]` to `next.config.ts` (`01`, Rejected alternatives) and rerun the build.
3. Unit tests: `hash-magic-link-token`, `normalize-email-address`, `resolve-safe-callback-path` (every hostile case listed in State handling), `build-auth-route-href`, `resolve-auth-callback-error`, the updated `middleware` test, the SignInLink step case.
4. Ask the user to start the stack with `RESEND_API_KEY` unset (console transport). Signed out, open `/dashboard/assessments`. Confirm the redirect to `/login?callbackURL=%2Fdashboard%2Fassessments`. Sign in with a password; confirm you land on `/dashboard/assessments`.
5. Repeat with **Continue with GitHub** from that URL and confirm the same landing. Force a GitHub failure (cancel on GitHub) and confirm `/login?callbackURL=…&error=access_denied` shows the message.
6. On `/login`, choose **Email me a sign-in link** with an existing account's email in mixed case with spaces. Confirm the notice, one console email to the lowercase address, and a `verification` row whose identifier is the SHA-256 base64url of the token. Open the link: you are signed in on the destination and the row is gone.
7. Request a link for an email with no account. The form shows the sign-up offer with the email carried into it (not into the URL), no email is logged, and no `verification` row is written.
8. Request a fourth link for one email within 15 minutes and confirm the rate-limit message. Stop Redis and confirm the insurance limiter still limits.
9. Open the link from step 6 again. `/login?callbackURL=…&error=INVALID_TOKEN` opens the sign-in-link form with "That link has expired or was already used." Ask the user to set a fresh row's `expiresAt` into the past in the Supabase dashboard, then confirm `EXPIRED_TOKEN` shows the expired copy.
10. While signed in, open a dead link. Confirm you are redirected to the `callbackURL` destination, not `/dashboard`.
11. Visit `/login?callbackURL=//evil.com`, `…=https%3A%2F%2Fevil.com` and `…=%2F%5Cevil.com`, then sign in. Each lands on `/dashboard`.
12. `curl -X POST <app>/api/auth/sign-in/magic-link` returns 404.
13. Password sign-up, password sign-in and GitHub sign-in with no `callbackURL` still land on `/dashboard`. **Connect GitHub** on `/dashboard/github` still returns there.
14. With a stale (present but invalid) session cookie, open `/org/<slug>/briefs`. `requireUser()` redirects to `/login?callbackURL=%2Forg%2F<slug>%2Fbriefs`.

---

## Open questions

- **Query strings in `callbackURL`.** A deep link's query (`?tab=…`) is dropped on sign-in. Default: accept. Revisit only if a protected page depends on its query for identity rather than view state.
- **Per-email lockout.** Anyone can exhaust a victim's 3 links per 15 minutes. Default: accept. The window is short, and GitHub, password and `04`'s per-assessment **Send a new link** use separate budgets.
- **Account existence is revealed on `/login`.** An unknown email is told so and offered sign-up, the same fact password sign-up already gives away. Default: accept.
- **No per-IP limit on the action.** Spraying many addresses costs Resend quota only for addresses with accounts, and each probe spends that address's own budget. Default: none, since the README decides per email only. Add a coarse per-IP `RateLimiterRedis` if Resend usage shows abuse.
- **Middleware to `proxy.ts`.** Next 16 renames middleware to proxy. Default: keep `src/middleware.ts`; a rename is its own PR.
