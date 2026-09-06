# 10 — Cal.com scheduling — Execution Plan

Companion to [`10-cal-com-scheduling.md`](./10-cal-com-scheduling.md). That doc is the design (the *why* and the intended shape); this doc is the grounded, code-referenced build checklist an implementing agent follows. Where they differ, the verified detail here wins — it was checked against the merged `03` (`cc38e2b`) and `04` (`158f0f8`).

## Context

`03` shipped the call record and `04` shipped the signed webhook ingress. Both are merged, so `10` is buildable. It is the only PR in the series that joins the CRM and assessment tracks, and **nothing depends on it** — a deployment that never connects Cal.com behaves exactly as `03` shipped it.

It is also the one PR that can run in parallel with `05`, because `05` touches no Inngest function, no Hono route, and no environment variable. See *Running this in parallel with `05`* at the bottom.

## Scope

Split into two PRs. **10a** is a complete, shippable feature: connect a workspace, send a verified booking link, and bookings become `call` rows. **10b** makes it trustworthy: secret rotation and the reconcile cron.

---

## What `04` already shipped, verified in code

The design doc predicted the reuse contract and `04` delivered it exactly. Nothing here needs building:

- `server/lib/helpers/webhooks/log-delivery.ts` takes `{ headers, rawBody, config }` — not a Hono `Context` — verifies, parses, extracts facts, records the row, and **does not** send the Inngest event. The route sends, because the event name is per-provider and typed against `InngestEvents`.
- `server/lib/types/webhooks.ts` → `WebhookIngressConfig = { provider, signatureHeader, signaturePrefix, secret, extractDeliveryFacts }`. Its own comment names Cal.com as the reason it is parameterized on a prefix *string* rather than a signature builder.
- `server/lib/helpers/webhooks/verify-signature.ts` — `createHmac` + `timingSafeEqual` behind a length pre-check, returning a boolean rather than throwing. Cal.com passes `prefix: ""`.
- `webhookProviderEnum` in `schema.ts` **already contains `cal_com`**. No enum edit needed.
- `webhook_delivery` is provider-discriminated with `uniqueIndex(provider, deliveryId)` and a `jsonb` payload.
- `WebhookIngressOutcome` = `Accepted | InvalidSignature | Malformed | Duplicate | DuplicatePending`. `DuplicatePending` deliberately falls through to a re-send, which is how a row stranded at `pending` recovers.

Other facts that shape the build:

- `CallLinkKind.CalCom` exists but is **cosmetic**. `03` is explicit: `10` keys off `organization_integration.status` and never off this enum.
- `assertOrganizationRole({ organizationId, userId, allowedRoles, database })` + `ORGANIZATION_MANAGER_ROLES` are the owner/admin gate; `requireWorkspaceRole` is the render-layer one.
- `organizationJoinLink` is the token precedent: `token` `text().notNull().unique().$defaultFn(crypto.randomUUID)` plus `expiresAt` / `revokedAt` / `useCount`.
- **There are no cron triggers anywhere in the repo yet.** 10b's reconcile is the first.
- **There is no encryption-at-rest helper anywhere.** `src/server/github/install-state.ts` is the closest pattern and is what the new sealer should read like.
- `tests/setup.ts` is a placeholder registering no mocks, and no `_mock-*.ts` files exist. Every unit test in the repo is a pure-helper test — plan tests accordingly.

---

## Decisions settled here

Each either resolves an open question in the design doc or corrects it against the code. Each is one line to reverse.

### D1. The Cal.com REST client lives in `src/server/cal/`, not `server/lib/helpers/cal/`

The design doc puts the REST wrapper under `server/lib/`. That is wrong for this codebase: `server/lib/` is Hono-only by rule, and the client's two callers are a **Next.js server action** (validate the key and list event types at connect time) and an **Inngest activity** (reconcile). Neither is Hono. It mirrors `src/server/github/` instead:

```text
src/server/cal/cal-client.ts         validateApiKey, listEventTypes, listBookings
src/server/cal/to-cal-rest-error.ts  status → typed error, duck-typed like to-github-rest-error.ts
```

Only the webhook-facing halves stay under `server/lib/`: `server/lib/helpers/cal-webhooks/extract-delivery-facts.ts` and `server/lib/constants/cal-webhooks.ts`.

