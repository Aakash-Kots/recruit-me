# 12 — Mailbox sync and correspondence

## Goal

Every five minutes, each connected mailbox is asked what arrived. Messages involving an address a member wrote down as a lead's are stored as threads and messages against the workspace, deduplicated across the members who received them, and attached to the lead they concern. Everything the platform cannot attach with certainty lands in a queue a member works, never in a guess.

`11` shipped the grant. This is the PR that reads.

## Depends on

`11-google-mailbox-connection.md` and `02-pipelines-and-leads.md`. `13-lead-correspondence.md` depends on this.

---

## The cron: two functions, not one

The obvious thing to copy is `09`'s reconcile, which fans out one step per repository. It does not generalize here, and the reason is worth stating because the shape looks identical:

**`09`'s per-repository step fan-out is within one workspace, at roughly fifty cheap GraphQL calls against a per-installation budget. This fan-out is across every connected mailbox on the deployment, and each unit does unbounded paginated I/O against a third party.** One function cannot be both the scheduler and the worker without one workspace's backlog stalling every other workspace's mail.

| Function | Trigger | Shape |
|---|---|---|
| `mailbox-schedule-sync` | `{ cron: "*/5 * * * *" }`, `singleton: { mode: "skip" }` | One step lists syncable connections, one `step.sendEvent` fans out, returns a count |
| `mailbox-sync-connection` | `mailbox/connection.sync` | `concurrency: { key: "event.data.connectionId", limit: 1 }`, `retries: 3`, `onFailure` writes `lastSyncError` |

The concurrency key names the thing whose state it guards — the connection, and therefore its cursor — and it is what actually protects the cursor. **A singleton on the scheduler protects the tick, not the mailbox** — two ticks can be serialized and still leave one mailbox being synced twice if a retry overlaps a fan-out.

**Five minutes, not hourly.** `users.history.list` from a current cursor costs two quota units and returns an empty page for an idle mailbox, so the cost of polling is nearly independent of the interval, while the benefit — *"I forwarded the reply and it is on the lead by the time I switch tabs"* — is entirely a function of it. `09`'s `recover-pending-deliveries` already sets the five-minute precedent. And five minutes is the number the Pub/Sub upgrade replaces with seconds, which makes that upgrade a visible improvement rather than a rewrite of something that was already fine.

**Bounded work per run, with a continuation.** One run processes at most one history page and at most `MAILBOX_MAX_THREADS_PER_RUN` threads. If a `nextPageToken` remains, the last step re-sends `mailbox/connection.sync` carrying the token, with a fresh event id. The payload is `{ connectionId, pageToken, mode }`, where `MailboxSyncMode` is `History | Backfill` — a TS-only enum in `src/lib/enums/mailbox.ts`, deliberately **not** a `pgEnum`, because it is a property of a run and never of a row.

**The cursor advances last.** `historyId` and `lastSyncedAt` are written only after a page is fully persisted. A crash mid-page re-reads the page on the next tick, and the unique indexes below make that a no-op. *At-least-once plus a unique index beats an attempt at exactly-once* — the same reasoning `04` used for `onConflictDoNothing` on `webhook_delivery`.

### The expired cursor

`users.history.list` returns **404** when `startHistoryId` is older than Gmail retains, which is roughly a week and sometimes less. The wrong response is to walk the mailbox. The right one has an ordering that is easy to get backwards:

1. Read `users.getProfile` **first** and hold its `historyId`.
2. Switch to `MailboxSyncMode.Backfill`: `users.messages.list` with the narrow `q` plus `after:` `max(syncedFromAt, now − MAILBOX_BACKFILL_WINDOW_DAYS)`, paginated through the same continuation mechanism.
3. Store the cursor read in step 1 **only after** the backfill completes.

Anchoring on a cursor read after the backfill silently skips everything that arrived during it, and the gap is invisible — there is no error and no missing-page signal. `syncedFromAt` never moves backwards, so a cursor that expires repeatedly cannot progressively excavate an archive one window at a time.

---

## The query is the boundary

This is the section the design turns on.

The naive shape polls the whole mailbox and filters in memory. That is not acceptable, and the reason is not squeamishness: **a filter applied after fetching still means the bytes crossed the wire, sat in a worker's memory, and are recoverable from a log** — and the member has no way to check what was discarded. The query has to be the boundary, not the filter.

Then the API fact a reviewer will find within five minutes: **`users.history.list` does not accept `q`. It accepts `labelId` and nothing else.** So the incremental path cannot express an address filter server-side at all. Two modes ship, and both are honest about what they read.

