# 03 — Calls

## Goal

A record of every call a workspace holds with a lead: when, which link, who from the team, what happened, and what was decided. Companies keep their own meeting links in workspace settings and pick one when scheduling. The candidate sees their upcoming calls, with the link, on their own dashboard.

The platform does not host, dial, or record calls. The record is the product.

## Depends on

`02-pipelines-and-leads.md`.

---

## What a call is

```text
organization ──< organization_call_link      saved links: "Founder Zoom", "Cal.com intro"
lead ──< call ──< call_participant           who from the workspace attended
```

A **call** is scheduled against a lead by a member. It copies the meeting URL at creation — editing a saved link later must not rewrite the URL a candidate was already sent. It has a kind, a status, and after the fact a summary and a decision.

```ts
export enum CallKind {
  Intro = "intro",
  Technical = "technical",
  Founder = "founder",
  Final = "final",
  Custom = "custom",
}

export enum CallStatus {
  Scheduled = "scheduled",
  Completed = "completed",
  Cancelled = "cancelled",
  NoShow = "no_show",
}
```

**A call is the first thing a candidate can see.** Creating one makes the lead visible to the candidate as "a conversation with <workspace>", because they need the link. The workspace's notes, stage, and status remain invisible. The call creation form says this in one sentence above the submit button.

---

## Schema changes

```ts
export const organizationCallLink = pgTable(
  "organization_call_link",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    url: text("url").notNull(),
    kind: callLinkKindEnum("kind").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    index("organization_call_link_org_idx").on(table.organizationId),
    uniqueIndex("organization_call_link_single_default_idx")
      .on(table.organizationId)
      .where(sql`is_default`),
  ],
);

export const call = pgTable(
  "call",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    leadId: text("lead_id")
      .notNull()
      .references(() => lead.id, { onDelete: "cascade" }),
    kind: callKindEnum("kind").notNull(),
    status: callStatusEnum("status").notNull().default("scheduled"),
    scheduledAt: timestamp("scheduled_at").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    // Copied from the saved link at creation, never joined: the candidate was
    // sent this exact URL and an edited default must not retarget them.
    meetingUrl: text("meeting_url").notNull(),
    summary: text("summary"),
    createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    index("call_lead_scheduled_idx").on(table.leadId, table.scheduledAt),
    index("call_org_scheduled_idx").on(table.organizationId, table.scheduledAt),
  ],
);
```

`call_participant` is `(callId, userId)` with a unique index, cascade on both. The creator is inserted as a participant by default.

`call_link_kind` (`zoom`, `google_meet`, `microsoft_teams`, `cal_com`, `calendly`, `other`) is cosmetic — it picks an icon and tells the form whether the link is a *room* (Zoom, Meet) or a *booking page* (Cal.com, Calendly). For a booking page the platform records the link and the candidate books; `scheduledAt` is then edited after the fact. The form handles both without pretending to be a calendar.

