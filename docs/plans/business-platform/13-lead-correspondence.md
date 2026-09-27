# 13 — Lead correspondence

## Goal

The email a workspace has exchanged with a candidate shows up where the rest of the relationship already lives: on the lead's timeline, readable in full, alongside the stage moves. A workspace-wide surface answers the question no lead page can — *which candidates has nobody replied to.*

`12` mirrored the mail. This is where a person reads it, and where the platform states what it keeps, for how long, and who can see it.

## Depends on

`12-mailbox-sync-and-correspondence.md`. Nothing depends on this.

---

## What a mirrored thread is

Four properties, each with the failure mode it accepts:

- **A copy, not a window.** No page load ever calls Google. The failure mode is staleness, bounded by `12`'s five-minute cron; the compensation is that a revoked token blanks nothing — a thread mirrored in March still reads in September.
- **Owned by the organization, not by the member whose mailbox it came from.** Two members on one thread produce one row and one timeline entry, with both names on the reader's source line.
- **Attached to zero, one, or several leads.** `lead`'s unique index is per-pipeline, so a candidate in two pipelines is two leads and one conversation. The reader is reached through a lead, and the same thread can be reached through the other one.
- **Read-only in both directions.** The affordances are *Open in Gmail*, *Unlink*, and *Delete*. There is no reply, no forward, and no draft, because `11` never requested a scope that could send one.

**Plain text only.** `12` stores the `text/plain` part; the reader renders it preformatted with quoted history collapsed — the same choice `05` made for Markdown briefs, for the same reason. Sanitising stranger-authored HTML needs a package and is a permanent XSS surface, and *Open in Gmail* is one click away for the rare message that needs its formatting.

---

## Who this makes the conversation visible to

The series' precedent is that a candidate learns they are a lead only when something requires their participation: **an assessment is the first thing a candidate can see**, because issuing one makes the lead visible to them — they have to accept it. The naive analogue would be that mirroring a thread makes the lead visible too. **This doc rejects that**, and the reasoning is the part worth keeping.

**The candidate already has this email.** Same words, same timestamps, same participants, sitting in their own Sent or Inbox. The rule is *need*, not *existence*: the candidate is told about an assessment because they cannot complete one they do not know about. Correspondence fails that test completely — they were a party to it.

**So name what actually changes, because something does.** Two things, and only one of them is serious.

*Retention.* A workspace now holds a durable copy outside anyone's mailbox. Real, but weak: a recruiter's mailbox at a company was already a company record, and mail retention policies already assume it.

*Audience.* **A member who was never a To, Cc, or Bcc can now read every word.** That is the change the mirror makes, and it is the one that has to be justified.

**The justification, and the loss recorded next to it.** Correspondence with a company's recruiter *is* correspondence with the company; every real ATS does this; and the alternative is that the record dies in one person's mailbox when they leave, which is the problem `12` exists to solve. That is a good argument. It is not a complete one — *"everyone already does it"* is not consent, and the person whose expectations widen is **the member**, not the candidate. So the price is paid on the member's side, in three places:

1. **Scope bounded by participation.** `12` stores a thread only where the connecting member and a lead's claimed address are both parties. A mailbox is not a corpus the workspace may search.
2. **A one-sentence disclosure at connect time**, shipped by `11`: *"Threads with candidates in this workspace become readable by everyone in it."* Modelled on `06`'s disclosure versioning, but member-facing — a first for the series, because every other disclosure in it is addressed to a candidate.
3. **A per-thread delete**, for owners and admins, described below.

**The asymmetry the cascade cannot fix.** A candidate deleting their account cascades the mirrored thread away. The member's Gmail copy survives, because it was always theirs. **The cascade is a copy-deletion guarantee, not an erasure guarantee**, and no UI copy in `11`, `12`, or `13` may imply otherwise. This is the first place in the series where the cascade's promise is visibly narrower than it sounds, and the README's schema-overview paragraph is amended to say so.

### The rejected version of transparency

A candidate-facing page — *"Acme holds 4 email threads with you"* — is the instinctive answer and it is wrong twice. It breaks the series' rule that a candidate learns they are a lead only when their participation is required. And it is **probe-able**: email a recruiter, watch the counter, learn whether that company keeps you as a lead. The honest version of the same instinct is a workspace data export, which is `09`'s open question, not a page.

### The named reversal

If the visibility argument is later rejected — if a thread should be readable only by members who were parties to it — the change is **one allowlisted service and one route gate**, and no schema. `load-email-thread.ts` grows a predicate joining through `email_message_source` to the reader's own connection, and the workspace-wide list filters the same way. Nothing about ingestion, dedup, or matching moves. The reversal is cheap on purpose.

