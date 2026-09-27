# Assessment-first roles

The workspace side stops being an ATS. A role no longer carries a hiring pipeline of stages. Instead it carries **the briefs it assesses with** and **the candidates it has assessed**. Candidate search stays, but as a side tool rather than a primary section.

Decided 2026-09-26, against main `c4ed407`. It narrows scope: the platform assesses candidates for roles; sourcing, stage tracking and scheduling happen elsewhere. This matches the assessment-invitations series ("Candidate sourcing is external to the platform") and follows the calls removal (`aakash-remove-linking-calls`).

This is one doc for the whole change. If a PR needs more detail than its section here, it gets its own doc beside this one, and that doc wins where the two disagree.

---

## Today

The chain is **Role → Stages → Lead → Assessment**, and the brief is picked separately at issue.

| Piece | Where | What it does |
|---|---|---|
| `role_stage` | `schema.ts`, `services/roles/update-role-stages.ts`, `settings/components/stage-editor.tsx` | Ordered stages per role (`role_stage_kind`: sourced, screening, call, assessment, offer, custom), seeded from `DEFAULT_ROLE_STAGES` |
| `lead.current_stage_id` | `services/leads/create-lead.ts`, `move-lead.ts` | Pins every lead to one stage. `createLead` refuses a role with no stages (`RoleStageRequiredError`) |
| `lead_stage_transition` | `move-lead.ts`, `set-lead-status.ts`, `load-lead-detail.ts` | Log of every stage move **and every status change**. The lead timeline reads it |
| Role board | `roles/[roleId]/components/` (`role-board-panel`, `stage-column`, `lead-card`, `role-lead-list`), `roles/[roleId]/closed/` | Kanban by stage, plus a closed-leads page |
| Stage UI elsewhere | `components/move-lead-menu.tsx`, `leads/[leadId]/components/lead-header.tsx`, `assessments/[assessmentId]/components/assessment-detail-header.tsx`, `shared-components/stage-indicator` | Move menus and "stage 3 of 5" indicators |
| Complete moves the lead | `services/assessments/complete-assessment.ts` | Optional `toStageId` moves the lead in the same transaction |
| Copilot | `copilot_action_kind` values `move_lead_stage`, `edit_role_stages`; `toStageId` on `complete_assessment` | Stage writes proposed by the copilot |
| Briefs | `assessment_brief` | Workspace-level library. **No link to roles.** `issueAssessment` takes any active brief plus any lead |
| Search | `candidates/(index)/search/`, the Candidates page's second tab | Semantic candidate search; the result card's shortlist control adds the person to a role as a lead |

---

## Target model

**Role → Briefs (many-to-many) → Candidates → Assessments → Decision**

- **Role**: name, description, category, open/closed. Unchanged.
- **`role_brief`** (new join table): which briefs a role gives out. A role can have several (a take-home and a timed one, say), and a brief can sit on several roles.
- **Lead**: stays as the candidate × role join that assessments already hang off. It loses `currentStageId`. The UI calls it a candidate, and the table keeps its name.
- **Decision**: the existing `lead.status` (active / hired / rejected / withdrawn). It's the only manual state left.
- **Progress**: read off `assessment.status`, never set by hand.
- **Every assessment still belongs to a role**: through its lead, and the issue check makes the brief one the role gives out.

### The role page

A grid: **one row per candidate, one column per attached brief**. Each cell is that candidate's assessment of that brief: status, then eval scores once completed, and it links to the assessment. Empty cells offer "Send". The decision sits in the last column.

The header offers **Invite**: emails plus one of the role's briefs. The invite-by-email path doesn't exist yet, so Invite ships with `assessment-invitations/04-invite-by-email.md`, which should offer only the role's briefs.

### Search

Search moves out of the Candidates tabs and becomes its own route, in a secondary sidebar group. The result card's control becomes **Send assessment**: pick a role, then one of that role's briefs. That creates the lead if there isn't one and issues the assessment. Search is one way in, alongside invite by email.

---

## PRs

| # | PR | Migration | Depends on |
|---|---|---|---|
| 1 | `refactor(search): move candidate search to its own sidebar tool` | None | Nothing; can start now |
| 2 | `refactor(roles): remove role pipelines` | Yes | Calls removal merged (both edit `role_stage_kind` and the default ladder) |
| 3 | `feat(roles): role briefs and the role assessment grid` | Yes, plus an ops backfill | 2 |
| 4 | `feat(roles): add an assessment from the role page`: see [04-add-assessment-from-role.md](04-add-assessment-from-role.md) | None | 3 |

