# 02 — Pipelines and Leads

## Goal

The CRM. A workspace creates pipelines with stages it names itself, shortlists candidates from search into them, moves leads between stages, and keeps notes. A lead page shows everything the workspace knows about a person in one place, including the verdicts and repositories the search pipeline already computed.

This is the container every later PR attaches to: a call belongs to a lead, an assessment belongs to a lead.

## Depends on

`01-organizations.md`.

---

## Model

```text
organization ──< pipeline ──< pipeline_stage (ordered, kind)
                    │
                    └──< lead ──< lead_stage_transition
                          │  └──< lead_note
                          └── candidate_profile
```

A **pipeline** is one hiring process. It has ordered stages, each with a `kind` so later features know where they attach. A **lead** is one candidate in one pipeline. It has a `currentStageId` and a `status`; a lead that is hired, rejected, or withdrawn keeps its stage for the record but stops moving.

### Stages have a kind

```ts
export enum PipelineStageKind {
  Sourced = "sourced",
  Screening = "screening",
  Call = "call",
  Assessment = "assessment",
  Offer = "offer",
  Custom = "custom",
}
```

The kind is what `03-calls.md` and `06-assessment-lifecycle.md` read to offer the right action on a lead card: a lead in a `Call` stage gets "Log a call"; one in an `Assessment` stage gets "Send a take-home". Kinds do not restrict — a call can be logged from any stage — they only decide what is offered first.

Every new pipeline is seeded with a default ladder the company can rename, reorder, or delete:

```text
Sourced → Intro call (call) → Take-home (assessment) → Final call (call) → Offer (offer)
```

### Leads have a status, separately from a stage

```ts
export enum LeadStatus {
  Active = "active",
  Hired = "hired",
  Rejected = "rejected",
  Withdrawn = "withdrawn",
}
```

Terminal outcomes are not stages. A "Rejected" column on a board is where leads go to be forgotten, and forgetting is the failure `docs/ideas/02` exists to fix. Terminal leads leave the board and live on a filterable list under the pipeline, with the stage they were in when it ended.

### Source

`LeadSource` is `Search` or `Manual` in this PR. `Manual` means a member found the candidate's profile some other way on the platform and added them by profile. Free-text leads are the recorded next step and are not here.

---

## Schema changes

```ts
export const pipeline = pgTable(
  "pipeline",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    status: pipelineStatusEnum("status").notNull().default("open"),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [index("pipeline_org_idx").on(table.organizationId)],
);

export const lead = pgTable(
  "lead",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    pipelineId: text("pipeline_id")
      .notNull()
      .references(() => pipeline.id, { onDelete: "cascade" }),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    currentStageId: text("current_stage_id")
      .notNull()
      .references(() => pipelineStage.id, { onDelete: "restrict" }),
    status: leadStatusEnum("status").notNull().default("active"),
    source: leadSourceEnum("source").notNull(),
    ownerUserId: text("owner_user_id").references(() => user.id, { onDelete: "set null" }),
    createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("lead_pipeline_candidate_idx").on(table.pipelineId, table.candidateProfileId),
    index("lead_org_status_idx").on(table.organizationId, table.status),
    index("lead_candidate_idx").on(table.candidateProfileId),
  ],
);
```

Choices worth recording:

**`organizationId` is denormalized onto `lead`** even though `pipeline` carries it. Every read on the lead page, every call, every assessment scopes by organization first, and `assertOrganizationMember` then a join through `pipeline` on every query is the kind of thing that gets skipped once. The unique index on `(pipelineId, candidateProfileId)` means one person is one lead per pipeline; they may be a lead in several pipelines of the same workspace.

**`currentStageId` restricts delete.** Deleting a stage with leads in it must be an explicit "move these N leads to…" in the UI, not a cascade that silently empties a column.

**`ownerUserId` and `createdByUserId` set null**, never cascade: a teammate leaving the workspace must not delete the leads they sourced.

**`pipeline_stage`** carries `pipelineId`, `name`, `kind`, `position` (integer, gaps allowed so a reorder is one update), and a unique index on `(pipelineId, position)`.

**`lead_stage_transition`** is append-only: `leadId`, `fromStageId` (nullable for the first placement), `toStageId`, `movedByUserId`, `movedAt`. It is the timeline and the source for time-in-stage, and it is why the lead row does not need a `stageEnteredAt`.

