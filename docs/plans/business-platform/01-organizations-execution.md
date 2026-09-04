# 01 — Organizations — Execution Plan

Companion to [`01-organizations.md`](./01-organizations.md). That doc is the design (the *why* and the intended shape); this doc is the grounded, code-referenced build checklist an implementing agent follows. Where they differ, the verified detail here wins — it was checked against the current code and the installed `better-auth@1.4.22` source.

## Context

The in-house take-home ("assessment") system is fully designed but entirely unbuilt. The design lives as a numbered PR series in `docs/plans/business-platform/` (`01`–`09`). The take-home system is the **assessment track** (PRs `04`→`08`). That whole track sits on a business entity that does not exist today: the codebase is single-sided — every signed-in user is a candidate, `candidate_profile` is the hub, and there is no organization / member / role concept anywhere.

**Foundation first.** The take-home track cannot start until organizations exist, so PR 01 — Organizations — is built first. Downstream choices confirmed for later PRs (**company-owned repos**, **company brief builder**) already match the existing `04`/`05`/`06` docs, so no design-doc revisions are needed.

**Outcome of this PR:** a signed-in user can create a workspace, invite teammates, and land on a `/org/[orgSlug]` shell that every later PR hangs pages off. Recruiter search relocates into that shell. The candidate side is untouched — everyone still gets a `candidate_profile` at signup.

## Scope

PR 01 only. Later PRs (02 pipelines/leads → 08 model review) are the roadmap at the bottom; each is its own PR against its existing design doc. Do **not** pull assessment work forward.

## Environment note

This worktree has `node_modules` installed (`bun install`, exit 0). Installed `better-auth` resolved to **1.4.22** (the `~1.4.18` range floated up; the README decision log already references 1.4.22).

---

## Decisions to settle at implementation

Both are `## Open questions` in `01-organizations.md`. Neither blocks starting; each is cheaper to answer now than after PR 02 writes the first lead:

1. **Workspace deletion semantics.** Cascade is the schema default (deleting an `organization` cascades `member`, and later leads/assessments). A soft delete needs a `deletedAt` + every query filtering on it. **Recommend: hard cascade for now**, matching the design doc — revisit before 02.
2. **`session.activeOrganizationId`.** Written for the plugin's benefit; our pages read the slug from the URL instead. **Recommend: add the column (plugin requires it), set it in the layout as a courtesy, never read it.**

Who may create a workspace is already answered: **anyone signed in**, for now.

---

## Verified plugin column shapes (`better-auth@1.4.22`)

Checked against `node_modules/better-auth/dist/plugins/organization/schema.mjs`. Declare these by hand in `src/server/db/schema.ts` exactly as the four existing Better Auth tables are declared, and register all three in the `drizzleAdapter` `schema` map in `src/server/auth-config.ts`. **`member.role` and `invitation.role` are `text`, not `pgEnum`** — the plugin owns the write. None of the three tables carry `updatedAt` (the plugin never updates them), matching the precedent that the auth tables have no `$onUpdate`. IDs are `text` primary keys; the plugin supplies the id, so `$defaultFn(crypto.randomUUID)` is a harmless belt-and-suspenders default.

**`organization`** — `id` text pk; `name` text notNull; `slug` text notNull unique; `logo` text (nullable); `metadata` text (nullable — plugin stores a JSON string); `createdAt` timestamp notNull defaultNow.

**`member`** — `id` text pk; `organizationId` text notNull → `organization.id` (cascade); `userId` text notNull → `user.id` (cascade); `role` text notNull; `createdAt` timestamp notNull defaultNow. Indexes: `uniqueIndex("member_org_user_idx")` on `(organizationId, userId)`, `index("member_user_idx")` on `userId`.

**`invitation`** — `id` text pk; `organizationId` text notNull → `organization.id` (cascade); `email` text notNull; `role` text notNull; `status` text notNull default `"pending"` (plugin values: `pending` / `accepted` / `rejected` / `canceled`); `teamId` text (nullable); `inviterId` text notNull → `user.id` (cascade); `expiresAt` timestamp notNull; `createdAt` timestamp notNull defaultNow.