**Address-scoped (the default).** History returns `messageAdded` records carrying `{ id, threadId, labelIds }` and no headers. The run therefore fetches `messages.get?format=metadata&metadataHeaders=From,To,Cc,Subject,Date,Message-ID,In-Reply-To,References` — **headers only, no body, at any message size** — decides in memory whether any participant appears in `lead_email_address` for the organization, and only then issues `messages.get?format=full` for the matches. The resulting posture goes in this doc *and* verbatim into the connect screen `11` renders:

> **The platform reads the From, To, Cc, Subject and Date of every message that arrives while a mailbox is connected, and the body of only those involving an address a member wrote down as a lead's.**

Not saying that plainly would be exactly the failure this series exists to avoid.

**Label-scoped (strict).** The member applies a Gmail label to candidate correspondence, usually through a Gmail filter, and the platform passes `labelId` to `history.list` and never sees anything else — not even headers. Strictly stronger, and it costs a setup step and reliability, because people forget to label. *"We set up the filter"* is not a fact the platform can observe, and when a filter stops matching, the failure is silent.

**Both ship, address-scoped is the default, and the choice is on the consent screen with plain-language copy for each.** Strict mode is never buried in a settings sub-page: *UI defaults are a moral statement*, and a stronger option nobody can find is not an option. `11`'s `syncLabelId` is the column that carries it.

Hard exclusions in both modes, as a pure unit-tested helper over `labelIds`: `CHAT`, `DRAFT`, `SPAM`, `TRASH` are never ingested. `historyTypes=messageAdded` only; `labelAdded` and `messageDeleted` are named in *Open questions* and deferred.

The backfill path *can* use `q`, built by `build-lead-address-query.ts`:

```text
(from:{a@x} OR to:{a@x} OR cc:{a@x} OR from:{b@y} …) -in:chats -in:drafts after:<epoch>
```

chunked at `MAILBOX_ADDRESS_CHUNK_SIZE` addresses per call, because Gmail caps the number of search terms and the URL caps length.

---

## Pub/Sub push is a named upgrade, not a rewrite

Polling ships first because it needs no GCP infrastructure beyond the OAuth client `11` already registers. Push is better and is deliberately left schema-compatible.

**What changes:**

1. A Pub/Sub topic and push subscription in the deployment's GCP project, and `users.watch({ topicName, labelIds })` per connection.
2. **Two nullable columns on `member_mailbox_connection`** — `watchExpiresAt` and `watchAnchorHistoryId`. Nothing else in the schema moves: *the upgrade adds only nullable columns.* This is the schema-compatibility claim, and it is what makes the upgrade cheap.
3. A Hono route, `POST /api/webhooks/google`, in `server/routes/google-webhooks.ts`. The body is `{ message: { data: base64(JSON{ emailAddress, historyId }), messageId }, subscription }`. Pub/Sub's `messageId` is a real per-delivery identifier, so unlike a provider without one there is no need for `04`'s body-hash fallback. `webhook_provider` gains `google_pubsub`.
4. A daily `mailbox-renew-watches` cron with `singleton: { mode: "skip" }`, renewing any connection whose `watchExpiresAt` falls inside 48 hours. Google expires a watch after 7 days, and an expired watch fails silently.
5. The handler's entire job is to resolve the connection by `emailAddress` and send `mailbox/connection.sync`. **The notification carries no message content**, which is also why it needs no size handling.

**`04`'s `log-delivery.ts` does not fit unchanged, and that is the load-bearing sentence.** Its whole parameterization is *HMAC over the raw body with a shared secret, read from a named header with a prefix*. Pub/Sub authenticates with an **OIDC JWT** in `Authorization: Bearer`, signed by Google and verified against a rotating remote JWKS with an expected audience and service-account claim. That is asymmetric verification against a remote key set — a different **kind** of check, not a different header name. Two honest options: widen `log-delivery.ts` from secret-plus-prefix to a `verifyDelivery` **callback**, or write a second ingress. The recommendation is the callback, because what `04` actually factored out was the log-then-process shape rather than the HMAC. And the cost has to be named: JWKS verification needs `jose`, a package `04` explicitly rejected once for transitive-breakage risk. That is one more reason this is a separate, later PR.

**What does not change:** every table below, the history-cursor sync function, the matching, the dedup, every service, and every UI surface. Push changes *when* `mailbox/connection.sync` fires and nothing else.

**And the cron stays.** Google drops notifications, and a watch that silently expired is exactly the failure a poll catches — the same argument `09` makes for keeping the GitHub reconcile cron alongside the webhook. Keeping it is what makes the upgrade purely additive.

---

## Attaching a thread to a lead

### Matching by address is not attribution by email