**`lead_note`** is `leadId`, `authorUserId` (set null), `body`, `createdAt`, `updatedAt`. Notes are workspace-private. They are also about an identifiable person, which is the retention question `09-operations.md` takes up; nothing here forecloses it.

Enums, both copies: `pipeline_status` (`open`, `closed`), `pipeline_stage_kind`, `lead_status`, `lead_source`.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`.

---

## Services

All under `src/server/services/pipelines/` and `src/server/services/leads/`, all taking `{ userId, organizationId, … }` and calling `assertOrganizationMember` first.

| Service | Notes |
|---|---|
| `create-pipeline.ts` | Creates the pipeline and seeds the default stages in one transaction. |
| `update-pipeline-stages.ts` | Rename, reorder, add, delete-with-reassign. One transaction; throws `PipelineStageHasLeadsError` if a delete has no target. |
| `create-lead.ts` | Places the candidate in the pipeline's first stage, writes the first transition. Throws `LeadAlreadyInPipelineError` on the unique index. Requires `candidateProfile.isSearchable`. |
| `move-lead.ts` | Updates `currentStageId` and appends a transition. |
| `set-lead-status.ts` | Terminal outcomes. Writes a transition with `fromStageId = toStageId` so the timeline shows when. |
| `add-lead-note.ts`, `update-lead-note.ts`, `delete-lead-note.ts` | Author-only edits; any member can read. |
| `load-pipeline-board.ts` | Stages with their active leads and a compact candidate summary. |
| `load-lead-detail.ts` | Candidate summary, verdicts, repositories, notes, transitions. Reuses `load-claim-verdicts.ts` and `load-candidate-repositories.ts` from the search service. |

**A lead can only be created for a searchable profile.** `isSearchable` is the candidate's opt-in to being found by companies; a workspace placing a non-searchable person in a pipeline is exactly the surveillance `09-search-ui.md` warned about. If the candidate later opts out, existing leads remain (the workspace already knows them) but the lead page shows the profile as withdrawn from search. The lead-detail loader reads `isSearchable` and the components render accordingly.

---

## UI

```text
src/app/org/[orgSlug]/
├── pipelines/
│   ├── page.tsx                          list, create
│   ├── [pipelineId]/
│   │   ├── page.tsx                      the board
│   │   ├── closed/page.tsx               hired / rejected / withdrawn
│   │   ├── settings/page.tsx             stages
│   │   └── components/
│   │       ├── pipeline-board.tsx        columns
│   │       ├── stage-column.tsx
│   │       ├── lead-card.tsx             name, headline, languages, days in stage
│   │       ├── move-lead-menu.tsx        stage picker + terminal outcomes
│   │       └── stage-editor.tsx
│   └── components/create-pipeline-form.tsx
└── leads/[leadId]/
    ├── page.tsx
    └── components/
        ├── lead-header.tsx               status, stage, owner
        ├── lead-timeline.tsx             transitions; calls and assessments join in 03 and 06
        ├── lead-notes.tsx
        └── lead-profile-panel.tsx        reuses the candidate-card family from search