### D2. The delivery id hashes the endpoint token together with the body

`04` specified `sha256(rawBody)` for Cal.com. That collapses a case the design doc itself raises: one Cal.com account serving two workspaces sends the **same bytes** to both endpoints, so the second lands as a `Duplicate` on `(cal_com, hash)` and is never processed for the second workspace.

```ts
deliveryId = sha256(`${endpointToken}\n${rawBody}`) // hex
```

Per-workspace by construction. Byte-identical retries to the *same* endpoint still dedupe exactly as before, and `04`'s recorded limitation — two genuinely distinct events with identical bodies collapsing into one — is unchanged.

### D3. `WebhookIngressConfig.secret` widens to `secrets: readonly string[]`, in 10a

Rotation must verify against the current secret *or* the previous one for 24 hours. Cal.com never redelivers, so a signature failure during rotation is a permanently lost booking rather than a delayed one. Widening the shared config once in 10a — GitHub passes `[env.GITHUB_APP_WEBHOOK_SECRET]` — makes 10b purely additive instead of re-editing shipped ingress code. `logWebhookDelivery` tries each secret and short-circuits on the first match; `verifyWebhookSignature` itself is untouched.

This is the only edit either PR makes to `04`'s ingress.

### D4. The Cal.com envelope is a discriminated union, because `MEETING_ENDED` is flat

The standard envelope is `{ triggerEvent, createdAt, payload: {...} }`, but **`MEETING_STARTED` and `MEETING_ENDED` put the booking fields at the top level with no nested `payload`**. A schema assuming `payload` always exists drops exactly the event that sets `meetingEndedAt`. `calWebhookEnvelopeSchema` is therefore a union on `triggerEvent`, and the facts extractor normalizes both shapes to one internal form.

Header is `x-cal-signature-256`, a bare hex digest with no prefix. An `x-cal-webhook-version` header also arrives (e.g. `2021-10-20`); it is worth having on the row but nothing branches on it.

Subscribed: `BOOKING_CREATED`, `BOOKING_RESCHEDULED`, `BOOKING_CANCELLED`, `BOOKING_REJECTED`, `MEETING_ENDED`. Everything else is logged and marked `ignored` — including `BOOKING_REQUESTED`, which a confirmation-required event type emits. Ignoring it is correct: a requested booking is not yet a call.

### D5. `call.meetingUrl` is `notNull`, so resolution is a chain rather than a lookup

Ordered, first non-empty wins: `videoCallData.url` → a `location` that parses as an `https` URL → the invite's copied `bookingUrl`. A phone or in-person booking carries no URL at all and must still produce a row, so the invite's booking URL is the floor. This preserves `03`'s invariant: the row holds a URL that was real at creation and is never rewritten.

### D6. The token takes the `rm_` prefix

`rm_` + `randomBytes(16).toString("base64url")`, via `$defaultFn` like `organizationJoinLink.token`. The prefix earns its place here in a way it did not for join links: the extractor rejects a non-token without a database read, and an operator looking at a booking in Cal.com's own UI can tell what the field is.

### D7. The unverified-link gate ships in 10a

The design doc calls this "the risk the PR must not ship without mitigating". Under the pessimistic carrier the token only arrives if the workspace actually added the hidden booking question **to that specific event type**, and if they did not, every booking arrives unattributable and *nothing errors*. `organization_call_link.bookingFieldVerifiedAt` null ⇒ the send button is disabled ⇒ the only way to enable it is a verification booking that round-trips a real token. 10b gets the polish, not the mechanism.

### D8. `INTEGRATION_ENCRYPTION_KEY`, decoded lazily

32 random bytes, base64, one new server var. AES-256-GCM in `src/server/crypto/seal-secret.ts`, storing iv, ciphertext and auth tag as one base64 string. Decode the key **lazily rather than at module scope** — `next build` collects page data with `SKIP_ENV_VALIDATION` set, which is the exact trap `src/server/github/app-auth.ts` documents for `GITHUB_APP_PRIVATE_KEY`.

### D9. A reschedule creates a new row, and four existing call sites must learn `CallStatus.Rescheduled`