---

## Schema changes

**None.** This PR ships no tables, no columns, and no `pgEnum` — the second doc in the series after `09` to ship none, and verification step 1 checks it.

The only addition is a TS-only enum member, because `LeadTimelineEntryKind` is not DB-backed:

```ts
EmailThread = "email_thread",
```

> There is no `schema.ts` edit here, so there is nothing to generate. A non-empty `db:generate` diff on this PR means something leaked in from `12`.

### What this PR requires of `12`'s schema

These are `13`'s constraints on `12`, written as checkable facts rather than expectations, because `12` merges first:

| Column or index | Owned by | Why `13` needs it |
|---|---|---|
| `email_thread.subject`, `messageCount`, `firstMessageAt`, `lastMessageAt`, `lastMessageSnippet`, `lastMessageFromName` | `12` | The lead page summarises a thread from these and never touches `email_message`. |
| `email_thread_lead` with an index on `leadId` | `12` | Threads for one lead, newest first, in one join. A scalar `leadId` could not express a candidate who is a lead in two pipelines. |
| `email_thread_lead.leadId` `onDelete: "cascade"` | `12` | Not `set null`: deleting a lead must not strand a candidate's thread in the queue forever. It returns to the queue with `lead_deleted` and is purged on schedule. |
| `email_thread_org_state_last_idx` | `12` | The workspace list and the unmatched queue are both one predicate on one table. |
| `email_message_source` | `12` | The refcount behind "delete what only this mailbox saw", and the only source of a Gmail deep link that works for the reader rather than for whoever mirrored it. |
| `email_thread_suppression` | `12` | So a deleted thread is not resurrected by the next cron tick. |

---

## Services

`src/server/services/correspondence/`:

| Service | Notes |
|---|---|
| `helpers.ts` | `readLeadThreadSummaries` and `attachThreadParticipants`. Helpers rather than services: a service that only forwards to a batched read is a wrapper, which the repo rule forbids. Two batched reads, keyed on the lead's thread ids; never one read per thread. |
| `load-email-thread.ts` | The reader's single read. Asserts membership, the thread's `organizationId`, **and** that an `email_thread_lead` row exists for the lead in the URL — so a valid thread id under the wrong lead 404s exactly as a lead under the wrong workspace does. |
| `list-organization-threads.ts` | Across pipelines, off `email_thread.organizationId` — one predicate on one table, never a join back through `lead` and `pipeline`. Paginated by `lastMessageAt`. |
| `unlink-thread-from-lead.ts` | Deletes the `email_thread_lead` row; when it was the last one the thread returns to `12`'s queue. Any member may do it — a wrong match is a mistake anyone can see and nobody needs a manager to fix. |
| `delete-email-thread.ts` | Owner and admin only. Thread, messages, and sources in one transaction, **plus the `email_thread_suppression` row in the same transaction**, so the next sync does not resurrect it. |

Explicitly absent: ingestion, which is `12`'s, and reply, forward, or send of any kind, which is nobody's.

---

## The single read stays one read

`loadLeadDetail` grows by **exactly one entry in the existing `Promise.all`**, and `LeadDetail` grows **no field**. Threads enter the page through `buildLeadTimeline`, which today builds from `{ transitions }` alone; a thread is one more input to it, not a field of its own on `LeadDetail`.

Deliberately not loaded: **message bodies**. A twenty-message thread with quoted history is 60–200 KB, and `LeadDetail` is serialised into the RSC payload of every lead page open. Summaries only, capped at `LEAD_THREAD_SUMMARY_LIMIT` most-recent threads. Stage transitions are not capped and do not need to be, because a move is a scarce human act and a thread is not.

And the reason it is one read rather than two: **nothing on the lead page needs to know whether a mailbox is connected.** Zero threads means zero timeline entries and zero chrome — no card, no empty state, no *"Connect Gmail to see email"* on a working surface. UI defaults are a moral statement, and this is what keeps a workspace that never connects a mailbox a first-class user of its own lead page.

---

## The timeline

**Threads join the timeline; they do not get a card of their own.** The timeline is the list of stage and status moves, and an email is often the reason the move underneath it happened, so it belongs in that list rather than beside it. The lead page gains no new Card.

Recorded loss: forty stage moves bury two threads. Mitigated by the newest-first sort the timeline already uses, and by an *All email* link in the Timeline heading — rendered only when the lead has at least one thread, per the zero-chrome rule above.

