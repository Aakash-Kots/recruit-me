# 10 — Cal.com scheduling

## Goal

When a workspace connects Cal.com, a candidate booking its link writes the `call` row by itself: the time, the meeting URL, and later the reschedules and cancellations. `03` shipped the record; this makes the record keep itself current.

The platform never drives Cal.com. It does not create bookings, cancel them, or query availability. It listens, and it reads back what it missed. A read-only integration's worst failure is staleness, and the reconcile cron exists to bound exactly that.

## Depends on

`03-calls.md` (the `call` table and the manual path) and `04-github-app-and-webhooks.md` (the shared webhook ingress).

This is the only join between the CRM track and the assessment track, and **nothing depends on it**. A deployment that never connects Cal.com behaves exactly as `03` shipped it.

---

## Why this is admissible when email is not

The series' rule is: name the vendor gap, do not take the dependency. Cal.com is taken anyway because it is a different *category* of dependency.

| | Email, video, Markdown rendering | Cal.com here |
|---|---|---|
| Scope | Deployment-wide, all-or-nothing | Per workspace, opt-in |
| Environment variables | Required for the app to run | None required (see *Budget*) |
| Absence | A feature is missing for everyone | Nothing changes for anyone |
| Reversal | Rip out call sites | Delete this PR; every row it wrote still works |

The rows this PR writes are rows a member could have typed. That is the test it has to keep passing.

---

## Two constraints, written as constraints rather than intentions

**1. `03`'s eight verification steps stay in `03`, unmodified, and still pass.** This PR adds only nullable columns to `call`. A Cal.com row and a hand-typed row are indistinguishable except for those columns. If this PR ever needs to weaken or delete a `03` verification step, the manual path has begun to rot and the change is wrong. That is a checkable tripwire, not a sentiment.

**2. "Default" means default-when-connected, never default-in-the-chrome.** A workspace with no integration sees `03`'s schedule form exactly as `03` drew it — no disabled buttons, no upsell panel, no "connect Cal.com to enable" empty state on a working surface. Settings may advertise the integration. The schedule form may not. UI defaults are a moral statement, and a workspace that types its times in is not a second-class citizen of its own product.

---

## Spike this before writing schema

The whole attribution design rests on one unverified assumption about a third party, and there are two possible carriers for the token:

| Carrier | URL | Read back at | Workspace setup? |
|---|---|---|---|
| **A. Booking-question response** | `…/intro-30?recruitMeRef=rm_…` | `payload.responses.recruitMeRef` | **Yes** — a hidden Short Text question, on *every* event type they use |
| **B. Booking metadata** | `…/intro-30?metadata[recruitMeRef]=rm_…` | `payload.metadata.recruitMeRef` | **No** |

**If B round-trips on a plain booking page, the largest risk in this document disappears** and the setup checklist drops from three steps to two. So the first task is a 30-minute manual spike against a real Cal.com account, before any schema is written.

The design below assumes the pessimistic case (A), because designing for B and discovering A is a rewrite, while designing for A and discovering B is a deletion. The URL builder emits **both** carriers always — an unrecognised query param on a booking page is ignored, so there is no cost — and the extractor reads metadata first, then responses. A workspace on an older Cal.com still works.

---

## Connecting a workspace

Bring-your-own first: the workspace already has Cal.com, and pastes credentials into settings. Managed provisioning through the Cal.com Platform API is named at the bottom as a second phase and is not designed here.

```text
organization ──1:1── organization_integration      per provider, owner/admin only
lead         ──1:1── lead_booking_token            the hidden attribution token
call         ──0:1── (external booking uid)        nullable; manual rows leave it null
                     cal_unmatched_booking         bookings we could not attribute
```

Three steps in settings, each verifiable on the spot:

1. Paste an API key. The platform calls Cal.com once to validate it and list event types.
2. Pick the event type used for candidate calls, and copy the booking URL.
3. Copy the **workspace's own webhook URL and signing secret** out of the platform and paste both into Cal.com's webhook settings.

Step 3 is where the platform mints the secret rather than asking for one. It has to know the secret to verify anything, and minting it means rotation is a button here rather than a support conversation.

### The webhook URL carries the workspace

Each workspace's Cal.com webhook has its own signing secret, but the route must verify the raw body **before** parsing it — and the workspace identity is only inside the body. That ordering problem is what forces the design:

```text
POST /api/webhooks/cal/:endpointToken       (Hono, server/routes/cal-webhooks.ts)
```

The route resolves the workspace from the path, loads that workspace's secret, then verifies. `endpointToken` is opaque, unique, and rotatable, mirroring `organizationJoinLink.token` from `01`. It is not a secret — it identifies, and `X-Cal-Signature-256` authenticates.