> **Two additions vs the design doc:** `invitation` needs **`teamId`** (nullable — the plugin's schema always carries it even when the teams feature is off) and **`createdAt`**, both of which `01-organizations.md`'s prose omitted. Without them the adapter insert fails, the same failure mode the `account.refresh_token_expires_at` comment in `schema.ts` records.

**`session`** — add `activeOrganizationId: text("active_organization_id")`, nullable, to the existing `session` table.

- After editing `schema.ts`: **tell the user** to run `bun run db:generate` then `bun run db:migrate`. Never run db commands autonomously; never hand-write a migration.

---

## Implementation

Order the work so `bun run check` can pass at the schema/service layer before the UI lands. Match existing patterns: service folders with one op per file, typed errors in `src/lib/errors/<domain>.ts`, enums in `src/lib/enums/<domain>.ts`, all Zod schemas in `src/lib/schemas.ts` (import from `zod/v4`).

### 1. Schema + auth wiring
- `src/server/db/schema.ts` — add `organization`, `member`, `invitation` (shapes above) + `session.activeOrganizationId`. Reuse the existing `pgTable`, `text`, `timestamp`, `uniqueIndex`, `index` imports (all already imported).
- `src/server/db/types.ts` — add `Organization`, `OrganizationMember`, `OrganizationInvitation` via `InferSelectModel`, alongside the existing row types.
- `src/server/auth-config.ts` — add `organization()` to `plugins` (currently `[bearer()]`); register `organization`, `member`, `invitation` in the `drizzleAdapter` `schema` map (currently only the four auth tables). Provide `sendInvitationEmail` as a no-op (no email provider in the stack — the invite is a copyable link; `09-operations.md` records the gap). Leave `authDatabaseHooks` in `src/server/auth-hooks.ts` untouched — the candidate-profile signup hook is unchanged, so every user still gets a profile.
- `src/lib/auth-client.ts` — add `organizationClient()` to a `plugins` array on `createAuthClient` so `authClient` exposes the org hooks.

### 2. Enums, errors, schemas, helpers
- `src/lib/enums/organizations.ts` (new) — `OrganizationRole` (`Owner = "owner"`, `Admin = "admin"`, `Member = "member"` — mirrors the plugin's text values; a recorded deviation from the two-copies rule since there is no `pgEnum`) and `OrgSection` (for the route builder).
- `src/lib/errors/organizations.ts` (new) — `OrganizationNotFoundError`, `OrganizationMembershipRequiredError` (a `ForbiddenError` subclass with a stable code), `OrganizationRoleRequiredError`, `OrganizationSlugTakenError`. Follow the shape of an existing `src/lib/errors/<domain>.ts`.
- `src/lib/schemas.ts` — add `createOrganizationSchema`, `inviteMemberSchema`, `updateMemberRoleSchema`; reject reserved slugs (`new`, `settings`, `api`) in the create schema; derive types with `z.infer`.
- `src/lib/helpers/organizations/to-organization-slug.ts` (new, pure, unit-tested) — name → lower-cased slug, de-duplicated with a numeric suffix. Slugs are generated once at creation and never changed (they live in every bookmarked/pasted URL).
- `src/lib/helpers/routes/build-org-route.ts` (new) — slug-parameterised builder, e.g. `buildOrgRoute({ slug, section: OrgSection.Search })`. Keeps `AppRoute` import-free for the Edge middleware.

### 3. Services (`src/server/services/organizations/*.ts`, all new)
Framework-agnostic, throw typed errors, accept `DbOrTransaction`, one op per file:
- `create-organization` — generate slug, insert `organization` + owner `member` in one `db.transaction`.
- `find-organization-by-slug`, `list-user-organizations`.
- `assert-organization-member` — select `member` by `(organizationId, userId)`; throw `OrganizationMembershipRequiredError` when absent; **return the membership** so a caller needing the role does not query twice. Every org-scoped service in PRs 02–09 calls this on entry; the `/org/[orgSlug]` layout resolves it once per request.
- `assert-organization-role` — layers on the above for owner/admin-only writes (delete workspace, change a member's role, connect/disconnect the GitHub App later). Enforce the last-owner guard here.
- `list-members`, `update-member-role`, `remove-member`.

### 4. Routes + UI (`src/app/org/`, new — mirror `01-organizations.md` → Routes)
- `org/new/page.tsx` + `components/create-workspace-form.tsx` — name → live slug preview.
- `org/[orgSlug]/layout.tsx` — resolve slug, call `assertOrganizationMember` once, set `activeOrganizationId` as a courtesy, render `notFound()` (not 403 — existence is information) for non-members, render the workspace sidebar.
- `org/[orgSlug]/page.tsx` — members view for now; redirects to pipelines once 02 lands.
- `org/[orgSlug]/actions.ts` — workspace server actions via `createAuthenticatedAction` (`src/server/action-helpers.ts`); grows with 02–07.
- `org/[orgSlug]/members/page.tsx` — list, invite link, role changes, remove.
- `org/[orgSlug]/settings/page.tsx` — name, logo (GitHub App section arrives in 04).
- `org/[orgSlug]/components/` — `org-sidebar.tsx`, `org-switcher.tsx`, `member-list.tsx`, `invite-link-panel.tsx`.
- Web UI rules: Phosphor icons only, semantic Tailwind tokens, shadcn primitives, `cursor-pointer` on clickables, thin server-component pages that delegate to sub-components.

### 5. Route enum + middleware
- `src/lib/enums/routes.ts` — add `OrgRoot = "/org"` and `OrgNew = "/org/new"`; redefine `Search` as a builder (see relocation); keep the enum import-free.
- `src/middleware.ts` — add `AppRoute.OrgRoot` to `PROTECTED_ROUTES` (currently `[AppRoute.Dashboard]`). Cookie-presence gate only; the layout is the real check.

### 6. Search relocation
- Move `src/app/dashboard/search/` → `src/app/org/[orgSlug]/search/`. The ~20 components move unchanged; the shell reads the organization from the layout instead of only `requireUser()`.
- `src/app/api/search/stream/route.ts` — add an `organizationId` query param, validate it through `assertOrganizationMember` before running the pipeline, change the rate-limit key from `userId` to `organizationId:userId` so one workspace's members share the budget.
- `src/app/dashboard/components/dashboard-sidebar.tsx` — remove the Search entry; add a "Workspaces" footer (workspaces the user belongs to + a "Create a workspace" link when none).
- Point the landing "For businesses" card (`audience-split-section.tsx`) at `AppRoute.OrgNew`.
- The `(you)` annotation on a searcher's own result row survives the move.

### 7. Tests
- `tests/unit/organizations/` — slug generation (`to-organization-slug`, including suffix de-dup and reserved-slug rejection) and the route builder. Follow `.claude/rules/testing.md` and nearby unit tests.

**No new env vars, no new packages** — the org plugin ships with the pinned `better-auth`.

---

## Verification

The user runs anything that needs the stack or the DB; agents never start servers or run db commands.

1. `bun run check` passes (lint, test, build, typecheck).
2. **User runs** `bun run db:generate` (expect three tables + one column) then `bun run db:migrate`.
3. Sign up with email → a `candidate_profile` still provisions and no `member` row exists.
4. Create a workspace → correct slug, an `owner` membership, `/org/<slug>` renders. Create a second with the same name → suffixed slug.
5. As a second user, hit `/org/<slug>` directly → **404, not 403**.
6. Generate an invite link, accept as the second user → a `member` row with the invited role; the first user **cannot demote the last owner**.
7. `/dashboard/search` is gone; `/org/<slug>/search` runs a query end to end including the SSE stream.
8. Run the same query from two members of one workspace in quick succession → the rate limit counts them together.
9. Reserved slug `new` is rejected by both the form and the action.

---

## Roadmap after PR 01 (context only — each is its own PR against its existing doc)

CRM track: `02` pipelines/leads → `03` calls. Assessment (take-home) track: `04` GitHub App + webhooks → `05` briefs + rubric (company builder) → `06` lifecycle (invite/disclose/accept, company-owned repo provisioning, submit, expire) → `07` activity/metrics + human review → `08` cited advisory model review. `04` and `02` can run in parallel once `01` lands.