**A thread is one entry; a message is not.** Both sides are real. Message-per-entry is the honest chronology, and a fourteen-message thread would bury three months of hiring history under one afternoon of scheduling. The timeline is a history of the *process*, not of the mailbox, so an entry carries the whole thread — participants, count, span — rather than one row per message. The loss: one entry has one `occurredAt`, so a six-week thread appears to have happened at its last message. Mitigated by carrying both `firstMessageAt` and `lastMessageAt` and rendering `12 messages · 3 Feb – 17 Mar`.

**The genuinely new thing: a thread is live.** A new message re-dates an existing entry and moves it up the list. **This is the first time the timeline is not append-only.** It is correct — the most useful row is the one you are about to act on, and a thread with a fresh reply is exactly that — but it is said out loud here rather than discovered by someone watching an entry move.

New view types in `src/lib/types/correspondence.ts`: `EmailParticipantSummary` and `LeadEmailThreadSummary`, the latter carrying `isAwaitingReply` (the last message is inbound), `mirroredFromNames` (whose mailboxes saw it), and `isSyncing` (false once every source connection is disconnected). `LeadEmailThreadEntry` joins the `LeadTimelineEntry` union in `src/lib/types/leads.ts`. `buildLeadTimeline` gains a `threads` input and one `toEmailThreadEntry` helper, and uses the same sort — no sort-priority rule, no special case.

---

## UI

**Rejected: a right-column "Correspondence" Card.** It duplicates the timeline, and roughly 380 px makes a fine list and a terrible reader.

**Chosen: a reader route nested under the lead**, `/org/[orgSlug]/leads/[leadId]/threads/[threadId]`. Four reasons, and each is load-bearing: it is pasteable into Slack, which is `01`'s rule that state a colleague needs lives in the URL; bodies are the one thing the single read refuses to load, and a route is where the second read naturally lives; full width renders quoted plain text at a readable measure; and a thread under the wrong lead 404s with the same page as a lead under the wrong workspace, so an id cannot be used to probe.

**Chosen, and named carefully: `/org/[orgSlug]/correspondence`, not `/inbox`.** It exists for exactly two things. `12`'s unmatched queue needs a home a member actually visits, because a queue in settings is a queue nobody works. And *"which candidates has nobody replied to"* is a real question no lead page can answer. There is no compose, no unread badge, and no triage. **Inbox is a promise this feature does not keep.**

```text
src/app/org/[orgSlug]/
├── correspondence/
│   ├── page.tsx                                thin shell; params only
│   └── components/
│       ├── correspondence-panel.tsx            requireWorkspace, one read, two sections
│       ├── unmatched-thread-queue.tsx          12's queue, grouped, with the suggested lead
│       ├── workspace-thread-list.tsx           across pipelines, newest first, paginated
│       ├── workspace-thread-row.tsx            subject · candidate · pipeline · when
│       └── mailbox-empty-state.tsx             "no mailbox connected" → Settings
└── leads/[leadId]/
    ├── components/
    │   ├── email-thread-card.tsx               the timeline entry; links, never expands
    │   └── lead-timeline.tsx                   one more branch on kind
    └── threads/[threadId]/
        ├── page.tsx
        └── components/
            ├── thread-reader-panel.tsx         gates, one read, rail + reader
            ├── thread-rail.tsx                 this lead's other threads
            ├── thread-header.tsx               subject, participants, span, mirrored-from
            ├── email-message-list.tsx          oldest first
            ├── email-message.tsx               quoted history collapsed
            ├── email-attachment-chips.tsx      name, type, size — inert, never a download
            └── thread-actions.tsx              Open in Gmail · Unlink · Delete (admin)
```

`AppRoute.Correspondence` joins the workspace navigation. `mailbox-empty-state.tsx` lives on this page and nowhere else — it is the one surface whose entire purpose is correspondence, so an empty state there is information rather than an upsell.

**Candidate side: nothing.** `src/app/dashboard/` is untouched, and that is the doc's own tripwire: a diff on this PR that touches it means the visibility argument was quietly overturned somewhere.

---

## Retention and deletion

`09` does not depend on `12`, so the table is restated whole here rather than referenced.

| Data | Owner in spirit | On candidate account deletion | On workspace deletion | Retention |
|---|---|---|---|---|
| `email_thread`, `email_message` attached to a lead | The workspace, about the candidate | Cascade (`lead` → `candidate_profile`) | Cascade | Until either deletion |
| `email_thread` with no lead link | The platform | Not linked — see below | Cascade | **30 days, and the purge is mandatory rather than optional** — these rows hold an address for someone who may never be a lead, and so do not cascade from `candidate_profile` |
| `email_message_source` | The platform | Cascade from the message | Cascade | With its message |
| Attachment metadata | The workspace | Cascade with the message | Cascade | With its message; the bytes were never copied |
| `email_thread_suppression` | The platform | Not linked; holds no PII | Cascade | Indefinite |
| `member_mailbox_connection` | The member | Cascade from `user` | Cascade | Until disconnect or removal |
| The member's own mailbox | The member | Untouched | Untouched | Google's, and theirs |