Everything after that is `04`'s `server/lib/helpers/webhooks/log-delivery.ts` with a different header name, a different secret, an empty signature prefix (Cal.com sends a bare hex digest, GitHub prefixes `sha256=`), and `sha256(rawBody)` as the delivery id. It takes `{ headers, rawBody, config }` rather than a Hono `Context`, and it does not send the Inngest event — this route does, with its own event name. This PR adds no ingress infrastructure.

Subscribed events: `BOOKING_CREATED`, `BOOKING_RESCHEDULED`, `BOOKING_CANCELLED`, `BOOKING_REJECTED`, `MEETING_ENDED`. Anything else is logged and marked `ignored`.

**Reschedule and cancel are the point, not a bonus.** Booking-created alone saves one field of typing. What makes the integration worth a vendor dependency is that Cal.com owns the whole lifecycle, which closes both of `03`'s open questions: the candidate gets a way to say "I can't make it", and the time zone is Cal.com's problem rather than a form label.

---

## Attribution: a hidden token, and a queue for when it fails

The platform mints a token and hangs it off the link:

```text
https://cal.com/acme/intro-30?metadata[recruitMeRef]=rm_9Kx2v…&recruitMeRef=rm_9Kx2v…
```

Token shape is `rm_` + `base64url(randomBytes(16))`. The prefix means an operator looking at a Cal.com booking knows what it is, and the route can reject a non-token without a database read.

### One token per invite, not per lead

The token lives on a `call_booking_invite` row rather than on `lead`, for three reasons:

- **It carries the call's typing.** The invite holds `kind` (`CallKind`) and the copied booking URL, so the resulting `call` row is fully formed without a member classifying it afterwards. A per-lead token cannot tell "book an intro" from "book the technical".
- **It needs its own lifecycle** — issuer, expiry, revocation, use count — and `lead` should not grow six columns of link bookkeeping. This is the shape `organizationJoinLink` already established in `01`.
- Per-booking is impossible: the token has to exist before the booking does.

Revocation and expiry are deliberately different. A **revoked** invite stops rendering, and a booking still carrying it lands unmatched with the original lead *suggested* — never silently attached, because a member revokes precisely when the link went to the wrong person. An **expired** invite also stops rendering, but a booking carrying it does attach: expiry is about not leaving stale links around, not about refusing a real booking someone made. `bookingCount` is capped so a forwarded link cannot become an unbounded write channel into one lead.

**A reschedule always resolves, however old the invite**, because Cal.com carries the original responses forward into the reschedule form. That is a real advantage of token attribution over tracking booking uids.

### Attendee email is rejected as attribution, and kept as a suggestion

Email matching is unsound here for reasons specific to this codebase:

- `emailVerified` is never set true by anything in the app.
- `auth-config.ts` sets `accountLinking: { allowDifferentEmails: true }`, with a comment that a developer's GitHub email routinely differs from their signup email.
- `lead`'s unique index is `(pipelineId, candidateProfileId)`, not per-organization — one email in one workspace can still resolve to several leads.

A wrong call record is worse than a missing one, so email never attributes. It is demoted to a **ranked suggestion** in the unmatched queue, which is the difference between a queue people work and a queue people ignore. The member still confirms.

### The gate: an unverified link cannot be sent

**This is the risk the PR must not ship without mitigating.** Under carrier A the token only arrives if the workspace actually added the booking question — and the question is a property of an *event type*, not a workspace, so "we set it up" is not a fact about the org. If they skipped it, renamed it, or added a second event type, every booking arrives with nothing to attach it to, **and nothing errors**.

A banner is not enough; banners get dismissed, and the cost is a month of hiring records landing in a queue nobody was told about. So it is an enforced gate:

`organization_call_link` gains `bookingFieldVerifiedAt`. For a `cal_com` link where it is null, the "send booking link" button is **disabled**, and the only way to enable it is a verification booking that round-trips a real token. Green link, working feature; no green link, no send button.

### The unmatched queue

Everything that still fails to resolve lands in `cal_unmatched_booking` and surfaces on the calls page — *"3 Cal.com bookings we could not match to a lead"* — with attendee, time, the suggested lead, an attach action, and a dismiss. Bookings are never silently dropped.

One booking can produce three unmatched deliveries (created → rescheduled → cancelled), so the queue groups by booking uid and shows the latest, collapsing the rest.

One class of booking is **permanently unmatchable**: a candidate who finds the workspace's public Cal.com page and books without our link. That is correct behaviour rather than a bug, and it is what the queue is for.

---

## Schema changes