PR 1 touches only routing and navigation, so it can land in any order with the calls removal. The one overlap is the nav helper: calls removal deletes the Calls item from the same list, so whichever lands second rebases.

### PR 1: move search to a sidebar tool

**Sidebar** (`src/lib/helpers/app-shell/build-workspace-nav-groups.ts`):
- Main group, reordered: **Overview · Roles · Candidates · Assessments**. Roles moves up because it's now the main object. Calls stays until the calls removal takes it out.
- New group **"Tools"** holding **Search**, placed before the Workspace group (Settings). It needs a new `AppNavIcon.Search`, mapped to a Phosphor icon wherever `AppNavIcon` is rendered.
- Update the helper's comment, which currently says search lives under Candidates.

**Route:**
- Move `src/app/org/[orgSlug]/candidates/(index)/search/` to `src/app/org/[orgSlug]/search/`, which needs its own page header.
- Add `OrgSection.Search = "search"`. `ORGANIZATION_RESERVED_SLUGS` needs nothing: it guards workspace slugs under `/org/`, not sections under `/org/:slug/`.
- Delete `OrgCandidatesTab` and the `BuildOrgCandidatesTabRouteInput` branch of `buildOrgTabRoute`, so `tsc` finds every stale link. Today they're in:
  - `candidates/components/candidates-panel.tsx`
  - `candidates/(index)/layout.tsx`
  - `search/components/search-terminal-shell.tsx`
  - `roles/[roleId]/components/role-board-panel.tsx`

**Candidates:**
- The `(index)` layout drops its tabs and keeps the header.
- With one child left, `(tracked)` collapses into `(index)`: the list's `page.tsx` and `loading.tsx` move up, and `(index)/layout.tsx` keeps only the header. Keep the `(index)` group rather than a plain `candidates/page.tsx`: a `loading.tsx` at the `candidates/` segment would also be the nearest boundary for `[candidateProfileId]`, so opening a person would flash the list skeleton.
- The "Tracked" label goes, because the list is simply Candidates.

**Redirects** (`next.config.ts`): today `/search` redirects to `/candidates/search`. Remove that and add `/candidates/search` → `/search`, so old links and bookmarks still land.

**Unchanged in PR 1:** the shortlist control and everything search does. Only its address and nav placement change. "Send assessment" comes in PR 3.

**Verify:**
- `bun run check`.
- By hand:
  - The sidebar shows the Tools group, and Search highlights on `/search`.
  - `/candidates/search` redirects.
  - The Candidates page has no tabs.
  - A candidate's own page still renders.
  - The search links on the Candidates list and the role board both land on `/search`.

### PR 2: remove role pipelines

Delete schema and code in one PR, so `tsc` catches every reference.

**Schema:**
- Drop the `role_stage` and `lead_stage_transition` tables, `lead.current_stage_id` and its `lead_role_stage_idx` index, and the `role_stage_kind` pgEnum along with its TS enum.
- Drop the `move_lead_stage` and `edit_role_stages` values from `copilot_action_kind`, both the pgEnum and the TS enum.
- No replacement index is needed: role-only reads use the unique `(role_id, candidate_profile_id)` index, which leads with `role_id`.

**Services:**
- Delete:
  - `services/roles/`: `update-role-stages`, `load-role-board`, `load-role-settings` (only its stage half), and the stage helpers (`listRoleStageSummaries` and friends).
  - `services/leads/`: `move-lead`, `load-closed-leads`.
- Remove from `lib/`: `DEFAULT_ROLE_STAGES`, `to-role-stage-kind`, and the stage schemas.
- `createRole` stops seeding stages. `createLead` stops looking up a first stage, and `RoleStageRequiredError` goes.
- `setLeadStatus` stops writing transition rows (see decision 1).
- `completeAssessment` loses `toStageId`, so completion only completes. `loadAssessment` stops loading stages.
- Copilot: remove the two stage action tools and their cases in `decide-copilot-action`, `build-copilot-messages` and `build-copilot-action-retry-prompt`. Remove `toStageId` from the `complete_assessment` proposal schema.
- Copilot: `get_role_pipeline` becomes `get_role`, backed by the new `loadRoleCandidates`. It returns the role and every candidate with their decision and assessments, and takes an optional decision filter instead of `stalledForDays`.