Inferring a lead from an email address is unsound in this codebase, for three reasons specific to it: `emailVerified` is never set true by anything in the app; `auth-config.ts` sets `accountLinking: { allowDifferentEmails: true }`, because a developer's GitHub email routinely differs from their signup email; and `lead`'s unique index is `(pipelineId, candidateProfileId)`, not per-organization, so one address in one workspace can resolve to several leads. None of that changes here. The reconciliation matters more than the rule:

> Attribution by email is unsound when the address arrives from outside — typed by someone into a form, or read off a profile — and the platform infers a lead from it. **The inference is the unsound step, not the address.**
>
> `12` does not infer. It matches against `lead_email_address`, a table **a member writes**. The address is not evidence about who the candidate is; it is a statement by a member that *this address is this lead*. Matching against it is not attribution-by-email — it is attribution by the thing a human said. The three reasons stand untouched and none of them apply: `emailVerified` is still never set true by anything in the app, `accountLinking.allowDifferentEmails` is still true, and `lead`'s unique index is still `(pipelineId, candidateProfileId)`. Nothing in this PR reads `user.email`.

The corollary is a constraint, not a note: **the platform never seeds `lead_email_address` from `user.email` or from a candidate profile.** That is exactly the unsound inference, and doing it automatically would launder a guess into a member's statement. Three seeding paths, all human:

- typed on the lead page,
- offered at shortlist time, when a member creates a lead,
- captured when a member attaches an unmatched thread and ticks *"remember this address for this lead"* (`confirmed_from_thread`).

The one-time typing cost is real, and it is the price of the rule.

### The rule

Auto-link — `matchSource = auto_address`, `matchState = matched` — **only when exactly one lead in the organization has an address matching any thread participant**. Zero or two-or-more leaves `matchState = unmatched`, records an `unmatchedReason`, and sets `suggestedLeadId` to the most recently active candidate. The whole section rests on one sentence: **a wrong record is worse than a missing one.**

The per-pipeline problem, head-on: a member writes `ada@…` on lead X. The same candidate is lead Y in another pipeline, and the member has said nothing about Y, so only X links — correct, because only X was claimed. If the member later writes the address on Y too, new threads land `ambiguous_address` and the queue asks. It asks **once per thread, not once forever**, because the answer is stored on `email_thread_lead` rather than rewritten into the address book.

**The matcher is a pure function.** `src/lib/helpers/mailbox/resolve-thread-match.ts`, `(participants, leadAddressRows) → { leadIds, reason }`, unit-tested. That is what turns "suggest, never attribute" into a checkable property rather than an aspiration — the same argument `04` made for extracting `to-installation-status.ts`: logic written inside an activity cannot be unit-tested.

### The queue is a query, not a table

A separate unmatched-items table is the obvious pattern, and it is wrong here for three reasons:

- A queue table suits a **foreign fact about a stranger** the platform will mostly never attach, with a lifecycle of "resolve or purge". An unmatched thread is **the same object** as a matched one: it becomes matched when a member says so, and it keeps accumulating messages meanwhile.
- Moving it between tables on attach would mean copying every message row and rewriting its foreign keys. The only way a queue table avoids that is by holding a *pointer* to the thread, at which point it is a flag stored in the wrong place.
- **One thread can legitimately belong to more than one lead**, because `lead`'s unique index is per-pipeline. A scalar `email_thread.leadId` cannot say that.

So `matchState`, `unmatchedReason`, and `suggestedLeadId` live on the thread, and the queue is a filter over them. Attaching is one insert.

The strength worth naming: **under address-scoped fetching, "unmatched" means ambiguous, not unknown.** Every thread whose body was fetched already involves at least one address a member wrote down, so the residual queue is small and every item in it has a real candidate attached to it. That is a materially better story than a queue fed by every address the platform happened to see, and it is a direct consequence of making the query the boundary.

Everything else follows one rule: **threads are never silently dropped.** Dismissing sets `matchState = dismissed`, and **a new message on a dismissed thread is still stored but does not re-open the queue item** — otherwise a long thread nobody wants re-queues forever and the queue becomes unworkable.

**Adding an address is retroactive, and that is the feature.** `add-lead-email-address.ts` fires `mailbox/threads.rematch` for the organization, which re-evaluates unmatched threads *and* widens the `q`, so the next backfill for each connection picks up that address's recent mail inside the window. Typing an address should visibly populate the lead, not just change what happens next.

---

## Dedup across two members

Two members are on the same thread. Walk it concretely, because the concurrency is the whole design:

1. A's sync fetches `<CADx…@mail.gmail.com>` and inserts `email_thread` (keyed on the root `Message-ID`), `email_message`, and `email_message_source(A)`.
2. B's sync fetches the same message. The `email_message` insert is `onConflictDoNothing` on `(organizationId, messageIdHeader)`, the existing id is read back, and `email_message_source(B)` inserts. The `email_thread` insert is `onConflictDoNothing` on `(organizationId, rootMessageIdHeader)`.
3. Both runs may execute concurrently in different processes. The write is inside `database.transaction`, and **the unique indexes are the guarantee — not the read-then-write.**
4. `messageCount`, `firstMessageAt`, `lastMessageAt`, `lastMessageSnippet`, and `lastMessageFromName` are **recomputed by aggregate in the same transaction, never incremented.** An increment under concurrency is exactly the bug the unique index just prevented one line above.
5. Across workspaces, the same email is two rows, because every unique index is scoped to `organizationId`. Correct, and consistent with the README's rule that nothing travels between workspaces.

---

## Schema changes

### `lead_email_address`

```ts
export const leadEmailAddress = pgTable(
  "lead_email_address",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    leadId: text("lead_id").notNull().references(() => lead.id, { onDelete: "cascade" }),
    // Lowercased, display name stripped. Matching reads this column and nothing
    // else, so normalization happens once, on write.
    address: text("address").notNull(),
    source: leadEmailAddressSourceEnum("source").notNull(),
    addedByUserId: text("added_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("lead_email_address_lead_address_idx").on(table.leadId, table.address),
    // Deliberately NOT unique on (organizationId, address): lead is per-pipeline,
    // so one address can legitimately belong to two leads. That non-uniqueness is
    // what creates the ambiguous case, and indexing it away would hide it.
    index("lead_email_address_org_address_idx").on(table.organizationId, table.address),
  ],
);
```

### `email_thread`

```ts
export const emailThread = pgTable(
  "email_thread",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // RFC 5322 thread identity: the root Message-ID resolved from References or
    // In-Reply-To, or the starter's own. Gmail's threadId is per-mailbox and
    // cannot identify one conversation across two members' inboxes.
    rootMessageIdHeader: text("root_message_id_header").notNull(),
    subject: text("subject"),
    // Every address seen on any message, so the queue and the matcher never
    // re-walk the message rows.
    participants: jsonb("participants").$type<EmailParticipant[]>().notNull(),
    // Denormalized at ingest, recomputed by aggregate, never incremented. 13's
    // lead page summarises a thread from these columns and never reads a body.
    messageCount: integer("message_count").notNull().default(0),
    firstMessageAt: timestamp("first_message_at").notNull(),
    lastMessageAt: timestamp("last_message_at").notNull(),
    lastMessageSnippet: text("last_message_snippet"),
    lastMessageFromName: text("last_message_from_name"),
    matchState: emailThreadMatchStateEnum("match_state").notNull().default("unmatched"),
    unmatchedReason: emailUnmatchedReasonEnum("unmatched_reason"),
    // A suggestion, never an attribution: 10 settled that an email address may
    // rank but not decide, and this column is where that ruling lives.
    suggestedLeadId: text("suggested_lead_id").references(() => lead.id, { onDelete: "set null" }),
    dismissedAt: timestamp("dismissed_at"),
    dismissedByUserId: text("dismissed_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("email_thread_org_root_idx").on(table.organizationId, table.rootMessageIdHeader),
    index("email_thread_org_state_last_idx").on(table.organizationId, table.matchState, table.lastMessageAt),
  ],
);
```

**A known divergence, named rather than discovered.** RFC threading is stricter than Gmail's subject-based threading, so the platform will occasionally show two threads where Gmail shows one — usually when someone replies to a message whose `References` chain was stripped by an intermediary. That is visible and benign, and it is preferable to merging two unrelated conversations because they share a subject line.

### `email_message`

```ts
export const emailMessage = pgTable(
  "email_message",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    threadId: text("thread_id").notNull().references(() => emailThread.id, { onDelete: "cascade" }),
    // The sender's own identifier, identical in every mailbox that received it.
    // This is the cross-member dedup key; Gmail's message id is not.
    messageIdHeader: text("message_id_header").notNull(),
    inReplyToHeader: text("in_reply_to_header"),
    direction: emailMessageDirectionEnum("direction").notNull(),
    fromAddress: text("from_address").notNull(),
    fromName: text("from_name"),
    toAddresses: jsonb("to_addresses").$type<EmailParticipant[]>().notNull(),
    ccAddresses: jsonb("cc_addresses").$type<EmailParticipant[]>().notNull(),
    subject: text("subject"),
    snippet: text("snippet"),
    // Plain text is the mirror. HTML is kept only when the message carried no
    // text/plain part, and is never rendered — 13 links out to Gmail instead.
    bodyText: text("body_text"),
    bodyHtml: text("body_html"),
    bodyTruncated: boolean("body_truncated").notNull().default(false),
    // Metadata only. Bytes stay in the member's mailbox: an attachment is
    // unbounded, and copying one puts a candidate's CV in a second place.
    attachments: jsonb("attachments").$type<EmailAttachmentMeta[]>().notNull(),
    // The Date header, not Gmail's internalDate: internalDate is per-mailbox and
    // two members' copies would disagree on a row they share.
    sentAt: timestamp("sent_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("email_message_org_message_id_idx").on(table.organizationId, table.messageIdHeader),
    index("email_message_thread_sent_idx").on(table.threadId, table.sentAt),
  ],
);
```