**Attachments are catalogued, never downloaded.** Copying them would put a second copy of a résumé beside the consented one in `resume`, under a different deletion path, plus unbounded storage growth for files the platform never reads. The accepted failure mode, named: a thread whose substance is a PDF renders as a covering note and a chip. *Open in Gmail* is the answer, and it is the honest one.

**Disconnecting keeps what it already mirrored.** All three options were argued. *Delete everything* is a data-loss trap — a member re-consenting under a different Google account would destroy the workspace's record on the way. *Keep silently* is a consent problem: the member's mail stays readable by colleagues with no moment where they were asked. **Chosen: keep, mark, and offer.** Sync stops, the threads freeze and keep rendering, the reader says *"No longer syncing"*, and the disconnect dialog carries a **"delete what only this mailbox saw"** checkbox, defaulted off, which deletes exactly those threads whose `email_message_source` refcount falls to zero. That converts a policy argument into the member's own choice, which is where it belongs.

**Removing a member revokes the connection immediately, and keeps the threads.** There is no precedent for this in the series: every other actor field is a `set null`, because the record outlives the person who wrote it. Here the departing person is the *source of the grant*, not the author of a note, so `11`'s connection cascades from `member` rather than from `user` alone. The sharp edge, stated rather than discovered: a re-added member must reconnect, and if theirs was the only mailbox that saw a thread, the workspace keeps a conversation that nobody in it can still find in Gmail.

**Candidate account deletion, and the leak it opens.** After the account is gone, the next sync tick sees a new message on that thread, finds no `candidate_profile` to match, and files it **unmatched** — holding the deleted candidate's address for up to thirty days. It is bounded by the mandatory purge, and it is not specific to mail: any later ingestion that holds a stranger's address before a member attaches it opens the same gap. That makes it a series problem rather than a doc problem, and **it should be settled once in `09` with a tombstone the matcher consults** rather than patched per feature.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | **untouched** — see the note in *Schema changes* |
| `src/lib/enums/leads.ts` | `LeadTimelineEntryKind.EmailThread` |
| `src/lib/types/correspondence.ts` | **new** — `EmailParticipantSummary`, `LeadEmailThreadSummary`, `EmailThreadDetail` |
| `src/lib/types/leads.ts` | `LeadEmailThreadEntry` joins the union |
| `src/lib/constants/correspondence.ts` | **new** — `LEAD_THREAD_SUMMARY_LIMIT`, page size, the collapsed-quote threshold |
| `src/lib/helpers/leads/build-lead-timeline.ts` | a `threads` input and `toEmailThreadEntry` |
| `src/server/services/correspondence/*.ts` | **new** |
| `src/server/services/leads/load-lead-detail.ts` | one more entry in the existing `Promise.all` |
| `src/app/org/[orgSlug]/correspondence/components/*` | **new** — panel, workspace list, empty state (`12` shipped the shell and the queue) |
| `src/app/org/[orgSlug]/leads/[leadId]/threads/[threadId]/` | **new** — the reader |
| `src/app/org/[orgSlug]/leads/[leadId]/components/email-thread-card.tsx` | **new** |
| `src/app/org/[orgSlug]/leads/[leadId]/components/lead-timeline.tsx` | one more branch on `kind` |
| `src/app/org/[orgSlug]/actions.ts` | `unlinkThreadFromLead`, `deleteEmailThread` |
| `src/lib/enums/routes.ts` | `Correspondence` |
| `src/app/dashboard/**` | **untouched, deliberately** — the tripwire for the visibility argument |
| `tests/unit/leads/build-lead-timeline.test.ts` | thread entries, dating, and re-dating |

---

## Budget

No new packages, no new environment variables, and no schema. The reader renders preformatted text; quoted-history collapsing is `12`'s `strip-quoted-reply.ts`, and the Gmail deep link is `12`'s `build-gmail-thread-url.ts`, both pure and both already tested.

---

## Key decisions

**The candidate gets no correspondence surface.** They were a party to every message and already hold it. The series' rule is need, not existence.

**The change this feature makes is audience, not retention**, and the price for it is paid on the member's side — bounded scope, a connect-time disclosure, and a per-thread delete.