`03`'s invariant is that no row's `meetingUrl` is ever rewritten, so the old row moves to `Rescheduled` and a new row is created pointing back via `rescheduledFromCallId`. **Checked against the code after the fact, and the audit came back clean.** Every existing call site branches on `=== CallStatus.Scheduled` or `!== CallStatus.Scheduled` rather than enumerating the closed statuses, so `Rescheduled` lands on the correct side of all of them for free:

- `to-call-status.ts` parses `Object.values(CallStatus)`, so it picks the new value up with no edit.
- `list-candidate-calls.ts` filters on `CANDIDATE_VISIBLE_CALL_STATUSES`, which is an allowlist of `Scheduled` and `Completed` — a rescheduled shell is already invisible to the candidate.
- `calls-panel.tsx` splits Open (`=== Scheduled`) from Closed (`!== Scheduled`).
- `call-card.tsx` offers Reschedule and Complete only when `=== Scheduled`.
- `build-lead-timeline.ts` counts only `Scheduled` as upcoming.
- `complete-call.ts`, `update-call.ts` and `cancel-call.ts` all throw `CallNotScheduledError` unless the row is `Scheduled`, which makes a rescheduled row immutable without a line of new code.

The only edit the new enum value actually required was a key in `CALL_STATUS_LABELS`, which is a `Record<CallStatus, string>` and therefore failed the typecheck until it was added. `CALL_OUTCOME_STATUSES`, which `completeCall` validates against, is unaffected.

The lesson is worth keeping: the allowlist idiom this codebase already used is what made adding a status a one-line change.

### D10. A webhook may never move a stage or complete a call

Both are human acts in `03`. `MEETING_ENDED` sets `meetingEndedAt` and nothing else. This is also what bounds the blast radius of a compromised per-workspace signing secret to "a junk row in a timeline".

---

## The attribution spike

The whole attribution design rests on one unverified assumption about a third party, with two possible carriers for the token:

| Carrier | URL | Read back at | Workspace setup? |
|---|---|---|---|
| **A. Booking-question response** | `…/intro-30?recruitMeRef=rm_…` | `payload.responses.recruitMeRef` | **Yes** — a hidden Short Text question, on *every* event type they use |
| **B. Booking metadata** | `…/intro-30?metadata[recruitMeRef]=rm_…` | `payload.metadata.recruitMeRef` | **No** |

Cal.com's docs confirm B round-trips for **embeds**; they do not confirm it for a plain public booking page. The build therefore assumes the pessimistic case: **the URL builder emits both carriers always** — an unrecognised query param on a booking page is ignored, so there is no cost — and the extractor reads metadata first, then responses. Designing for B and discovering A is a rewrite; designing for A and discovering B is a deletion.

If B round-trips on a plain booking page, the setup checklist drops from three steps to two and the gate in D7 becomes belt-and-braces rather than load-bearing.

**Spike result, run 2026-09-06 against a free account on `cal.com/<user>/30min`: both carriers round-trip.** A single `BOOKING_CREATED` came back with the token under *both*:

```
payload.metadata.recruitMeRef  = "rm_7a57b0d4…"
payload.responses.recruitMeRef = { label: "Recruit Me", value: "rm_7a57b0d4…", isHidden: true }
```

So B works on a plain public booking page, not only in an embed — the optimistic case. Emitting both carriers stays right regardless: it costs an ignored query parameter, and the 2024 report of metadata being dropped on the routing-form path is unverified either way. What it changes is the *setup burden* — a workspace that never adds the hidden question is still attributed, so the question is a recommendation rather than a prerequisite, and the D7 gate now proves a link round-trips *something* rather than proving the question exists.