The `sentAt` choice is the non-obvious one. The `Date` header is the sender's clock and can be wrong; `internalDate` is Google's and is not. But `internalDate` differs between two mailboxes that received the same message, and this is a row those two mailboxes share, so the field that has to agree wins. `internalDate` is kept on the source row, where it is per-mailbox by construction.

### `email_message_source`

```ts
export const emailMessageSource = pgTable(
  "email_message_source",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    messageId: text("message_id").notNull().references(() => emailMessage.id, { onDelete: "cascade" }),
    // Cascades from the connection, which cascades from the member: someone
    // leaving takes their provider ids with them and the workspace keeps the
    // correspondence. Disconnecting does not delete the connection row.
    connectionId: text("connection_id")
      .notNull()
      .references(() => memberMailboxConnection.id, { onDelete: "cascade" }),
    providerMessageId: text("provider_message_id").notNull(),
    // Gmail threads are per-mailbox: this is the id that builds a deep link
    // which works for THIS member, and 404s for anyone else.
    providerThreadId: text("provider_thread_id").notNull(),
    providerHistoryId: text("provider_history_id"),
    internalDate: timestamp("internal_date").notNull(),
    fetchedAt: timestamp("fetched_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("email_message_source_connection_message_idx").on(table.connectionId, table.providerMessageId),
    index("email_message_source_message_idx").on(table.messageId),
  ],
);
```

The strongest justification for this table is not dedup bookkeeping — it is the deep link. **"Open in Gmail" has to use the viewing member's own `providerThreadId`, because another member's thread id 404s for them.** Only this table can produce that. It is also the refcount behind `13`'s *"delete what only this mailbox saw"*.

### `email_thread_lead`

```ts
export const emailThreadLead = pgTable(
  "email_thread_lead",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    threadId: text("thread_id").notNull().references(() => emailThread.id, { onDelete: "cascade" }),
    leadId: text("lead_id").notNull().references(() => lead.id, { onDelete: "cascade" }),
    // auto_address is only ever written when the address resolves to exactly one
    // lead in the workspace. Anything else waits for a human.
    matchSource: emailMatchSourceEnum("match_source").notNull(),
    linkedByUserId: text("linked_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("email_thread_lead_thread_lead_idx").on(table.threadId, table.leadId),
    index("email_thread_lead_lead_idx").on(table.leadId),
  ],
);
```

### `email_thread_suppression`

A thread a member deleted must not be re-mirrored by the next tick, and the deleted thread's own row is gone, so the tombstone needs a home of its own.

`(organizationId, rootMessageIdHeader)` unique, plus `suppressedAt` and `suppressedByUserId`. **It holds no message content, no participants, and no addresses** — a `Message-ID` is an opaque token — so it carries no PII and is retained indefinitely. `13` writes to it, in the same transaction as its delete.

### Enums

Five, each declared twice per the repo rule (`pgEnum` in `schema.ts`, TS enum in `src/lib/enums/mailbox.ts`):

| Enum | Values |
|---|---|
| `lead_email_address_source` | `manual`, `confirmed_from_thread` |
| `email_message_direction` | `inbound`, `outbound` |
| `email_thread_match_state` | `unmatched`, `matched`, `dismissed` |
| `email_unmatched_reason` | `ambiguous_address`, `unknown_address`, `lead_deleted` — deliberately shaped like `cal_unmatched_reason` |
| `email_match_source` | `auto_address`, `manual` |

Direction has a wrinkle worth its comment: a message is `outbound` iff its `From` matches **any** `member_mailbox_connection.emailAddress` in the organization, **including `disconnected` ones**. That is another reason `11` never deletes a connection row — deleting one would silently reclassify history.

### Bodies live in Postgres, not Supabase Storage

Three arguments:

- The series already stores multi-KB prose in Postgres — `lead_note.body`, briefs, parsed resumes — and Postgres TOASTs and compresses `text` out of line, so a long thread costs a pointer in the row.
- Storage would turn `loadLeadDetail`'s single read into N signed-URL fetches, breaking the one-read lead page `13` depends on.
- It fragments deletion. A cascade from `organization` removes rows and orphans objects, so `09`'s deletion table would need a storage sweeper **for the most sensitive data in the system**. "Deleting the row deletes the data" is worth a great deal here.