**The cascade is a copy-deletion guarantee, not an erasure guarantee**, and no copy anywhere in `11`–`13` may imply otherwise.

**Threads join the timeline rather than getting a Card.** An email is often the reason a lead moved, so it sits beside the move.

**A thread is one entry, and it re-dates as it grows.** The first non-append-only behaviour in the timeline, chosen deliberately.

**The lead page stays one read, and ships no bodies.** Summaries capped at `LEAD_THREAD_SUMMARY_LIMIT`; the reader route does the second read.

**Zero threads means zero chrome.** A workspace with no connected mailbox sees the lead page `02` shipped.

**The route is `/correspondence`, not `/inbox`.** Naming a surface after a promise it does not keep is how a feature acquires expectations it cannot meet.

---

## Rejected alternatives

- **A candidate-facing "threads a company holds with you" page.** Probe-able, and it breaks the rule that participation is what makes a lead visible.
- **A right-column Correspondence Card on the lead page.** Duplicates the timeline; too narrow to read in.
- **One timeline entry per message.** Buries the hiring process under one afternoon of scheduling.
- **Rendering the HTML part.** A sanitiser dependency and a permanent XSS surface for stranger-authored markup.
- **Loading bodies into `LeadDetail`.** Hundreds of kilobytes in the RSC payload of every lead page open.
- **Deleting everything a mailbox mirrored on disconnect.** A data-loss trap dressed as a privacy feature.
- **Restricting reads to thread participants by default.** Argued above and rejected; the reversal is one predicate and no schema, and it is written down so it stays that cheap.

---

## Verification

1. `bun run check` passes; **`db:generate` emits an empty diff.** This PR ships no schema.
2. A lead with three mirrored threads shows three timeline entries interleaved by `lastMessageAt` with the stage and status moves, each rendering `N messages · <span>`.
3. Send a new message on the oldest thread; confirm its entry **re-dates and moves to the top**, and that no second entry appears.
4. Open a lead page and inspect the RSC payload: confirm it carries thread summaries and **no message bodies** — check the network payload, not just the render.
5. A lead with twenty-five threads ships exactly `LEAD_THREAD_SUMMARY_LIMIT` summaries, and the *All email* link is present. A lead with none shows **no** email chrome anywhere on the page.
6. Open the reader; confirm messages oldest-first, quoted history collapsed, attachments as inert chips, and that *Open in Gmail* opens **the signed-in member's own** thread.
7. Request a thread id from another workspace, and a valid thread id under the wrong lead. Confirm both 404 with the same page.
8. Sign in as the candidate; confirm nothing about correspondence appears anywhere. Confirm `git diff main...HEAD` touches no file under `src/app/dashboard/`.
9. Two members mirrored the same thread: confirm one entry, one row, and both names on the reader's mirrored-from line.
10. Unlink a thread from a lead; confirm it leaves the timeline, appears in `12`'s queue, and re-attaches cleanly to the same or another lead.
11. As a `member` rather than an `owner`, attempt a delete; confirm it is refused. As an owner, delete; confirm thread, messages, and sources are gone in one transaction and a suppression row exists.
12. Run a **full resync** after that delete; confirm the thread is **not** resurrected.
13. Disconnect a mailbox **without** the checkbox: confirm threads still render and the reader says *"No longer syncing"*. Disconnect another **with** it: confirm only the threads no other connection sourced are deleted.
14. Remove a member from the workspace; confirm the connection row is gone, the grant is revoked at Google, and their mirrored threads still render.
15. Delete a candidate who is a lead in two workspaces; confirm the threads cascade in **both**, that both members' Gmail mailboxes are untouched, and that an unmatched thread holding their address is gone after the thirty-day purge.

---

## Open questions

- **Should a thread be readable only by members who were parties to it?** No in this design, and the reversal is deliberately one predicate. The argument for reversing: the mirror's whole value is that a colleague can pick up a conversation, and the argument against it is the same sentence read the other way.
- **Search across correspondence.** A workspace-wide text search over thread bodies is the obvious next feature and a materially larger surveillance surface than a per-lead reader. It is not in this PR, and it should not slip into it.
- **Does a deleted thread need an audit row?** Right now a delete leaves a suppression row that says a `Message-ID` was suppressed and nothing about who read it first. For a hiring record that may be too thin.
- **The retention number for unmatched threads.** Thirty days matches `09`'s delivery purge, and thirty days is also long enough that a slow queue loses real correspondence. It should be a workspace setting or it should be argued up.
- **The candidate-deletion tombstone.** Named here first, and any later ingestion of stranger addresses will need it too. `09` should own it.