Two details from the same delivery, both confirming design assumptions: `videoCallData.url` was populated (rung 1 of D5's fallback chain, with `location` holding the unusable `"integrations:daily"`), and a saved link carrying its own query string (`?overlayCalendar=true`) survived the builder intact.

**Spike steps** (30 minutes, on a free Cal.com account):

1. Settings → Developer → Webhooks → new webhook at a smee.io channel, subscribed to `BOOKING_CREATED`, with a secret.
2. Book `https://cal.com/<user>/<event>?metadata[recruitMeRef]=rm_spike1&recruitMeRef=rm_spike1`.
3. Record whether `payload.metadata.recruitMeRef` exists, and whether `payload.responses.recruitMeRef` exists *without* a booking question configured.
4. Add a hidden Short Text booking question with identifier `recruitMeRef` under the event type's Advanced tab; book again; re-read.
5. Confirm `MEETING_ENDED` really is flat (D4).

The spike should also settle that hidden booking questions are available on the free individual plan. Webhooks with a per-webhook signing secret and personal API keys are both free-tier features; what is paid is the Platform API for managed provisioning, which this PR explicitly does not do.

**Settled during the build: the webhook is provisioned, not pasted.** Setting 10a up on a real account broke, and the failure mode was inherent to the design rather than incidental. The panel mints a fresh secret and endpoint token on every connect, so a reconnect silently invalidated the secret already pasted into Cal.com and every delivery came back `401` — with nothing in the product able to say why, because the app was right, Cal.com was right, and the two disagreed. Asking a human to keep two systems' secrets in sync is what produced that.

Cal.com's v2 API exposes full webhook CRUD to a plain personal key on the free tier. This was probed live rather than read off the docs, and the docs are wrong in one place that matters:

| Fact | Evidence |
|---|---|
| v1 is gone | `GET /v1/me` → `410`, with or without a key |
| A free personal key authenticates against v2 | `GET /v2/me` → `200` with `Authorization: Bearer cal_…` |
| Full webhook CRUD works on the free tier | `POST` → `201`, `GET /{id}` → `200`, `DELETE` → `200` |
| **The webhook `id` is a UUID string** | `"c7bccc53-93b8-45a8-b441-922efb4a2ec4"` — **the docs say `number`**, so `provider_webhook_id` is `text` |
| `userId` on the same object *is* a number | `3202915` — the two are not the same shape, and the schema encodes both |
| `secret` is returned on read | which is a fact about Cal.com's API that is deliberately not a fact about ours |
| Default `version` is `2021-10-20` | pinned explicitly, since `2026-07-27` exists and a moving default would reshape the payload under D4's parser |
| Cal.com's own form over-subscribes | a hand-made webhook carries **22** triggers, not the five `CAL_SUBSCRIBED_WEBHOOK_EVENTS` declares |
| `/v2/event-types` returns no URL | event types nest under `eventTypeGroups`; `bookerUrl` and `profile.slug` are on the group, `slug` on the type, and only the three together address a booking page |

So `connectCalCom` registers the webhook itself. Setup collapses from "paste a key, fill in a form in another product, save a link, verify" to **"paste a key, pick your link, book once."** The secret cannot drift, because no human ever holds it.

Three things this deliberately does not do. Provisioning **never fails the connect**: a key too narrow to manage webhooks, or a Cal.com outage, leaves `provider_webhook_id` null and the panel falls back to the manual checklist verbatim — an org with a narrow key keeps a working integration. Provisioning runs **after** the insert, because the subscriber URL needs the endpoint token that insert mints, and a failure must never orphan a Cal.com webhook pointing at a workspace we did not save. And it **adopts by subscriber URL before creating**, because reconnecting would otherwise leave the old webhook live and Cal.com would deliver every booking twice — the delivery-id hash dedupes the copy, so it is not a correctness bug, but it doubles volume and orphans a webhook we can no longer name.

Rotation moves to `PATCH`, and the dual-secret window from 10b is absorbed into 10a rather than deferred, because it is what makes rotation safe: a `PATCH` is not atomic with deliveries already in flight and Cal.com does not redeliver, so a booking signed with the outgoing secret between the write and the read would be lost for good. `secrets[]` on `WebhookIngressConfig` was already widened for exactly this.

The hidden `recruitMeRef` booking question is demoted from requirement to recommendation throughout, per the spike result below: `metadata` round-trips on a plain booking page, so attribution works without it and the question is a second carrier rather than a gate.

**Settled during the build: the API base is v2.** `api.cal.com/v1` was decommissioned and now answers every request with `410 Gone` and a migration notice, so the `?apiKey=` query-parameter auth this build first shipped could never have worked. `readCalAccount` sends the personal API key as an `Authorization: Bearer` header against `api.cal.com/v2` and reads the account out of v2's `data` envelope rather than v1's `user` one. Versioned v2 endpoints also want a `cal-api-version` header — `/me` is not one of them, but `GET /bookings` is, so 10b's reconcile has to add it.

---

## PR 10a — connect, ingest, attribute

Ordered so `bun run check` can pass after each step.

### Step 1 — Schema

`src/server/db/schema.ts`. New pgEnums: `integration_provider` (`cal_com`), `integration_status` (`pending_verification`, `active`, `invalid_credentials`, `disabled`), `call_booking_source` (`manual`, `cal_com`), `call_booking_invite_status` (`active`, `revoked`, `expired`), `cal_unmatched_reason` (`ref_missing`, `ref_unknown`, `invite_revoked`, `lead_deleted`). `call_status` gains `rescheduled`.

Three new tables, all cascading from `organization`:

- **`organization_integration`** — per provider, `uniqueIndex(organizationId, provider)`, `endpointToken` unique. Also carries `provider_webhook_id` (`text` unique, null means never provisioned), `webhook_provisioned_at`, and the rotation pair `sealed_previous_webhook_secret` / `previous_webhook_secret_expires_at` — absorbed from 10b, since rotation is unsafe without them.
- **`call_booking_invite`** — `(organizationId, leadId, token unique, kind, bookingUrl, bookingCount, expiresAt, revokedAt, createdByUserId)`, cascading from `lead`. Status is **derived, not stored**, and deliberately has no `booked` value: a booked invite must keep resolving forever so reschedules land.
- **`cal_unmatched_booking`** — `organizationId`, `externalBookingUid`, `unmatchedReason`, `attendeeName`, `attendeeEmail`, `startsAt`, `meetingUrl`, `payload`, `resolvedCallId`, `receivedAt`, `dismissedAt`.

`organization_call_link` gains `bookingFieldVerifiedAt` — per link rather than per workspace, because the booking question belongs to an event type.

`call` gains only nullable columns: `bookingSource`, `bookingInviteId`, `externalBookingUid`, `bookedAt`, `cancelledAt`, `meetingEndedAt`, `rescheduledFromCallId`, `lastSyncedAt`; plus `uniqueIndex(organizationId, externalBookingUid) WHERE external_booking_uid IS NOT NULL`, so a redelivered create cannot produce two calls.

Then `src/server/db/types.ts` for the three row types.

> After editing `schema.ts`, run `bun run db:generate` then `bun run db:migrate`. Never hand-write or hand-edit the generated SQL or `meta/_journal.json`.

### Step 2 — Enums, errors, constants, schemas, types

- `src/lib/enums/integrations.ts` (new) — `IntegrationProvider`, `IntegrationStatus`.
- `src/lib/enums/calls.ts` — `CallStatus.Rescheduled`, `CallBookingSource`, `CallBookingInviteStatus`, `CalUnmatchedReason`.
- `src/lib/enums/cal.ts` (new) — `CalWebhookEvent`, so nothing compares a string literal.
- `src/lib/errors/integrations.ts` (new) — `IntegrationNotFoundError`, `IntegrationCredentialsInvalidError`, `IntegrationAlreadyConnectedError`, `SecretDecryptionError`.
- `src/lib/errors/calls.ts` — `BookingInviteNotFoundError`, `BookingInviteRevokedError`, `BookingInviteExhaustedError`, `CallLinkNotVerifiedError` (the gate), `CallManagedExternallyError` (the `update-call` refusal), `UnmatchedBookingNotFoundError`.
- `src/lib/constants/integrations.ts` (new) — invite TTL, max `bookingCount`, the `rm_` prefix, reconcile window bounds.
- `src/lib/schemas.ts` — an `/* Integrations */` section **appended at the end of the file**, holding the connect / attach / dismiss / mint-invite schemas, `calWebhookEnvelopeSchema` (D4), and the Inngest event payload schema.
- `src/lib/types/integrations.ts` (new) — `IntegrationSummary` (which has **no credential field at all** — the type is the enforcement), `BookingInviteSummary`, `UnmatchedBookingRow`.

### Step 3 — Pure helpers, each unit-tested

- `src/lib/helpers/calls/build-booking-url.ts` — appends both carriers, preserving any existing query string.
- `src/lib/helpers/cal/extract-booking-ref.ts` — metadata first, then responses; validates prefix and shape; returns `null` rather than throwing.
- `src/lib/helpers/cal/resolve-meeting-url.ts` — D5's chain.
- `src/lib/helpers/cal/to-booking-invite-status.ts` — derives the status from `revokedAt` / `expiresAt` / `bookingCount` at a given clock.
- `server/lib/helpers/cal-webhooks/extract-delivery-facts.ts` — normalizes both envelope shapes; `installationId` and `repositoryGithubId` are null.

### Step 4 — Encryption

`src/server/crypto/seal-secret.ts` — `sealSecret` / `openSecret`, AES-256-GCM, lazy key decode (D8). Tested with the `vi.mock("@/env", …)` + top-level `await import(…)` pattern from `tests/unit/github-app/install-state.test.ts`, the only test in the repo that mocks anything.

### Step 5 — Cal REST client

`src/server/cal/cal-client.ts` — `validateApiKey`, `listEventTypes`, `listBookings`; three endpoints, one auth constant (D1), plain JSON `fetch`. `to-cal-rest-error.ts` duck-types on `status` the way `to-github-rest-error.ts` does. `listBookings` is unused in 10a but ships here so 10b is workflow-only.

### Step 6 — Services

`src/server/services/integrations/` — `connect-integration.ts`, `disconnect-integration.ts`, `read-integration.ts`, `read-integration-status.ts`. The first three are gated on `ORGANIZATION_MANAGER_ROLES`; no path returns a plaintext credential to a client.

`read-integration.ts` is manager-gated because `IntegrationSummary` carries the `endpointToken`, which is the unguessable half of the ingress URL. `read-integration-status.ts` exists because the lead page needs to know only whether scheduling works, and is member-gated for exactly that reason. Verification lives with the links it is about, at `src/server/services/calls/start-call-link-verification.ts`.

`src/server/services/calls/` — `create-booking-invite.ts` (refuses an unverified `cal_com` link — the gate), `revoke-booking-invite.ts`, `list-booking-invites.ts`, **`ingest-booking.ts`**, `attach-unmatched-booking.ts`, `dismiss-unmatched-booking.ts`, `list-unmatched-bookings.ts`, `start-call-link-verification.ts`.

`apply-booking-change.ts` was planned and then not written: everything it would have held is one transaction in `ingest-booking.ts`, and splitting it would have left a function that only forwarded a call. The single write path both the webhook and manual attach go through is `insertBookingCall` in `helpers.ts`.

`ingest-booking.ts` owns, in one transaction: resolve the token → create or update the `call`, or write `cal_unmatched_booking`; idempotency on `(organizationId, externalBookingUid)`; the reschedule-creates-a-new-row rule; and the `lastSyncedAt` ordering guard that drops a delivery older than what the row already knows. It is the single code path for webhook, reconcile, and manual attach — no drift.

`update-call.ts` grows a refusal: a `bookingSource = cal_com` call cannot have its `scheduledAt` or `meetingUrl` edited here, because the next delivery would overwrite it and the member would watch their edit snap back. The card drops the Reschedule button entirely and says to move it in Cal.com, rather than offering a control the service will refuse.

### Step 7 — Ingress

- Widen `WebhookIngressConfig.secret` → `secrets`, updating `logWebhookDelivery` and `server/routes/github-webhooks.ts` (D3).
- `server/lib/constants/cal-webhooks.ts` — header name, empty prefix, subscribed triggers.
- `server/routes/cal-webhooks.ts` — `POST /:endpointToken`. Resolve the workspace from the path, load and decrypt its secret, **then** verify. Reject a malformed token shape before the database read. Status codes mirror `github-webhooks.ts`: 401 / 400 / 200 duplicate / 202 accepted, with `DuplicatePending` falling through to the send. Mounted at `/api/webhooks/cal` in `server/index.ts`.
- `src/lib/constants/inngest-events.ts` — `INNGEST_EVENT_CAL_WEBHOOK_PROCESS = "cal/webhook.process"`.
- `workers/workflows/calls/process-cal-delivery.ts` plus `workers/activities/calls/*`. Separate from `04`'s GitHub dispatcher per `04`'s recorded decision, with `concurrency: { key: "event.data.bookingUid", limit: 1 }` so created → rescheduled → cancelled for one booking never interleave. Registered in `workers/workflows/functions.ts`. Guarded `onFailure` scoped to `expectedCurrentStatus: Pending`.

The concurrency key means the event data carries `bookingUid`, so the **route** extracts it. It already parses the body to compute facts, so this is free.

The event also carries `organizationId`. `webhook_delivery` is provider-discriminated but records no workspace, so a worker holding only the delivery row cannot tell which workspace the endpoint token resolved to. Passing it on the event avoids a migration on `04`'s shipped table; if a second per-workspace provider ever lands, moving it onto the row is the better answer.

### Step 8 — Environment

`src/env.ts` gains `INTEGRATION_ENCRYPTION_KEY`. `.env.example` gains an `# --- Integrations (Cal.com) ---` section with the generator command and a note that the Cal.com API key and signing secret are **per workspace and live in the database**, not here.

### Step 9 — UI

- `src/app/org/[orgSlug]/components/integration-panel.tsx` — connect / disconnect, mounted from `settings-panel.tsx` beside `GithubInstallationPanel`, which is the shape to copy. Shows the workspace's own webhook URL and minted secret with copy buttons, plus the setup checklist.
- `call-link-editor.tsx` — the verification state per Cal.com link, rendered only where an integration exists (D7). Editing a link's URL clears its `bookingFieldVerifiedAt`: a different URL is a different event type, which has proven nothing.
- `leads/[leadId]/components/booking-invite-panel.tsx` — mint, copy, revoke. **Renders only when the workspace has an active integration.** No disabled button, no upsell panel, no "connect Cal.com to enable" empty state on a working surface: a workspace that types its times in is not a second-class citizen of its own product.
- `calls/components/unmatched-bookings.tsx` — grouped by booking uid showing the latest, with attendee, time, a ranked email *suggestion*, attach, and dismiss.
- Actions appended to `src/app/org/[orgSlug]/actions.ts`: `connectCalCom`, `disconnectCalCom`, `verifyCallLinkBookingField`, `createLeadBookingInvite`, `revokeLeadBookingInvite`, `attachWorkspaceBooking`, `dismissWorkspaceBooking`.
- Two supporting reads the plan did not anticipate: `src/server/services/leads/list-lead-options.ts`, so the unmatched queue can offer a lead picker rather than only the email suggestion, and `CallView.bookingSource`, so the lead page can tell a Cal.com-owned call from one typed in by hand. `src/shared-components/copy-value-button.tsx` copies a verbatim value, where the existing `CopyLinkButton` prepends the origin.

Email never attributes. `emailVerified` is never set true by anything in this app, `auth-config.ts` sets `accountLinking: { allowDifferentEmails: true }`, and `lead`'s unique index is `(pipelineId, candidateProfileId)` rather than per-organization. A wrong call record is worse than a missing one, so email is demoted to a ranked suggestion a member confirms — which is the difference between a queue people work and a queue people ignore.

### Step 10 — Tests

`tests/unit/cal/`, `tests/unit/integrations/` and `tests/unit/calls/`: `build-booking-url`, `extract-booking-ref` (metadata wins over responses; missing; malformed prefix), `resolve-booking-meeting-url` (each rung), `read-cal-booking` (both envelope shapes, and `calWebhookEnvelopeSchema` accepting a body it cannot read), `to-booking-window`, `to-cal-webhook-event`, `to-booking-invite-status` (revoked / expired / exhausted / active at a fixed clock), `seal-secret` (round trip, tamper detection), `build-cal-webhook-url`, `build-cal-delivery-id` (D2's per-workspace property), `verify-cal-signature` (the empty prefix), and `to-call-booking-source`.

---

## PR 10b — reconcile and rotation

1. **Secret rotation.** `organization_integration` gains `encryptedPreviousWebhookSecret` and `previousWebhookSecretExpiresAt`. `rotate-webhook-secret.ts`, plus a rotate button. The route passes both secrets into the array widened in 10a, so nothing else changes. 24-hour window: `09`'s GitHub runbook accepts "a few failed deliveries, not lost ones" because GitHub redelivers; Cal.com does not, so failed means lost.
2. **The reconcile cron.** `workers/workflows/calls/reconcile-bookings.ts`, `{ cron: "*/30 * * * *" }`, `singleton: { mode: "skip" }`, per connected workspace, bounded to the next 30 days plus the last 24 hours. Bookings found missing are written as synthetic deliveries and run through **the same `ingest-booking.ts`** the webhook path uses.

   Thirty minutes rather than hourly: learning about a booking 55 minutes late, when the call starts in 20, is not a recovery. A missed GitHub delivery is a missing commit; a missed Cal.com delivery is a person showing up to a meeting that is not on the board. This is why reconcile is part of correctness here rather than operations, and why it ships in this PR rather than `09`.
3. `09-operations.md` — add `calls-reconcile-bookings` to the cron table, and record that the `cal_unmatched_booking` 30-day purge is mandatory rather than optional, because those rows hold a name and an email for someone who is not a lead and may never become one.

**A gap to name rather than fix:** `09`'s `recover-pending-deliveries` cron does not exist yet, so between 10a and 10b a Cal.com delivery stranded at `pending` has no automatic recovery. 10b's reconcile closes it for bookings specifically.

---

## Running this in parallel with `05`

`05` and `10` share exactly three files. Everything else is disjoint — `05` lives in the `assessments` namespace, `10` in `integrations` / `cal` / `calls` — and `05` touches no Inngest function, no Hono route, and no environment variable.

| Shared file | Handling |
|---|---|
| `src/server/db/schema.ts` | Both add enums and tables. Append pgEnums at the end of the enum block and tables in a new section at the end of the file. Mechanical conflict. |
| `src/server/db/migrations/` | **Near-certain conflict** — both bump `meta/_journal.json`. Whichever merges second deletes its generated migration, rebases, and re-runs `db:generate`. Never hand-resolve a `_journal.json` conflict. |
| `src/lib/schemas.ts` | Both append. `10` puts its section at the very end. |
| `src/app/org/[orgSlug]/actions.ts` | Both append action groups at the bottom; resolves by keeping both. |

---

## Verification

Steps 1 and 2 are the anti-rot tripwires and are not optional.

1. `bun run check` passes; `db:generate` emits the new tables, enums and nullable `call` columns.
2. **Re-run `03`'s eight verification steps unmodified. All eight still pass.** If this PR ever needs to weaken or delete one, the manual path has begun to rot and the change is wrong.
3. Connect a workspace; confirm the credentials are unreadable in the database and that no server component ships either to the client — check the network payload, not just the render.
4. As a `member` rather than an `owner`, attempt connect; confirm it is refused.
5. With a `cal_com` link whose `bookingFieldVerifiedAt` is null, confirm the send button is **disabled**; complete a verification booking and confirm it enables.
6. Book through a link carrying the token; confirm one `call` row on the right lead with `bookingSource`, `externalBookingUid` and `bookedAt` set.
7. Replay the identical delivery; confirm exactly one `call` row.
8. Reschedule in Cal.com; confirm the original row becomes `Rescheduled` and **still holds its original `meetingUrl`**, a new row carries the new time, and both the upcoming list and the candidate's list show only the new one. Cancel; confirm `Cancelled`.
9. Deliver a cancel **before** its create, out of order; confirm the `lastSyncedAt` guard drops the stale one rather than resurrecting the call.
10. Fire `MEETING_ENDED`; confirm `meetingEndedAt` is set, the call is *not* completed, and the lead has *not* moved.
11. Post a bad signature; confirm `401` and no delivery row. Post to an unknown `endpointToken`; confirm `404`.
12. Book the raw link with no token; confirm it lands unmatched, is visible with a suggested lead, and attaches by hand.
13. Edit a Cal.com-sourced call's time in the platform UI; confirm it is refused rather than silently overwritten later.
14. Disconnect the integration; confirm existing `call` rows are unchanged and still render.
15. **10b:** rotate the secret and, inside the 24-hour window, deliver signed with the old one; confirm it resolves, and fails after expiry. Stop the webhook, book, restart; confirm the reconcile backfills within 30 minutes.