```ts
export const organizationIntegration = pgTable(
  "organization_integration",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: integrationProviderEnum("provider").notNull(),
    status: integrationStatusEnum("status").notNull().default("connected"),
    // AES-256-GCM via node:crypto; ciphertext, iv and auth tag stored as one
    // base64 string. Never returned to a client, never widened to a `member`.
    encryptedApiKey: text("encrypted_api_key"),
    encryptedWebhookSecret: text("encrypted_webhook_secret").notNull(),
    // Kept alongside the current one for a 24h window. Cal.com does not
    // redeliver, so a signature failure during rotation is a permanently lost
    // booking — unlike GitHub, where 09's runbook can accept a few failures.
    encryptedPreviousWebhookSecret: text("encrypted_previous_webhook_secret"),
    previousWebhookSecretExpiresAt: timestamp("previous_webhook_secret_expires_at"),
    // Identifies the workspace in the webhook URL. Not a secret; the signature
    // is what authenticates. Rotatable without touching the secret.
    endpointToken: text("endpoint_token").notNull().unique(),
    bookingUrl: text("booking_url"),
    externalEventTypeId: text("external_event_type_id"),
    connectedByUserId: text("connected_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [uniqueIndex("organization_integration_org_provider_idx").on(table.organizationId, table.provider)],
);
```

`call_booking_invite` is `(organizationId, leadId, token unique, kind, bookingUrl, bookingCount, expiresAt, revokedAt, createdByUserId)`, cascading from `lead`. `bookingUrl` is copied at creation, the same invariant `03` applies to `call.meetingUrl`. Status is `active | revoked | expired` — deliberately **not** `booked`, because a booked invite must keep resolving forever so reschedules land.

`cal_unmatched_booking` holds `organizationId`, `externalBookingUid`, `unmatchedReason` (`ref_missing`, `ref_unknown`, `invite_revoked`, `lead_deleted`), `attendeeName`, `attendeeEmail`, `startsAt`, `meetingUrl`, `payload`, `resolvedCallId`, `receivedAt`.

`organization_call_link` gains `bookingFieldVerifiedAt` — per link, not per workspace, because the booking question belongs to an event type.

`call` gains only nullable columns:

```ts
bookingSource: callBookingSourceEnum("booking_source"),   // null for manual rows
bookingInviteId: text("booking_invite_id"),
externalBookingUid: text("external_booking_uid"),
bookedAt: timestamp("booked_at"),
cancelledAt: timestamp("cancelled_at"),
rescheduledFromCallId: text("rescheduled_from_call_id"),
// Ordering guard: a delivery older than this is stale and dropped.
lastSyncedAt: timestamp("last_synced_at"),
```

Unique on `(organizationId, externalBookingUid)` where the uid is not null, so a redelivered create cannot produce two calls.

**The `03` invariant is strengthened, not weakened.** No row's `meetingUrl` is ever rewritten, which decides how a reschedule is stored: the old row moves to a new `CallStatus.Rescheduled` and **a new row is created**, pointing back via `rescheduledFromCallId`. The candidate was sent the old URL and the old row keeps it, literally. The lead timeline shows the move as two entries, which is what a hiring manager wants; the upcoming list filters `Rescheduled` out. `CallStatus` gains that one value.