```

**Moving a lead is a menu, not drag-and-drop.** Drag-and-drop needs a package and touch handling that is easy to get wrong; a stage picker on the card is one click and works with a keyboard. It is also the reversible choice — a dnd layer can be added over the same `move-lead` action.

**Shortlist lives on the search result card.** `candidate-card-header.tsx` gains a "Shortlist" control that opens a pipeline picker and calls `createLead`. The card already knows the candidate; the layout now knows the organization. A card whose candidate is already a lead in the chosen pipeline shows the stage instead of the button — the same lookup, inverted.

**Lead cards show "days in stage" and nothing else time-shaped.** Derived from the last transition, in whole days. It is the one number `docs/ideas/02` says matters: how long since someone last did something about this person.

Optimistic UI on move and status, per `.claude/rules/code-style.md`, rolling back on a failed action.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | five tables, four enums |
| `src/server/db/types.ts` | five row types |
| `src/lib/enums/pipelines.ts`, `src/lib/enums/leads.ts` | **new** — TS mirrors |
| `src/lib/errors/pipelines.ts`, `src/lib/errors/leads.ts` | **new** |
| `src/lib/constants/pipelines.ts` | **new** — `DEFAULT_PIPELINE_STAGES` |
| `src/lib/types/pipelines.ts`, `src/lib/types/leads.ts` | **new** — board and detail view models |
| `src/lib/schemas.ts` | create/update pipeline, stage edits, create/move lead, notes |
| `src/lib/helpers/leads/compute-days-in-stage.ts` | **new** — pure, tested |
| `src/lib/helpers/pipelines/reposition-stages.ts` | **new** — pure, tested |
| `src/server/services/pipelines/*.ts`, `src/server/services/leads/*.ts` | **new** — see Services |
| `src/app/org/[orgSlug]/pipelines/**`, `src/app/org/[orgSlug]/leads/**` | **new** |
| `src/app/org/[orgSlug]/actions.ts` | pipeline, stage, lead, note actions |
| `src/app/org/[orgSlug]/search/components/candidate-card-header.tsx` | Shortlist control |
| `src/app/org/[orgSlug]/page.tsx` | now redirects to pipelines |
| `tests/unit/leads/`, `tests/unit/pipelines/` | helpers |

---

## Key decisions

**Stages are company-defined with a kind, not a fixed enum of stages.** Startups name things differently and reorder constantly; the kind is the minimum structure later features need.

**Terminal outcomes are a status, not a column on the board.** See above.

**One lead per candidate per pipeline, many pipelines per workspace.** The alternative — one lead per candidate per workspace with a pipeline pointer — cannot express "we are considering them for two roles".

**Only searchable candidates can become leads.** The opt-in is the whole consent story on the candidate side, and this is where it would otherwise leak.

---

## Rejected alternatives

- **Free-text leads now.** Turns a feature over existing data into an ingestion and dedup problem. Next.
- **Drag-and-drop board.** Dependency, accessibility, and it is additive later.
- **Storing `stageEnteredAt` on the lead.** Redundant with the transition log and a second thing to keep in sync.
- **A `rejected` stage.** See "Leads have a status".

---

## Verification

1. `bun run check` passes; `db:generate` emits five tables and four enums.
2. Create a pipeline; confirm the five default stages and their kinds.
3. Search, shortlist a candidate; confirm the lead lands in the first stage with one transition and the card flips to show the stage.
4. Shortlist the same candidate into the same pipeline again; confirm `LeadAlreadyInPipelineError` surfaces as a friendly message, not a 500.
5. Try to shortlist a candidate who has `isSearchable = false` (they will not appear in search, so drive the action directly); confirm it is refused.
6. Move a lead through three stages; confirm three transitions and correct days-in-stage after faking `movedAt`.
7. Delete a stage that has leads; confirm the reassign prompt and that `restrict` fires if the action is driven without a target.
8. Mark a lead hired; confirm it leaves the board and appears under Closed with its last stage.
9. Remove the note author from the workspace; confirm the note survives with a null author.
10. Sign in as a non-member; confirm every lead and pipeline route is a 404.

---

## Open questions

- **Does the candidate see anything?** Not in this PR. The first candidate-visible artefact is a call (`03`) or an assessment (`06`). Recorded in the README.
- **Should notes support mentions or be plain text?** Plain text. Mentions imply notifications, which imply a provider.
- **Pipeline templates across workspaces?** The default ladder is the only template. A "copy stages from another pipeline" action is cheap and probably wanted.
- **What does a workspace see of a candidate who opted out after being shortlisted?** The lead row stays; the profile panel says they withdrew. Whether notes should be frozen at that point is a retention decision for `09`.

---

## Execution notes

Two deviations from the design above, decided while implementing:

- **Transition rows record the lead's status after the move.** `lead_stage_transition` carries a `lead_status` column (default `active`). The "from = to" convention alone cannot tell the timeline *what* happened, so an outcome recorded without leaving a stage would be indistinguishable from a no-op; with the column the timeline can say "Marked hired" against the stage it happened in.
- **Both stage foreign keys on a transition are nullable and `set null`.** `lead.current_stage_id` still restricts, so a stage holding leads cannot be deleted without reassigning them. History is the opposite case: a deleted stage must neither block the delete through its transitions nor have them erased, so the timeline renders a null stage as "a removed stage". Reassignment writes its transition (deleted stage → target) before the stage row goes, so the move stays in the log.
  - Consequence: a move *out of* a deleted stage has a null `from_stage_id`, which `buildLeadTimeline` reads as the lead arriving. The row survives and is dated correctly; only its wording is wrong, and only for stages that no longer exist.