Capped at `MAILBOX_BODY_MAX_CHARS`, with `bodyTruncated` set rather than silently trimmed.

### Attachments are metadata on the message, not a sixth entity

Nothing queries across attachments, and they are always read with their message — the same reasoning `04` used for keeping `grantedPermissions` as `jsonb`. The bytes are rejected because they are unbounded and because copying a CV puts it in a second place the platform has to defend, beside the consented one in `resume`. *"Save this attachment to the lead"* is named as a later explicit member action, never an automatic bulk copy.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`.

---

## Workers

**The activity boundary is the interesting part.** `fetch-history-page` returns **message ids only**. `fetch-and-persist-messages` fetches *and writes* in one activity and returns counts. It is one activity deliberately: **the thing between the fetch and the write must never become a step output**, because a step returning message bodies would blow Inngest's 4 MiB run cap outright. This is a direct descendant of `04`'s rule that a step carries routing facts, never the payload.

```text
workers/workflows/mailbox/
  schedule-mailbox-sync.ts       cron, singleton skip, fan-out by sendEvent, returns a count
  sync-mailbox-connection.ts     concurrency key = connectionId; history | backfill; continuation
  rematch-threads.ts             triggered when a lead's address book changes
workers/activities/mailbox/
  to-inngest-error.ts            list-syncable-connections.ts   fetch-history-page.ts
  fetch-and-persist-messages.ts  run-backfill-page.ts           advance-cursor.ts
  mark-connection-status.ts      rematch-unmatched-threads.ts
```

Events in `src/lib/constants/inngest-events.ts`: `INNGEST_EVENT_MAILBOX_CONNECTION_SYNC = "mailbox/connection.sync"` and `INNGEST_EVENT_MAILBOX_THREADS_REMATCH = "mailbox/threads.rematch"`. Payload schemas in `src/lib/schemas.ts`, wired into `InngestEvents` in `workers/workflows/inngest-client.ts`, functions registered in `workers/workflows/functions.ts`.

---

## Services

`src/server/services/mailbox/`:

| Service | Notes |
|---|---|
| `ingest-thread.ts` | **The core.** Resolve the root `Message-ID`, upsert the thread, upsert the message, insert the source, recompute the aggregates, run the matcher. One code path for cron sync, backfill, and the future push, so they cannot drift. |
| `attach-thread-to-lead.ts`, `detach-thread-from-lead.ts` | Insert or delete one `email_thread_lead` row. Detaching the last link returns the thread to `unmatched`. |
| `dismiss-thread.ts` | `matchState = dismissed`. A later message does not undo it. |
| `list-unmatched-threads.ts` | The queue. Grouped, newest first, with the suggestion. |
| `list-lead-threads.ts`, `load-thread.ts` | Reads `13` builds on. |
| `advance-mailbox-cursor.ts` | The **single writer** of `historyId` and `lastSyncedAt`. |
| `list-syncable-connections.ts` | `status = active`, ordered by `lastSyncedAt` — the scheduler's one query. |
| `purge-old-messages.ts` | The retention job. `13` owns the policy and the number; this ships the mechanism. |
| `helpers.ts` | `readLeadThreadSummaries`, batched, for `loadLeadDetail`. |

`src/server/services/leads/` gains `add-lead-email-address.ts` (which fires `mailbox/threads.rematch`), `remove-lead-email-address.ts`, and `list-lead-email-addresses.ts`.

### Pure helpers, each unit-tested

This is where the Vitest budget goes, and it is deliberate: everything that could be a subtle parsing bug is a pure function in `src/lib/helpers/mailbox/` rather than a branch inside an activity.

`parse-message-headers.ts` · `parse-address-list.ts` · `resolve-root-message-id.ts` · `decode-message-body.ts` · `strip-quoted-reply.ts` · `to-message-direction.ts` · `build-lead-address-query.ts` · `is-ingestable-message.ts` · `resolve-thread-match.ts` · `build-gmail-thread-url.ts`

**No MIME package is needed, and the reason is specific.** `messages.get?format=full` already returns a *parsed* MIME tree — `payload.parts`, `mimeType`, base64url `body.data` — so there is nothing to parse at the transport level. The only header that needs real parsing is the address list, and that is one well-tested pure function rather than a MIME parser. `postal-mime` is named here as the fallback if those tests get ugly. This is the one place in the series where "prefer an established package" genuinely pulls the other way, so it is met explicitly rather than ignored.

---

## UI

`12` ships only the matching surface. `13` owns rendering.

```text
src/app/org/[orgSlug]/
├── correspondence/
│   ├── page.tsx                                     thin shell; 13 adds the thread list
│   └── components/
│       ├── unmatched-thread-queue.tsx               grouped, newest first, with the suggestion
│       └── attach-thread-dialog.tsx                 pick a lead; optionally remember the address
└── leads/[leadId]/components/
    └── lead-email-addresses.tsx                     the address book a member writes