New enums: `integration_provider` (`cal_com`), `integration_status` (`pending_verification`, `active`, `invalid_credentials`, `disabled`), `call_booking_source` (`manual`, `cal_com`), `call_booking_invite_status`, `cal_unmatched_reason`. `CallStatus` gains `Rescheduled`. Each needs both a `pgEnum` and a TS enum, per the repo rule.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`.

---

## Services

`src/server/services/integrations/`: `connect-integration.ts`, `disconnect-integration.ts`, `rotate-webhook-secret.ts`, `read-integration.ts`. All gated on `owner`/`admin` via the role check `01` established — never `member`, and no path returns plaintext credentials to a client.

`src/server/services/calls/`: `create-booking-invite.ts` (refuses an unverified `cal_com` link — the gate), `revoke-booking-invite.ts`, `ingest-booking.ts` (**the core**: resolve token → create or update the `call`, or write `cal_unmatched_booking`; idempotent on `(organizationId, externalBookingUid)`; owns the reschedule-creates-a-new-row rule and the `lastSyncedAt` ordering guard), `apply-booking-change.ts`, `attach-unmatched-booking.ts`, `dismiss-unmatched-booking.ts`, `list-unmatched-bookings.ts`, `reconcile-bookings.ts`, `verify-call-link.ts`.

`03`'s `update-call.ts` grows a **refusal**: a `bookingSource = cal_com` call cannot have its `scheduledAt` or `meetingUrl` edited here, because the next delivery or reconcile tick would overwrite it and the member would watch their edit snap back. The form shows "Managed by Cal.com — reschedule there" with a deep link. This is the one place the two paths genuinely collide, and it is a UI problem rather than a schema one.

`server/lib/helpers/cal/` holds the hand-rolled REST wrapper — validate key, list event types, list bookings. Three endpoints, bearer auth, plain JSON.

The Inngest function `workers/workflows/calls/process-cal-delivery.ts` is separate from `04`'s GitHub dispatcher, per `04`'s decision, with `concurrency: { key: "event.data.bookingUid", limit: 1 }` so created → rescheduled → cancelled for one booking never interleave.

---

## The reconcile cron ships here, not in `09`

`09` depends on `07` and must not acquire a dependency on this PR, so `calls-reconcile-bookings` ships here and `09` lists it as operated alongside the others.

Every 30 minutes, `singleton: { mode: "skip" }`, per connected workspace, bounded to the next 30 days plus the last 24 hours, reading Cal.com `GET /bookings`. Not hourly: learning about a booking 55 minutes late, when the call starts in 20, is not a recovery. A missed GitHub delivery is a missing commit. A missed Cal.com delivery is **a person showing up to a meeting that is not on the board**, which is materially worse — and Cal.com has no operator redelivery UI at all, so a non-2xx is not a retry, it is a loss. Reconcile is therefore part of correctness here, not operations, which is why it ships in this PR.

Bookings found missing are written as synthetic deliveries and run through **the same `ingest-booking.ts`** the webhook path uses. One code path for webhook, reconcile, and manual attach — no drift.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | three tables, three enums, three nullable columns on `call` |
| `src/lib/enums/integrations.ts`, `src/lib/errors/integrations.ts` | **new** |
| `src/lib/helpers/calls/build-booking-url.ts`, `src/lib/helpers/cal/extract-booking-ref.ts` | **new** — pure; the extractor reads metadata, then responses |
| `src/lib/types/integrations.ts`, `src/lib/schemas.ts` | connect/rotate/attach schemas; the Cal.com webhook envelope |
| `src/server/lib/crypto/encrypt-secret.ts` | **new** — AES-256-GCM seal/open |
| `src/server/services/integrations/*.ts` | **new** |
| `src/server/services/calls/ingest-booking.ts`, `apply-booking-change.ts`, `attach-unmatched-booking.ts`, `reconcile-bookings.ts` | **new** |
| `server/routes/cal-webhooks.ts` | **new** — second caller of `04`'s `log-delivery.ts` |
| `server/lib/helpers/cal/*.ts` | **new** — hand-rolled REST wrapper |
| `workers/workflows/calls/process-cal-delivery.ts`, `reconcile-bookings.ts` | **new**; registered in `functions.ts` |
| `src/app/org/[orgSlug]/settings/components/integration-panel.tsx` | **new** — connect, rotate, disconnect |
| `src/app/org/[orgSlug]/calls/components/unmatched-bookings.tsx` | **new** |
| `src/app/org/[orgSlug]/leads/[leadId]/components/booking-invite-panel.tsx` | **new** — mint, copy, revoke |

---

## Budget

No new packages. The webhook is `createHmac` plus `timingSafeEqual` — `04`'s verifier with a different header — and the REST client is a hand-rolled `fetch` wrapper over three endpoints, following `04`'s Octokit precedent. The published `@calcom/*` packages are React booking UI; the booking link already works and `03` already models it.

No environment variable is required for the platform to run: the API key and signing secret are per workspace. One is needed to encrypt them — `INTEGRATION_ENCRYPTION_KEY` (32 bytes, base64) — unless it is derived from `BETTER_AUTH_SECRET`. See *Open questions*.

---

## Key decisions

**The webhook URL carries the workspace.** Forced by verify-before-parse against a per-workspace secret. Everything else follows from it.

**A hash of the body is the delivery id.** Recorded in `04` with its one known limitation.

**Manual entry is never removed and never demoted in the chrome.** Constraint 2.

**A webhook may never move a lead's stage or mark a call completed.** Both are human acts in `03` — completing binds a summary and an optional stage move, neither of which a webhook can write. `MEETING_ENDED` therefore sets a `meetingEndedAt` timestamp and nothing else. This rule is also what bounds the blast radius of a compromised signing secret to "a junk row in a timeline".

**Rotation keeps the previous secret for 24 hours.** `09`'s GitHub runbook accepts "a few failed deliveries, not lost ones" because GitHub redelivers. Cal.com does not, so failed means lost, and a single-secret rotation would drop every booking in the window.

**Credentials are encrypted at rest, and this is a posture change worth naming.** This is the first place the platform holds a third-party credential on a customer's behalf. `04` deliberately avoided it — GitHub installation tokens expire in an hour and are minted per call, never stored. A Cal.com API key is a long-lived bearer token with no expiry, which is strictly worse, and it is why `organization_integration` encrypts rather than following `organizationJoinLink`'s plaintext precedent.

---

## Rejected alternatives

- **Attendee-email matching.** See above; it produces wrong records, which is worse than missing ones.
- **Embedding the Cal.com booker in-app** (`@calcom/atoms`). A real dependency for a real reason, but the link already works.
- **Driving Cal.com** — creating or cancelling bookings from the platform. Turns staleness into corruption as a failure mode.
- **One Inngest function switching on provider.** Makes `04`'s per-repository concurrency key meaningless for half its rows.

---

## Verification

1. `bun run check` passes; `db:generate` emits the new tables, enums, and nullable `call` columns.
2. **Re-run `03`'s eight verification steps unmodified. All eight still pass.** This is the anti-rot tripwire.
3. Connect a workspace; confirm the credentials are unreadable in the database and that no server component ships either to the client — check the network payload, not just the render.
4. As a `member` rather than an `owner`, attempt connect and rotate; confirm both are refused.
5. With a `cal_com` link whose `bookingFieldVerifiedAt` is null, confirm the send button is **disabled**; complete a verification booking and confirm it enables.
6. Book through a link carrying the token; confirm one `call` row on the right lead with `bookingSource`, `externalBookingUid`, and `bookedAt` set.
7. Replay the identical delivery; confirm `onConflictDoNothing` and exactly one `call` row.
8. Reschedule in Cal.com; confirm the original row becomes `Rescheduled` and **still holds its original `meetingUrl`**, a new row carries the new time, and the upcoming list shows only the new one. Cancel; confirm `Cancelled` and that it leaves the candidate's list.
9. Deliver a cancel **before** its create, out of order; confirm the `lastSyncedAt` guard drops the stale one rather than resurrecting the call.
10. Fire `MEETING_ENDED`; confirm `meetingEndedAt` is set and the call is *not* `completed` and the lead has *not* moved.
11. Post a bad signature; confirm `401` and no delivery row. Rotate the secret and, **inside the 24-hour window, book using the old one**; confirm it still resolves. After expiry, confirm it fails.
12. Book the raw link with no token; confirm it lands unmatched, is visible with a suggested lead, and attaches by hand.
13. Stop the webhook, book, restart; confirm the reconcile backfills within 30 minutes.
14. Edit a Cal.com-sourced call's time in the platform UI; confirm it is refused rather than silently overwritten later.
15. Disconnect the integration; confirm existing `call` rows are unchanged and still render.

---

## Open questions

- **Is the reconcile cron worth storing a long-lived API key?** Drop reconcile and the key goes with it: this PR becomes webhook-only and stores only a signing secret, which is useless to an attacker for anything beyond forging bookings into the victim's own workspace. That is a smaller and more defensible design. The lean is still to store it — a silently missing call is the one failure this feature must not have — but the trade is real and should be taken deliberately.
- **`INTEGRATION_ENCRYPTION_KEY`, or derive from `BETTER_AUTH_SECRET`?** A separate key is rotatable independently; a derived one is one less thing to lose. Deriving makes rotating the auth secret also a credential re-encryption, which is the argument against.
- **Managed Cal.com Platform provisioning.** The second phase: the platform provisions accounts rather than the workspace bringing one, which removes the booking-question setup step and with it most of the unmatched queue. It is a paid Cal.com plan and a much larger build. Bring-your-own ships first and stays.
- **Attendee PII on unmatched bookings does not cascade from `candidate_profile`.** The README's deletion semantics say a candidate who deletes their account takes their calls with them, but an unmatched booking holds a name, an email, and free-text answers for someone who is not a lead and may never become one. The mitigation is that the purge is mandatory rather than optional and that only `ingest-booking.ts` copies attendee fields onto `call` (which does cascade). This is a genuine inconsistency in the series rather than only this doc, and it should be settled in `09`.
- **What happens when one Cal.com account serves two workspaces?** A founder in two workspaces with one Cal user has one webhook per ingress URL, so every booking hits both. The token disambiguates and the booking is merely noise in the other workspace's unmatched queue. Acceptable, but worth confirming.
- **Does an automatically created call notify the candidate?** Cal.com emails its own attendees, so for this path the answer is accidentally yes. The platform still has no email provider, and `09`'s notification gap is unchanged.