**UI:**
- The role page becomes a plain candidate list for now: candidate, their assessments with status, and the decision. PR 3 turns it into the grid.
- Decision tabs (Active · Hired · Rejected · Withdrawn · All, with counts) replace the Active/Closed link tabs. Deciding on a lead updates its row in place.
- Wherever a stage was shown (candidates list, person page, search shortlist badge), show the decision plus the latest assessment status instead.
- Delete:
  - the stage columns, lead card, stage editor, move-lead menu, `StageIndicator`, and the stage parts of the lead and assessment headers;
  - the `closed/` route, because the list filters by decision instead;
  - the stage picker in the Complete dialog.
- The role's settings page keeps the details form only.
- The lead timeline is built from lead creation, assessment milestones and notes.

**Before migrating** (the user runs these):
1. Delete the copilot rows that hold the removed kinds or tool names (decision 2). Dropping an enum value fails while rows hold it, and stored tool rows would be replayed to the model as calls to tools that no longer exist:
   ```sql
   DELETE FROM copilot_action WHERE kind IN ('move_lead_stage', 'edit_role_stages');
   DELETE FROM copilot_message WHERE payload->>'kind' = 'tool'
     AND payload->>'name' IN ('get_role_pipeline', 'move_lead_stage', 'edit_role_stages');
   ```
2. `db:generate`, then `db:migrate`.

### PR 3: role briefs and the role assessment grid

**Schema:** `role_brief`:
- `id`, `organizationId` (denormalised like `lead`), `roleId` → `role` cascade, `briefId` → `assessment_brief` cascade, `position`, `createdAt`, `createdByUserId`.
- Unique on `(roleId, briefId)`.

Detaching a brief deletes the row only. Assessments already issued keep their `briefId` and stay visible in the grid (see decision 3).

**Services:**
- `setRoleBriefs`: manager role. Saves a role's whole ordered brief list in one go (add, remove, reorder), in place of separate attach and detach services. A brief being added must be active; one archived after it was added stays until removed.
- `issueAssessment` adds a guard inside its transaction: the brief must be attached to the lead's role, else it throws a new `BriefNotOnRoleError`. The invite-by-email path gets the same guard.
- `loadRoleGrid`: the role's briefs in order, its leads, and each lead's latest assessment per brief (by issue time). The existing partial unique index already allows only one open assessment per brief and candidate.
- `sendAssessmentFromSearch`: find or create the lead (`LeadSource.Search`), then issue, in one transaction. An existing lead is reused whatever its decision.

**UI:**
- The role page grid. Invite is deferred to invitations 04 (see The role page).
- Role settings gain an "Assessments" section to add, remove and reorder briefs from the library, saved with one button.
- Only managers can send (grid cells, search) or edit a role's briefs; everyone else sees the grid and a read-only list.
- The issue form, wherever it's opened from a lead, lists only that role's briefs.
- The search result card: Send assessment.

**Copilot:** `issue_assessment` proposals are held to the same guard. The tool description should say the brief must be one of the role's.

**Backfill:** add `ops:backfill-role-briefs`, following `ops:backfill-role-categories`. It attaches to each role every brief already issued to one of its leads, with a `--dry-run` flag. Roles with no assessments start empty.

**Before migrating:** `db:generate`, `db:migrate`, then `bun run ops:backfill-role-briefs --dry-run`, then the real run.

---

## Decisions

| # | Question | Recommendation | Status |
|---|---|---|---|
| 1 | Keep decision history once `lead_stage_transition` goes? It currently also records every hired/rejected/withdrawn change | Drop it. A lead gets about one decision, and the timeline shows the current decision with `lead.updatedAt`. If history matters, rename the table to a status-only `lead_status_change` rather than dropping it | **Decided** 2026-09-26: dropped |
| 2 | Copilot action rows holding the removed kinds | Delete them before migrating. They're proposals, not records of work done; the lead and role rows they touched are unaffected | **Decided** 2026-09-26 |
| 3 | The grid's columns: attached briefs only, or every brief that has an assessment on this role? | Attached briefs, plus a trailing column for any detached brief that still has assessments, so detaching never hides someone's work | **Decided** 2026-09-26: trailing "Not on role" columns, with no Send |
| 4 | Role ↔ brief cardinality | Many-to-many through `role_brief` | **Decided** 2026-09-26 |
| 5 | Search | Kept, as a secondary sidebar tool that can send an assessment | **Decided** 2026-09-26 |

## Out of scope

- Renaming `lead` in the database. The UI stops saying "lead", and the table name stays.
- Merging the lead page (`/leads/[leadId]`) into the candidate person page. It may be worth doing once the lead page has no stage header, but it's a separate change.
- The candidate side: profiles, GitHub import, resume, claims.
