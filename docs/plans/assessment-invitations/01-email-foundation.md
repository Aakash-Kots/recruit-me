# 01 — Email Foundation

## Goal

Give the server one way to send a transactional email: a typed React template, rendered to HTML and plain text, delivered through Resend, or printed to the console when a local stack has no Resend key. Next.js server code, the Hono server and Inngest activities all call the same `sendEmail` service, which throws typed errors a worker can sort into retriable and non-retriable.

This PR sends no product email. It ships the shared layout and the generic sign-in-link template that `03-magic-link-sign-in.md` wires into Better Auth's `sendMagicLink`. `04-invite-by-email.md` and `07-reminders-and-closure-emails.md` add their templates on top. After this PR, adding an email means adding one template and one union member.

**Who calls `sendEmail`.** Sign-in links requested interactively are sent directly — the login page (`03`), the verify-email prompt (`04`) and the transfer's verify step (`06`), all through `03`'s `requestSignInLink`; every other product email (the README's emails 1–7) goes through Inngest, per the README decision log row "Email transport". `sendEmail` itself doesn't care where it runs; this split belongs to the callers.

## Depends on

Nothing in this series. Existing code it builds on: the typed env in `src/env.ts` (optional provider keys such as `INNGEST_EVENT_KEY`), the provider seam in `src/server/sandbox/sandbox-provider.ts` + `resolve-sandbox-provider.ts`, `AppError` in `src/lib/errors/common.ts`, the transient/permanent error split in `src/lib/errors/github.ts` (`GithubTransientError` / `GithubRestError`), the React-rendering service `src/server/services/resume-revision/render-resume-pdf.tsx` and its unit test, and `parseArgs` scripts in `scripts/dev/`. Packages `resend` and `@react-email/components` are approved (README, Packages and environment); `bun add` installs them when this PR is implemented.

---

## Shape

```text
caller: Inngest activity for every product email (04, 07)
        03's requestSignInLink (direct sends: login 03, verify-email prompt 04, transfer verify 06)
        scripts/dev/send-test-email.ts (this PR)
  │  sendEmail({ to, template: { kind, props } })
  ▼
src/server/services/email/send-email.ts
  1. renderEmail(template)             ─► { subject, html, text }        (render-email.tsx)
  2. resolveEmailTransport()           ─► memoized EmailTransport (one decision, in this file)
         key set                       ─► Resend
         no key, isLocalAppOrigin(url) ─► Console        (pure boolean helper, src/lib; never sees the key)
         no key, any other origin      ─► throw EmailNotConfiguredError
  3. transport.send({ from: env.EMAIL_FROM, to, subject, html, text })
  ▼
EmailDelivery { transportKind, providerMessageId }   (no body, no link: safe as step output)
```

| Module | Location | Why there |
|---|---|---|
| Transport seam `EmailTransport` | `src/server/email/email-transport.ts` | Mirrors `SandboxProvider`: the Resend SDK never reaches a service |
| Resend transport | `src/server/email/resend-email-transport.ts` | Holds the SDK client and a secret key, so not `src/lib/` (bundled to the client and to the sandbox daemon) |
| Console transport | `src/server/email/console-email-transport.ts` | Development only; prints the message |
| Templates | `src/server/email/templates/*.tsx` | README location; server-only because they render links |
| Render + send | `src/server/services/email/` | Business entry point per `api-conventions.md`; framework-agnostic |

**No `import "server-only"` anywhere in this PR.** That package throws outside Next's `react-server` condition (see the comment in `src/server/storage.ts`), and the Hono server and Inngest workers must import `sendEmail`. Nothing here uses `next/headers` or `next/cache`. A client import still fails: `env.RESEND_API_KEY` is a server variable, and `@t3-oss/env-nextjs` throws when one is read in the browser.

---

## Environment

```ts
// src/env.ts, server section
/** Resend API key; unset on a local stack, where emails print to the console. */
RESEND_API_KEY: z.string().min(1).optional(),
/** Sender for every email, on a domain verified in Resend. */
EMAIL_FROM: z.string().min(1).default("recruit-me <onboarding@resend.dev>"),
```

`RESEND_API_KEY` is optional in the schema, like `INNGEST_EVENT_KEY` / `INNGEST_SIGNING_KEY`, so `bun dev` boots without it. Being optional in the schema does not make it optional in production. The transport resolver enforces that:

| `RESEND_API_KEY` | `BETTER_AUTH_URL` host | Transport |
|---|---|---|
| set | any | Resend |
| unset | `localhost`, `127.0.0.1`, `[::1]`, `*.localhost` | Console |
| unset | anything else | `EmailNotConfiguredError` on the first send |

**Why the origin and not `NODE_ENV`.** Most emails in this series send from Inngest activities in the Hono container. The `Dockerfile` (`oven/bun:1`, `CMD ["bun", "scripts/dev/run-server.ts"]`) does not set `NODE_ENV`, so a `NODE_ENV === "production"` check would pick the console transport in production. The console transport would then write live sign-in links into production logs. `BETTER_AUTH_URL` is required in every process. It is the origin the links themselves point at, and a link to `localhost` is useless to anyone except the developer reading the console. The resolver checks the hostname with a fixed list (`EMAIL_LOCAL_HOSTNAMES`) plus the `.localhost` suffix.

**Why at first send, not in `createEnv`.** `scripts/check.sh` exports `SKIP_ENV_VALIDATION=1`, so a cross-field refinement would never run in CI. A throw at module load would also break `next build`, which imports server modules with placeholder env. The error surfaces on the first email, which is the first place a missing key matters. It is non-retriable, so a misconfigured deploy fails a run straight away instead of burning retries. Failing at boot is listed under Open questions.

`EMAIL_FROM` has a default, like `REDIS_URL`. Resend's `onboarding@resend.dev` sender delivers only to the Resend account owner's address, so the default works for a developer testing with a real key and nothing else. Anywhere else, Resend rejects the send (`EmailSendRejectedError`, non-retriable). The value is passed through as is: Resend validates the `Name <address>` format, and a second validator here would drift from it.

`.env.example` gains an `# --- Email (Resend) ---` section after Inngest:

```bash
# --- Email (Resend) ---
# API key from resend.com > API Keys (sending access only). Leave unset on a local
# stack and emails print to the Hono / Next console instead. Required whenever
# BETTER_AUTH_URL is not a localhost origin; sending fails loudly without it.
RESEND_API_KEY="re_<api-key>"
# A sender on a domain verified in Resend. The default delivers only to the
# Resend account owner's own address.
EMAIL_FROM="recruit-me <onboarding@resend.dev>"
```

---

## Templates

### Typed props, one union

```ts
// src/lib/enums/email.ts
/** Which provider delivered an email. */
export enum EmailTransportKind {
  Resend = "resend",
  Console = "console",
}

/** Every email template the server can render. */
export enum EmailTemplateKind {
  SignInLink = "sign_in_link",
}
```

```ts
// src/lib/types/email.ts
/** Props for the generic sign-in-link email. */
export type SignInLinkEmailProps = {
  signInUrl: string;
  expiresInMinutes: number;
};

/** A template and its props; the kind selects the component and the subject. */
export type EmailTemplateInput = {
  kind: EmailTemplateKind.SignInLink;
  props: SignInLinkEmailProps;
};

/** What `sendEmail` needs from a caller. */
export type SendEmailInput = {
  to: string;
  template: EmailTemplateInput;
};

/** A template rendered into its three deliverable parts. */
export type RenderedEmail = {
  subject: string;
  html: string;
  text: string;
};

/** A rendered email addressed for a transport. */
export type OutboundEmail = RenderedEmail & {
  from: string;
  to: string;
};

// A Resend delivery always carries the id Resend assigned; a console delivery
// never does. A flat `providerMessageId: string | null` would let a Resend
// delivery report no id, which 08's webhook match can never happen to receive.
/** The JSON-safe result of a send; never carries the body or a link. */
export type EmailDelivery =
  | { transportKind: EmailTransportKind.Resend; providerMessageId: string }
  | { transportKind: EmailTransportKind.Console; providerMessageId: null };
```

`EmailTemplateInput` is a discriminated union with one member today. `04` adds `Invitation` and `InvitationResent`, `07` adds the reminder and closure kinds. Each new member makes `renderEmail`'s `switch` non-exhaustive until its case is written, so the compiler catches a template with no renderer. These types live in `src/lib/types/` because callers in `workers/` and `src/app/` build the input. They carry no infra.

### Layout and the sign-in-link template

`src/server/email/templates/email-layout.tsx`: `EmailLayout({ previewText, children })` renders `Html` → `Head` → `Preview` → `Body` → `Container`, with a wordmark header and a footer: "You received this because an account on recruit-me uses this address." Every template renders inside it.

`src/server/email/templates/sign-in-link-email.tsx`: `SignInLinkEmail({ signInUrl, expiresInMinutes })` renders a heading "Sign in to recruit-me", one `Button` to `signInUrl`, "This link works once and expires in N minutes", the raw URL as a fallback `Link`, and "If you didn't ask for this, ignore this email." It says nothing about assessments, because a sign-in link signs into an account (README, The invitation link). `03` passes its own lifetime constant as `expiresInMinutes`.

Both files use the component section order (Imports → Types → Constants → Sub-components → Component) and `@react-email/components` primitives (`Html`, `Head`, `Preview`, `Body`, `Container`, `Section`, `Heading`, `Text`, `Button`, `Link`, `Hr`). Styling is inline `style` objects. Colours come from `EMAIL_THEME` in `src/lib/constants/email.ts`, a hex palette following the `RESUME_DOCUMENT_COLORS` precedent. Pixel sizes stay inline per `code-style.md`.

### Exemption from the UI rules

`.claude/rules/components.md` is scoped to `src/**/*.tsx`, so it loads for these templates and would require semantic Tailwind tokens, shadcn primitives, Phosphor icons and `cursor-pointer`. None of those reach an email client: there are no CSS variables, no stylesheet and no React runtime. This PR adds under `## Tailwind`:

```md
- **Email templates are exempt** — `src/server/email/templates/**` renders for email clients, which
  support neither CSS variables nor Tailwind classes. Build from `@react-email/components`
  primitives with inline `style` objects and colours from `EMAIL_THEME`; no shadcn, Phosphor, or
  `cursor-pointer`. Section order, sub-components, and typed props still apply.
```

---

## Rendering and escaping

`src/server/services/email/render-email.tsx`: `renderEmail(template: EmailTemplateInput): Promise<RenderedEmail>`.

1. `switch (template.kind)` returns `{ subject, element }`. The subject is a fixed string per kind: "Your recruit-me sign-in link".
2. `html = await render(element)`, then `text = await render(element, { plainText: true })`. Both calls come from `@react-email/components`. Plain text includes link targets, so a text-only client still gets the URL.
3. A throw from `render` becomes `EmailRenderError`. Nothing is sent.

**Escaping.** React escapes every text child and attribute value during render. Company-authored text that `04` passes (brief title, workspace name, candidate name) is therefore inert as long as it is rendered as children. The template rules that keep that true:

- No `dangerouslySetInnerHTML` in any template.
- `href` values come only from server-built URLs: the Better Auth link, or `env` origins joined with `AppRoute` paths. They never come from company input. React escapes quotes in attributes but does not validate URL schemes.
- The subject is sent as a JSON field to Resend, never assembled into raw headers, so a newline in it cannot inject a header.

The unit test below proves attribute escaping on the sign-in template; `04` adds a text-escaping case when company text first appears.

---

## Send service and transports

`src/server/services/email/send-email.ts`: `sendEmail({ to, template }: SendEmailInput): Promise<EmailDelivery>`.

- Renders, resolves the transport, calls `transport.send({ from: env.EMAIL_FROM, to, ...rendered })`, and returns its `EmailDelivery`.
- `resolveEmailTransport()` is a non-exported helper in the same file and the only place the transport is chosen. It memoizes one transport per kind, like `resolveSandboxProvider`, so a worker process that sends many emails builds one Resend client. The API key goes from `env` straight to `createResendEmailTransport` inside `src/server/`; the `src/lib` helper `isLocalAppOrigin(appUrl)` answers only whether the origin is local.
- **One provider call, no internal retry, no queue.** An email goes out when `sendEmail` is called, never later. Retry policy belongs to the caller: Inngest for every product email, the person clicking again for `03`'s login-page link.
- **No `tags` parameter in this PR.** `08-assessment-progress.md` adds an optional `tags` field to `SendEmailInput`, passes it to `resend.emails.send`, and sets tags at the invitation-series call sites.

`createResendEmailTransport(apiKey)` constructs the `Resend` client inside the factory and calls `resend.emails.send({ from, to, subject, html, text })`. The SDK never throws for a send failure; it always returns `{ data, error }`:

| Outcome | Result |
|---|---|
| `data.id` | `{ transportKind: Resend, providerMessageId: data.id }` |
| `error.statusCode === null` (a fetch rejection — DNS, reset, timeout — the SDK turns into `application_error`) | `EmailSendTransientError` |
| `error.name === "rate_limit_exceeded"` (429, the per-second limit) | `EmailSendTransientError` |
| `error.statusCode >= 500` | `EmailSendTransientError` |
| `error.name` is `"daily_quota_exceeded"` or `"monthly_quota_exceeded"` (also 429) | `EmailQuotaExceededError`, non-retriable; first logs `console.error("[email] Resend quota exceeded", { name, message })` (D1, D4) |
| anything else (invalid key — live Resend returns `401 validation_error` — unverified sender, validation) | `EmailSendRejectedError` |

The SDK also prints its own `[Resend API Error]` line (status, name, message, path; no recipient or body) whenever `NODE_ENV !== "production"`, which includes the Hono image.

`createConsoleEmailTransport()` prints one `console.info` block (`[email] to=… from=… subject=…`, then the plain-text body, which includes the link) and returns `{ transportKind: Console, providerMessageId: null }`. The HTML is not printed. The text part is what a developer needs: the link.

---

## Errors

`src/lib/errors/email.ts`, all extending `AppError`:

| Class | Code | Thrown when | Worker policy (caller's `to-inngest-error.ts`) |
|---|---|---|---|
| `EmailNotConfiguredError` | `EMAIL_NOT_CONFIGURED` | No key on a non-local origin | `NonRetriableError` |
| `EmailRenderError` | `EMAIL_RENDER_FAILED` | A template threw during render | `NonRetriableError` |
| `EmailSendRejectedError` | `EMAIL_SEND_REJECTED` | Resend refused the request (any error other than the rows below) | `NonRetriableError` |
| `EmailSendTransientError` | `EMAIL_SEND_TRANSIENT` | Network failure (`statusCode: null`), `rate_limit_exceeded`, or `>= 500` | Passes through, so Inngest retries |
| `EmailQuotaExceededError` | `EMAIL_QUOTA_EXCEEDED` | `daily_quota_exceeded` or `monthly_quota_exceeded` (D1) | `NonRetriableError`; a tagged `console.error` log alerts (D4) |

This follows the `GithubTransientError` / `GithubRestError` split. The class is the retry signal, so no caller parses messages or status codes. No `to-inngest-error.ts` changes in this PR because no worker sends yet. `04` adds these classes to `workers/activities/assessments/to-inngest-error.ts` alongside its first send activity. `03`'s sign-in-link service, the one direct caller, catches all five and gives the same generic answer, since the login page must not reveal whether an account exists.

---

## State handling

This PR writes no database rows. Its only side effect is an outbound email.

| Write | Guard | Transaction / lock | After commit | Idempotency / retry |
|---|---|---|---|---|
| `sendEmail` → provider send | Transport resolution: a key, or a localhost origin, else `EmailNotConfiguredError` before any render output leaves the process | None; not a DB write | Returns `EmailDelivery` (kind + message id only) | **Not idempotent**: each call sends one email. No internal retry. A transient failure throws `EmailSendTransientError` and the caller decides whether to call again. The README's at-least-once delivery (decision log, "Email delivery") is a property of the callers: `04`'s prepare-and-send regenerates the link on each attempt, so a duplicate carries a dead link |

- **No secret crosses a step boundary.** The rendered HTML and text contain the sign-in token. `sendEmail` returns neither, so a caller inside `step.run` returns only `EmailDelivery`, which is JSON-safe (no `Date`) and holds no secret (`inngest.md`).
- **The console transport cannot run in production.** That is the resolver's third row; otherwise live links would land in logs.
- **No Resend idempotency key.** `04` sends a different link on every attempt, and Resend rejects a reused key whose payload differs. See Rejected alternatives.

**README invariants.** This PR establishes none of 1–15. It supplies the send primitive that invariant **7** ("an email is sent only if its eligibility holds when it is sent") depends on. Because `sendEmail` delivers on the call and never defers or retries internally, "when it is sent" means "when `sendEmail` is called", so `04` and `07` meet invariant 7 by running `resolveInvitationEmailEligibility` in the same step immediately before the call. `04` introduces the eligibility tests for emails 1–2; `07` extends them for 3–7. This PR's tests cover transport selection (the production guard) and rendering:

- `tests/unit/email/is-local-app-origin.test.ts`
- `tests/unit/email/send-email.test.ts` (env and the Resend SDK mocked)
- `tests/unit/email/resend-email-transport.test.ts` (every Resend error shape mocked)
- `tests/unit/email/email-delivery.test.ts` (type-level, enforced by `tsc`)
- `tests/unit/email/render-email.test.ts`

---

## Schema changes

None. No table, column, enum or index, so **there is no migration for this PR.**

No Zod schema either: nothing in this PR accepts untrusted input. `03` and `04` validate addresses in their action schemas in `src/lib/schemas.ts`.

---

## UI

None. The templates are server-rendered email bodies, not app UI.

---

## Files added / changed

| Path | Change |
|---|---|
| `package.json`, `bun.lock` | `resend`, `@react-email/components` (approved; installed with `bun add`) |
| `src/env.ts` | `RESEND_API_KEY` (optional), `EMAIL_FROM` (default) in `server` |
| `.env.example` | `# --- Email (Resend) ---` section |
| `src/lib/enums/email.ts` | **new**: `EmailTransportKind`, `EmailTemplateKind` |
| `src/lib/types/email.ts` | **new**: `SignInLinkEmailProps`, `EmailTemplateInput`, `SendEmailInput`, `RenderedEmail`, `OutboundEmail`, `EmailDelivery` |
| `src/lib/constants/email.ts` | **new**: `EMAIL_LOCAL_HOSTNAMES`, `EMAIL_LOCAL_HOSTNAME_SUFFIX`, `EMAIL_THEME` |
| `src/lib/errors/email.ts` | **new**: `EmailNotConfiguredError`, `EmailRenderError`, `EmailSendRejectedError`, `EmailSendTransientError`, `EmailQuotaExceededError` |
| `src/lib/helpers/email/is-local-app-origin.ts` | **new**: pure; `appUrl` → `boolean` |
| `src/server/email/email-transport.ts` | **new**: `EmailTransport` seam type |
| `src/server/email/resend-email-transport.ts` | **new**: `createResendEmailTransport` |
| `src/server/email/console-email-transport.ts` | **new**: `createConsoleEmailTransport` |
| `src/server/email/templates/email-layout.tsx` | **new**: `EmailLayout` |
| `src/server/email/templates/sign-in-link-email.tsx` | **new**: `SignInLinkEmail` |
| `src/server/services/email/render-email.tsx` | **new**: `renderEmail` |
| `src/server/services/email/send-email.ts` | **new**: `sendEmail`; memoized transport resolution |
| `scripts/dev/send-test-email.ts` | **new**: `--to=<address>`; sends the sign-in-link template (URL `${BETTER_AUTH_URL}/login`, `expiresInMinutes` from a file-local, unexported `SIGN_IN_LINK_EXPIRES_IN_MINUTES = 15`) and prints the `EmailDelivery` |
| `.claude/rules/components.md` | Email-template exemption line under `## Tailwind` |
| `tests/unit/email/is-local-app-origin.test.ts`, `send-email.test.ts`, `resend-email-transport.test.ts`, `email-delivery.test.ts` | **new** |
| `tests/unit/email/render-email.test.ts` | **new**: calls `renderEmail` with data, no JSX |

---

## Key decisions

**Resend behind a seam, with a console transport for local stacks.** Services see `EmailTransport`, never the SDK, following `SandboxProvider`. A local stack with no key still exercises the full render path and prints the link, so `03`'s sign-in flow works on a laptop without a Resend account.

**Production can't fall back to the console, decided by origin.** No key plus a non-localhost `BETTER_AUTH_URL` throws a non-retriable error on first send. `NODE_ENV` is unset in the Hono image, which is where most of this series' email goes out.

**One `sendEmail`, one template union.** A caller names a template kind and its props; the renderer picks the component and the subject. Adding an email is a compile-checked change in one place, and every email gets the layout, the text part and the error mapping for free.

**Typed error classes carry the retry decision.** Five classes, split by whether a later attempt can succeed, so `to-inngest-error.ts` maps by `instanceof` exactly as it does for GitHub.

**No-dead-code, decided: the sign-in template ships with a script as its first caller.** The layout alone has no caller, and `03` and `04` are the first product callers. This PR ships the generic sign-in-link template, the one `03` needs and the least product-specific, plus `scripts/dev/send-test-email.ts`, the first caller. The script is a real operational caller: it is how a developer or a new environment checks the key, the sender domain and rendering before any product flow depends on them, in the manner of the existing `scripts/dev/debug-workbench-*.ts`. `03` then wires `sendMagicLink` to `sendEmail` with no change to this PR's code.

**React Email inside Next's server bundle is verified in `03`.** `03`'s Verification step 2 renders the sign-in-link email through the Next server-action path in dev and confirms `bun run build` succeeds with no bundling errors; if it fails, that step applies the `serverExternalPackages` fallback below.

**Inngest for product email, direct sends for interactive sign-in links.** Every product email goes out from an Inngest activity in a later PR, so it gets retries and per-assessment ordering. Sign-in links requested interactively are sent directly — the login page (`03`), the verify-email prompt (`04`) and the transfer's verify step (`06`), all through `03`'s `requestSignInLink` (README decision log, "Email transport").

**Rendering lives in a service, templates in `src/server/email/`.** `render-resume-pdf.tsx` is the precedent for a React-rendering service with a unit test. Templates stay out of `src/server/services/` so the services folder holds operations, not markup.

---

## Rejected alternatives

- **The client in `src/lib/`.** It holds a secret and an SDK; `src/lib/` ships to the browser and is bundled into the sandbox daemon (`daemon:check` in `scripts/check.sh`).
- **`import "server-only"` on the email modules.** It would crash the Hono server and Inngest workers, which are the main senders.
- **`NODE_ENV` to choose the transport.** Unset in the Hono container, so production would silently log links.
- **Requiring `RESEND_API_KEY` in `createEnv`.** Every developer would need a Resend account to boot `bun dev`, and CI skips env validation anyway.
- **React Email's `<Tailwind>` wrapper.** It inlines utility classes at render time, but its Tailwind support lags the repo's v4, it slows every render, and it would invite the semantic tokens that email clients can't resolve. Inline styles with `EMAIL_THEME` are explicit.
- **Handwritten HTML strings.** Loses React's escaping, which is what makes company-authored text safe in `04`.
- **Passing a React element to `sendEmail` (Resend's `react:` field).** Callers could send anything with any subject, the plain-text part would be optional, and the Inngest path would carry JSX through workers. The typed union keeps rendering in one place.
- **A Resend idempotency key per send.** `04` issues a fresh link on each attempt, so a retried payload differs and Resend rejects a reused key. Deduplication by link supersession (README) already covers it.
- **Retrying inside `sendEmail`.** Nested under Inngest retries, attempts would multiply. The call would also stop being "sent when called", which `07`'s eligibility check relies on.
- **Shipping only the layout and send service with no template.** Nothing would call the layout or the render switch; dead code by the repo's rules.

---

## Verification

1. `bun run check` passes, including `daemon:check` (nothing added to `src/lib/` imports an SDK). `db:generate` emits nothing.
2. Transport selection and error classification:
   - `is-local-app-origin.test.ts`: `localhost`, `127.0.0.1`, `[::1]`, `app.localhost` are local; `recruit-me.example`, `localhost.example.com`, `mylocalhost` are not;
   - `send-email.test.ts` (mocked `@/env` and `resend`): key + localhost → Resend delivery, nothing printed; no key + localhost → console delivery with the link printed, SDK untouched; no key + public origin → `EmailNotConfiguredError`, nothing sent or printed;
   - `resend-email-transport.test.ts` (mocked `emails.send`): success → `{ Resend, providerMessageId }`; `statusCode: null`, `429 rate_limit_exceeded`, `500`, `502` → transient; `429 daily/monthly_quota_exceeded` → `EmailQuotaExceededError` and the only case that logs the alert tag; `401 validation_error`, `401 missing_api_key`, `403 invalid_api_key`, `403 invalid_from_address`, `422 validation_error` → rejected;
   - `email-delivery.test.ts`: a Resend delivery without an id and a console delivery with one fail to compile; checking `transportKind` narrows `providerMessageId`.
3. `tests/unit/email/render-email.test.ts`, rendering the `SignInLink` kind:
   - the subject is "Your recruit-me sign-in link";
   - the HTML contains the button `href` and the layout footer;
   - the text contains the URL and "expires in 15 minutes" and no `<` tags;
   - a `signInUrl` containing `&` and `"` appears in the HTML attribute as `&amp;` and `&quot;`.
4. With no `RESEND_API_KEY` and a localhost `BETTER_AUTH_URL`, run `bun scripts/dev/send-test-email.ts --to=you@example.com`. Confirm the console shows the `[email]` header, the subject and the plain-text body with the link, and the printed delivery is `transportKind: "console"`, `providerMessageId: null`. This is a one-shot script, not a dev server. It also proves Bun resolves the `.tsx` templates and `@react-email/components` the way the Hono server will.
5. Set `RESEND_API_KEY` with the default `EMAIL_FROM` and run the script to the Resend account owner's address. Confirm a Resend message id is printed, the email arrives with the button and the fallback link, and "show original" has both `text/html` and `text/plain` parts.
6. Same key, `--to` a different address: confirm `EmailSendRejectedError` (Resend refuses the unverified sender) and a non-zero exit.
7. Unset the key and set `BETTER_AUTH_URL` to a public origin: confirm `EmailNotConfiguredError` and that no link is printed.
8. Set an invalid key: confirm `EmailSendRejectedError`. Disconnect the network: confirm `EmailSendTransientError`.

---

## Open questions

- **Fail at boot instead of at first send?** A check in `scripts/dev/run-server.ts` (and Next's instrumentation) could refuse to start a non-local stack without `RESEND_API_KEY`. That is louder, but it couples boot to email and does not run under `SKIP_ENV_VALIDATION`. Proposed default: first-send throw only.
- **Resend SDK response shape.** This doc assumes `emails.send` returns `{ data, error }` with `error.statusCode` and `error.name`. Proposed default: confirm against the installed version when the user adds the package, and map by `name` if the version has no `statusCode`.
- **`EMAIL_FROM` default versus required.** A default keeps `bun dev` booting; a missing value in production is caught by Resend's rejection, not by env validation. Proposed default: keep the default and require a verified domain per deployment in `.env.example` guidance.