```

The page is `/org/[orgSlug]/correspondence` and **not** `/inbox`; `13` argues the naming. The queue needs a home a member actually visits, which is why it is not in settings: a queue in settings is a queue nobody works.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | six tables, five enums |
| `src/server/db/types.ts` | six row types |
| `src/lib/enums/mailbox.ts` | extended — `MailboxSyncMode`, `EmailThreadMatchState`, `EmailMessageDirection`, `EmailUnmatchedReason`, `EmailMatchSource`, `LeadEmailAddressSource` |
| `src/lib/errors/mailbox.ts` | extended — `EmailThreadNotFoundError`, `EmailThreadAlreadyLinkedError`, `LeadEmailAddressExistsError` |
| `src/lib/types/email.ts` | **new** — `EmailParticipant`, `EmailAttachmentMeta`, `EmailThreadSummary`, `EmailThreadView`, `EmailMessageView` |
| `src/lib/types/leads.ts` | `LeadTimelineEntryKind.EmailThread` and `LeadEmailThreadEntry` join the union |
| `src/lib/constants/mailbox.ts` | extended — cadence, page size, threads per run, backfill window, body cap, address chunk size, retention days |
| `src/lib/constants/inngest-events.ts` | two events |
| `src/lib/schemas.ts` | the two event payloads, the Gmail message and history envelopes, the address-book schemas |
| `src/lib/helpers/mailbox/*.ts` | **new** — ten pure helpers |
| `src/lib/helpers/leads/build-lead-timeline.ts` | a `threads` input and `toEmailThreadEntry` |
| `src/server/services/mailbox/*.ts` | **new** |
| `src/server/services/leads/{add,remove,list}-lead-email-address*.ts` | **new** |
| `src/server/services/leads/load-lead-detail.ts` | one more entry in the existing `Promise.all` |
| `workers/workflows/mailbox/*.ts`, `workers/activities/mailbox/*.ts` | **new**; registered in `functions.ts` |
| `src/app/org/[orgSlug]/correspondence/` | **new** — shell and the unmatched queue |
| `src/app/org/[orgSlug]/leads/[leadId]/components/lead-email-addresses.tsx` | **new** |
| `src/app/org/[orgSlug]/actions.ts` | attach, detach, dismiss, add and remove address |
| `src/lib/enums/routes.ts` | `Correspondence` |
| `tests/unit/mailbox/*.test.ts` | **new** — one file per pure helper |

---

## Budget

No new packages and no new environment variables. `11` registered the OAuth client and shipped the client wrapper; this PR adds endpoints to it, not dependencies. Constants — the five-minute cadence, `MAILBOX_MAX_THREADS_PER_RUN`, `MAILBOX_BACKFILL_WINDOW_DAYS`, `MAILBOX_BODY_MAX_CHARS`, `MAILBOX_ADDRESS_CHUNK_SIZE`, `MAILBOX_RETENTION_DAYS` — live in `src/lib/constants/mailbox.ts`.

---

## What the candidate is not told

The README's open question — *does a candidate learn they are a lead?* — is sharpest here, and burying it would be dishonest. After this PR the platform stores a candidate's own words, searchable, readable by every member of a workspace, and retained past the point where the member who received them deletes their own copy.

The argument for it: mirroring mail a member already received, which the candidate wrote *to* that member, is categorically different from surveillance. Nothing is intercepted, nothing is obtained that the recipient did not already hold, and correspondence with a company's recruiter is correspondence with the company.

The argument against, recorded rather than answered: the aggregate is not nothing. A mailbox is one person's memory; a searchable workspace-wide archive is an institution's. **The person whose expectations widen is the member, not the candidate** — which is why the price is paid on the member's side, in `11`'s connect-time disclosure and the scope of the query above. `13`'s retention section settles the rest. A doc that implied this was uncomplicated would be worse than one that says it is not.

---

## Key decisions

**The query is the boundary, not the filter.** Everything else in the privacy story follows from it, including the choice of `gmail.readonly` over `gmail.metadata` in `11`.

**Two functions: a scheduler and a per-connection worker.** `09`'s fan-out shape does not survive being made per-tenant.

**The cursor advances last, and uniqueness is the correctness guarantee.** At-least-once plus a unique index, never a read-then-write.

**Thread identity is the RFC 5322 root `Message-ID`, not Gmail's `threadId`.** Gmail's is per-mailbox, and this is a cross-mailbox object.

**`sentAt` is the `Date` header.** The field two mailboxes share has to be the field they agree on.

**Matching reads a table a member wrote.** That is what makes it matching rather than attribution-by-email, and it is why nothing is ever seeded from `user.email`.

**Exactly one match auto-links; anything else waits for a human.** A wrong record is worse than a missing one.

**The fetch and the write are one activity.** The bodies must never become a step output.

**Pub/Sub is designed for and not built.** Two nullable columns and a route; the schema does not move.

---

## Rejected alternatives

- **Polling the whole mailbox and filtering in memory.** The bytes have already crossed the wire.
- **A separate unmatched-queue table.** An unmatched thread is the same object as a matched one, and attaching would mean copying every message.
- **A scalar `email_thread.leadId`.** Cannot express one conversation with a candidate who is a lead in two pipelines.
- **Seeding `lead_email_address` from the candidate profile.** Exactly the unsound inference, with a member's name on it.
- **Storing bodies in Supabase Storage.** Breaks the single read and fragments deletion for the most sensitive data in the system.
- **Downloading attachments.** Unbounded, and a second copy of a résumé the platform must then defend.
- **Rendering the HTML part.** A permanent XSS surface and a sanitiser dependency; `13` links out to Gmail instead.
- **One Inngest function switching on sync mode.** The concurrency key has to be the connection, and a cron-triggered function cannot carry one.

---

## Verification

1. `bun run check` passes; `db:generate` emits **six tables and five enums**.
2. With no `lead_email_address` rows anywhere, connect a mailbox and run a tick. Confirm **zero** `format=full` requests — the platform read headers and nothing else — and zero `email_message` rows.
3. Add an address to a lead; send a message to it; confirm one thread, one message, `matchState = matched`, `matchSource = auto_address`, and that an unrelated email received in the same window has **no row at all**.
4. Add the same address to a second lead in a second pipeline; send another message; confirm the new thread is `unmatched` with `ambiguous_address` and a suggestion, and that the **earlier link is untouched**.
5. Attach the ambiguous thread by hand with "remember this address" ticked; confirm one `email_thread_lead` row with `matchSource = manual` and one `lead_email_address` row with `confirmed_from_thread`.
6. Dismiss a thread; send another message to it; confirm the message is stored and the thread does **not** re-enter the queue.
7. Connect a second member who was CC'd on the same thread. Confirm exactly one `email_message` per `Message-ID`, two `email_message_source` rows, and that each member's *Open in Gmail* link opens **their own** thread.
8. Run two connections' syncs concurrently against the same thread; confirm no duplicate rows and that `messageCount` equals the actual number of messages, not double it.
9. Set a connection's `historyId` to a value a month old; run a tick. Confirm the 404 is handled by a bounded backfill, that it reads nothing older than `syncedFromAt`, and that the stored cursor is the one read **before** the backfill, not after.
10. Kill the worker mid-page and let the next tick run; confirm no duplicates and no skipped messages.
11. Switch a connection to label-scoped mode; send a message to a known lead address **without** the label; confirm it is not read at all — no headers, no row.
12. Add an address to a lead that already has old correspondence; confirm the rematch event fires, the unmatched threads re-evaluate, and the next backfill picks up recent mail for that address inside the window.
13. Delete a lead; confirm `lead_email_address` and `email_thread_lead` cascade and the thread returns to the queue with `lead_deleted`.
14. Disconnect a mailbox; confirm existing threads still render, no further sync runs, and a message from that member still classifies as `outbound`.
15. Run the purge past `MAILBOX_RETENTION_DAYS`; confirm unmatched threads and their messages and sources are gone and matched threads are untouched.

---

## Open questions

- **The `messageDeleted` history type.** The lean is yes: a member deleting a message from their own mailbox should un-mirror it where no other mailbox saw it, and it is cheap because the source rows already refcount. Deferred only because it interacts with `13`'s suppression rules.
- **A per-address suppression list.** A member's mailbox contains correspondence with a candidate that is genuinely personal. Right now the only escape is label-scoped mode or not writing the address down.
- **The retention default.** `13` sets it. The tension: unmatched threads holding an address for someone who may never be a lead argues for thirty days, and a hiring record argues for the life of the workspace.
- **HTML rendering with remote-image blocking.** Would need a sanitiser package and a proxy. Deferred; `13` links out.
- **"Save this attachment to the lead".** An explicit, per-attachment member action, which is a different consent story from bulk copying.
- **`text/calendar` parts.** A calendar invite inside a thread says when the lead is meeting the workspace, and the platform keeps no meeting record to attach it to. Named here, not built.
- **May an owner read a thread sourced from another member's mailbox?** Yes in this design, because the thread belongs to the workspace. The tension is real and is `13`'s to argue.