The partial unique index on `isDefault` mirrors the one-active-resume trick in `resume`: one default link per workspace, enforced by the database rather than the action.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`.

---

## Services

`src/server/services/calls/`:

| Service | Notes |
|---|---|
| `list-call-links.ts`, `upsert-call-link.ts`, `delete-call-link.ts`, `set-default-call-link.ts` | Workspace settings. Setting a default clears the previous one in the same transaction. |
| `schedule-call.ts` | Takes `leadId`, `kind`, `scheduledAt`, `durationMinutes`, either a `callLinkId` or a raw `meetingUrl`, and participant ids. Validates participants are members. |
| `update-call.ts` | Reschedule or change link while `Scheduled`. |
| `complete-call.ts` | Sets status, summary, and optionally moves the lead (`move-lead.ts`) in one transaction so "we spoke, advance them" is one action. |
| `cancel-call.ts` | Status only; the row stays for the timeline. |
| `list-lead-calls.ts` | For the lead timeline. |
| `list-candidate-calls.ts` | For the candidate dashboard: joins `lead` → `candidate_profile` by `userId`, returns workspace name, kind, time, link, and status. **Never** the summary, participants' notes, or the lead's stage. |

The candidate read is the one that crosses the privacy line, so it is its own service with an explicit column list rather than a `select()` of the row.

---

## UI

Business side:

```text
src/app/org/[orgSlug]/
├── calls/page.tsx                            upcoming and past, across pipelines
├── settings/page.tsx                         + saved meeting links section
├── leads/[leadId]/components/
│   ├── schedule-call-form.tsx                kind, when, link picker, participants
│   ├── call-card.tsx                         in the lead timeline
│   └── complete-call-form.tsx                summary + optional stage move
└── components/call-link-editor.tsx
```

Candidate side:

```text
src/app/dashboard/calls/
├── page.tsx
└── components/candidate-call-list.tsx        "Intro call with Acme · Tue 14:00 · Join"
```

`AppRoute.Calls = "/dashboard/calls"` joins the candidate sidebar. It is empty for most candidates, and the empty state says what would appear there.

The lead timeline from `02` interleaves transitions and calls by time; `lead-timeline.tsx` takes a union of timeline entries (`LeadTimelineEntry`, discriminated on `kind`), which is also where assessments join in `06`.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | three tables, three enums |
| `src/server/db/types.ts` | three row types |
| `src/lib/enums/calls.ts` | **new** |
| `src/lib/errors/calls.ts` | **new** — `CallNotFoundError`, `CallLinkNotFoundError`, `CallParticipantNotMemberError`, `CallNotScheduledError` |
| `src/lib/types/calls.ts`, `src/lib/types/leads.ts` | call view models; `LeadTimelineEntry` union |
| `src/lib/schemas.ts` | call link, schedule, complete, cancel schemas |
| `src/lib/helpers/calls/is-booking-link.ts` | **new** — pure |
| `src/server/services/calls/*.ts` | **new** |
| `src/app/org/[orgSlug]/calls/`, `…/settings/`, `…/leads/[leadId]/components/` | **new** / extended |
| `src/app/dashboard/calls/` | **new** |
| `src/app/org/[orgSlug]/actions.ts`, `src/app/dashboard/actions.ts` | call actions; no candidate-side mutation yet |
| `src/lib/enums/routes.ts` | `Calls` |

No new environment variables, no packages.

---

## Key decisions

**Copy the URL onto the call.** See the schema comment.

**No calendar, no email, no video.** The stack has none of the three and each is a vendor decision. What a startup actually loses today is the *record*, not the invite; the invite they already send from their calendar. Recorded in `09` as a gap with a named reversal.

**The candidate view is a separate service with an allowlisted column set.** The rest of the call row is workspace-private.

**Completing a call can move the lead.** The most common outcome of a call is a stage change, and two actions where one will do is how pipelines go stale.

---

## Rejected alternatives

- **Generating meeting links.** Requires a Zoom or Meet integration. The company already has links.
- **ICS attachments or "add to calendar" buttons.** Cheap, but they need an email or a download, and the download version is a half-feature. Reconsider with the provider decision.
- **Candidate-side confirm or decline.** Implies a notification back to the workspace. Same dependency.

---

## Verification

1. `bun run check` passes; `db:generate` emits three tables and three enums.
2. Add two saved links; set each as default in turn; confirm exactly one row has `is_default` at any time, including under two concurrent requests.
3. Schedule a call from a lead using the default link; edit the saved link's URL; confirm the call still holds the original URL.
4. Add a non-member as a participant via the action directly; confirm `CallParticipantNotMemberError`.
5. Sign in as the candidate; confirm `/dashboard/calls` shows the workspace name, kind, time, and link, and *nothing* about stage, summary, or notes — check the network payload, not just the render.
6. Complete the call with a stage move; confirm one transaction: a transition row and the status change, or neither.
7. Cancel a call; confirm it stays on the lead timeline as cancelled and disappears from the candidate's upcoming list.
8. Delete the lead; confirm calls and participants cascade.

---

## Open questions

- **Time zones.** `scheduledAt` is stored UTC and rendered in the viewer's browser zone. A workspace in one zone and a candidate in another see different clock times of the same instant, which is correct, but the *form* should probably say which zone the entered time is in.
- **Does the candidate get a way to say "I can't make it"?** Without notifications it would be a message nobody sees. Revisit with the provider.
- **Should calls be schedulable from a pipeline-level view rather than only a lead?** Probably; it is a UI-only change.
