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

**Role → Role assessments → Attempts → Decision**, with each role assessment pointing at a reusable brief.

```text
role ──< role_assessment >── assessment_brief   (reusable content: title, body, stack tags, template repo, status, version)
              │
              └──< assessment                   (one candidate's attempt)
```

- **Role**: name, description, category, open/closed. Unchanged.
- **`role_assessment`** (new): one assessment a role hosts. It points at a brief and owns the **delivery settings**: format, time limit, start window, expected hours, days to submit, environment and evals. A role can host several (a take-home and a timed one, say), and one brief can be hosted by several roles, each with its own settings. Removing one that has attempts archives it (`archivedAt`); removing one with none deletes it. Adding the brief again brings the archived row back.
- **Brief**: reusable content only. It still keys Insights cohorts, the one-open-copy index, content versioning and provisioning.
- **Assessment**: the existing table, one row per attempt. It carries `roleAssessmentId` (NOT NULL, restrict) and pins the settings it was sent with. The UI calls a row an attempt.
- **Lead**: stays as the candidate × role join that assessments already hang off. It loses `currentStageId`. The UI calls it a candidate, and the table keeps its name.
- **Decision**: the existing `lead.status` (active / hired / rejected / withdrawn). It's the only manual state left.
- **Progress**: read off `assessment.status`, never set by hand.
- **Every assessment belongs to a role assessment**: issuing looks up the role's active `role_assessment` for (lead's role, brief) and refuses when there is none.

### The role page

A grid: **one row per candidate, one column per role assessment**. Each cell is that candidate's assessment of that brief: status, then eval scores once completed, and it links to the assessment. Empty cells offer "Send". The decision sits in the last column.

The header offers **Invite**: emails plus one of the role's briefs. The invite-by-email path doesn't exist yet, so Invite ships with `assessment-invitations/04-invite-by-email.md`, which should offer only the role's briefs.

### Search

Search moves out of the Candidates tabs and becomes its own route, in a secondary sidebar group. The result card's control becomes **Send assessment**: pick a role, then one of that role's assessments. That creates the lead if there isn't one and issues the assessment. Search is one way in, alongside invite by email.

---

## PRs

| # | PR | Migration | Depends on |
|---|---|---|---|
| 1 | `refactor(search): move candidate search to its own sidebar tool` | None | Nothing; can start now |
| 2 | `refactor(roles): remove role pipelines` | Yes | Calls removal merged (both edit `role_stage_kind` and the default ladder) |
| 3 | `feat(roles): role assessments and the role assessment grid` | Yes, two phases with an ops backfill between | 2 |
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

### PR 3: role assessments and the role assessment grid

First built as an anemic `role_brief` join (role, brief, position) with the settings still on the brief. It was reworked before merging into `role_assessment` (decision 6).

**Schema:** `role_assessment`:
- `id`, `organizationId` (denormalised like `lead`), `roleId` → `role` cascade, `briefId` → `assessment_brief` cascade, `position`, `createdAt`, `updatedAt`, `createdByUserId`, `archivedAt`.
- The delivery settings, moved off `assessment_brief`: `format`, `timeLimitMinutes`, `startWindowHours`, `expectedHours`, `deadlineDays`, `environment`, `enabledEvals`, with the timed time-limit check.
- Unique on `(roleId, briefId)`, archived rows included, so re-adding a brief unarchives its row.
- `assessment.roleAssessmentId` → `role_assessment` restrict, NOT NULL.

**Migration:** two phases, because the settings have to be copied before the brief's columns can go.
1. Add `role_assessment` (renamed from `role_brief`) with the settings columns and a nullable `assessment.roleAssessmentId`. A one-shot `ops:backfill-role-assessments` then copies each brief's settings onto its rows, adds an archived row for every (role, brief) pair that has attempts but no row, and sets `assessment.roleAssessmentId`.
2. Drop the settings columns from `assessment_brief`, make `roleAssessmentId` NOT NULL, and delete the backfill script.

**Services:**
- `addRoleAssessment`, `updateRoleAssessment`, `removeRoleAssessment` and `setRoleAssessmentOrder` (reorder and remove only): manager role. A removal archives a row with attempts and deletes one without, then closes the position gap.
- `issueAssessment` keeps its `(leadId, briefId)` input. Inside its transaction it share-locks the role's active `role_assessment` for that brief, else it throws `BriefNotOnRoleError`, and pins the settings and `roleAssessmentId` from it. The invite-by-email path gets the same guard.
- Live reads of the settings (the take-home deadline at acceptance, expected hours on summaries and detail pages) join `role_assessment` through `assessment.roleAssessmentId`.
- `loadRoleGrid`: the role's active assessments in order, then archived ones that have attempts, its leads, and each lead's latest attempt per role assessment (by issue time).
- `sendAssessmentFromSearch`: find or create the lead (`LeadSource.Search`), then issue, in one transaction. An existing lead is reused whatever its decision.

**UI:**
- The role page cards (see [04-add-assessment-from-role.md](04-add-assessment-from-role.md)). Invite is deferred to invitations 04 (see The role page).
- A manager edits a role assessment's settings from its card or header (**Settings**). The brief editor holds content only.
- Role settings gain an "Assessments" section to reorder and remove, saved with one button; adding opens the same dialog as the role page.
- Only managers can send (cards, search) or change a role's assessments; everyone else sees them read-only.
- The issue form, wherever it's opened from a lead, lists only that role's assessments whose brief is active.
- The search result card: Send assessment.

**Copilot:** `add_role_assessment`, `update_role_assessment` and `remove_role_assessment` proposals. `issue_assessment` is held to the same guard, and its preview reads the role assessment's settings.

---

## Decisions

| # | Question | Recommendation | Status |
|---|---|---|---|
| 1 | Keep decision history once `lead_stage_transition` goes? It currently also records every hired/rejected/withdrawn change | Drop it. A lead gets about one decision, and the timeline shows the current decision with `lead.updatedAt`. If history matters, rename the table to a status-only `lead_status_change` rather than dropping it | **Decided** 2026-09-26: dropped |
| 2 | Copilot action rows holding the removed kinds | Delete them before migrating. They're proposals, not records of work done; the lead and role rows they touched are unaffected | **Decided** 2026-09-26 |
| 3 | The grid's columns: attached briefs only, or every brief that has an assessment on this role? | Attached briefs, plus a trailing column for any detached brief that still has assessments, so detaching never hides someone's work | **Decided** 2026-09-26: trailing "Not on role" columns, with no Send. Superseded 2026-09-27 by decision 6: an archived role assessment keeps its column, labelled Archived |
| 4 | Role ↔ brief cardinality | Many-to-many through `role_brief` | **Decided** 2026-09-26. Superseded 2026-09-27 by decision 6 |
| 5 | Search | Kept, as a secondary sidebar tool that can send an assessment | **Decided** 2026-09-26 |
| 6 | Should a role hold briefs, or assessments that point at briefs? | Assessments. `role_assessment` owns all delivery settings, so one brief can be timed for one role and a take-home for another. The brief stays as reusable content; attempts point at their role assessment. Removing one with attempts archives it | **Decided** 2026-09-27 |

## Out of scope

- Renaming `lead` in the database. The UI stops saying "lead", and the table name stays.
- Merging the lead page (`/leads/[leadId]`) into the candidate person page. It may be worth doing once the lead page has no stage header, but it's a separate change.
- The candidate side: profiles, GitHub import, resume, claims.
