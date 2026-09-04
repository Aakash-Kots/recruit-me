# 01 — Organizations — Execution Plan

Companion to [`01-organizations.md`](./01-organizations.md). That doc is the design (the *why* and the intended shape); this doc is the grounded, code-referenced build checklist an implementing agent follows. Where they differ, the verified detail here wins — it was checked against the current code and the installed `better-auth@1.4.22` plugin source (`node_modules/better-auth/dist/plugins/organization/`).

## Context

The in-house take-home ("assessment") system is fully designed but entirely unbuilt. The design lives as a numbered PR series in `docs/plans/business-platform/` (`01`–`09`). The take-home system is the **assessment track** (PRs `04`→`08`). That whole track sits on a business entity that does not exist today: the codebase is single-sided — every signed-in user is a candidate, `candidate_profile` is the hub, and there is no organization / member / role concept anywhere.

**Foundation first.** The take-home track cannot start until organizations exist, so PR 01 — Organizations — is built first. Downstream choices confirmed for later PRs (**company-owned repos**, **company brief builder**) already match the existing `04`/`05`/`06` docs, so no design-doc revisions are needed.

**Outcome of this PR:** a signed-in user can create a workspace, invite teammates, and land on a `/org/[orgSlug]` shell that every later PR hangs pages off. Recruiter search relocates into that shell. The candidate side is untouched — everyone still gets a `candidate_profile` at signup.

## Scope

PR 01 only. Later PRs (02 pipelines/leads → 08 model review) are the roadmap at the bottom; each is its own PR against its existing design doc. Do **not** pull assessment work forward.

## Environment note

This worktree has `node_modules` installed. Installed `better-auth` resolved to **1.4.22** (the `~1.4.18` range floated up; the README decision log already references 1.4.22).

---

## Decisions settled here

Each of these is either an open question in `01-organizations.md` or a place where the design doc is silent or self-contradictory. They are settled so the build does not stall on them; each is one line to reverse.

### D1. Who writes what: our services own `organization` and `member`; the plugin owns `invitation`

The design doc lists our own `create-organization`, `update-member-role`, `remove-member` services *and* adopts the plugin, without saying which path the app uses. Two writers of the same table is a bug farm, so:

- **Organization + member writes go through our services** (`src/server/services/organizations/`). They are framework-agnostic, transaction-composable, and reachable from Hono and Inngest later. Slug generation with de-dup needs a DB read loop, which only a service can own.
- **Invitation lifecycle goes through the plugin** (`auth.api.createInvitation`, `getInvitation`, `acceptInvitation`, `rejectInvitation`, `cancelInvitation`) called server-side from `actions.ts` with `headers: await headers()`. Expiry, status transitions, email matching, and the membership-limit check are exactly what the plugin is worth adopting for. Invitation *reads* for our pages are our own services (reads are cheap and keep pages off the auth API).
- **Lock the plugin's parallel write paths** so there is exactly one way to do each thing:
  - `allowUserToCreateOrganization: false` — the `/api/auth/organization/create` endpoint would otherwise accept any slug, including reserved ones, and skip our suffixing.
  - `disableOrganizationDeletion: true` — deletion semantics are an open question until `02`; no delete UI ships in this PR.
  - `organizationHooks.beforeUpdateOrganization` throws when `data.slug` is present — slugs are immutable (they are in every bookmarked URL) and our settings action never sends one, but the endpoint is public to owners/admins.
- Roles the plugin writes on accept (`invitation.role` → `member.role`) and roles our services write are the same three strings, so the two writers never disagree on values.

### D2. Layouts cannot hand data to pages — resolve the workspace once, memoized

The design doc says "the shell reads the organization from the layout". Next.js layouts cannot pass props to pages or nested server components. The repo already solves this for auth: `getUser` is `cache()`-wrapped and every server component repeats the gate for free. Do the same:

```ts
// src/server/organizations.ts  (import "server-only" — uses next/navigation)
export const requireWorkspace = cache(async (input: RequireWorkspaceInput): Promise<WorkspaceContext>)
```

It calls `requireUser()`, then `findOrganizationBySlug`, then `assertOrganizationMember`, and calls `notFound()` when either the organization or the membership is missing (existence is information — never a 403). Returns `{ organization, membership }`. The `[orgSlug]` layout calls it; so does every page/shell under it (`params` carries the slug everywhere), and the second call costs nothing.

### D3. Search rate limit keys on `organizationId` alone

The design doc's prose (`organizationId:userId`) contradicts its own verification step 8 ("two members of one workspace … counts them together"). A per-member key inside a workspace *multiplies* budget with headcount, which is the opposite of the stated intent. Key on `organizationId`. A candidate dogfooding their rank from a one-person workspace gets the same budget they have today.

### D4. `session.activeOrganizationId`: add the column, never write it ourselves

The plugin writes it itself on `acceptInvitation` (verified: `crud-invites.mjs` calls `setActiveOrganization` after creating the member), so the column must exist. Every plugin endpoint we call takes an explicit `organizationId`, so nothing of ours reads it and the layout does **not** set it — a session write per page render buys nothing. This answers the design doc's third open question: leave the column, drop the write.

### D5. No `sendInvitationEmail` option at all

The plugin guards every send with `if (ctx.context.orgOptions.sendInvitationEmail)`. Omitting the option *is* the no-op; a stub would be dead code. `09-operations.md` already records the notification gap and names this hook as the future call site.

### D6. Invitations are email-bound, so the "copyable link" needs a landing page and a fallback

Verified in `crud-invites.mjs`: `acceptInvitation`, `rejectInvitation`, and `getInvitation` all throw `FORBIDDEN` unless `session.user.email` equals `invitation.email` (case-insensitive). Consequences:

- The invite form takes an **email + role**. The inviter copies a link to `/org/join/[invitationId]`, which is where the invitee accepts.
- The invitee must sign in or sign up **with that email**. The join page says so plainly when the emails differ.
- The login flow has no return-path parameter today (`(auth)/login/page.tsx` reads only `error`), so an unauthenticated invitee who follows the link lands on `/dashboard` after signing in and loses the link. Rather than adding a redirect parameter to the auth terminal (a separate change), the **dashboard sidebar's Workspaces footer lists pending invitations addressed to the user's email** with an Accept link to the join page. A lost link is always recoverable from the dashboard. `09-operations.md` already describes this footer as the in-app stand-in for email.
- `join` becomes a reserved slug (see D8).

### D7. Role policy, made explicit

Matches the plugin's default access control (`access/statement.mjs`), which is what its invitation endpoint enforces regardless of what our UI shows:

| Action | Who |
|---|---|
| View members, view settings, search | any member |
| Invite, cancel invitation | owner, admin |
| Invite as / promote to **owner** | owner only (plugin throws `YOU_ARE_NOT_ALLOWED_TO_INVITE_USER_WITH_THIS_ROLE` for admins) |
| Change a member's role, remove a member | owner, admin; an admin cannot touch an owner |
| Leave the workspace | any member, unless they are the last owner |
| Rename, change logo | owner, admin |
| Delete workspace | nobody in this PR (D1) |

`assertOrganizationRole` takes `{ userId, organizationId, allowedRoles }` and is what our services use for the owner/admin rows; the last-owner guard lives inside `update-member-role` and `remove-member` because it needs the member count, not just the caller's role.

### D8. Slugs

- **Base slug** is pure: lower-case, ASCII letters/digits/hyphens, collapse runs, trim hyphens, cap at 48 characters, fall back to `workspace` when nothing survives (`src/lib/helpers/organizations/to-organization-slug.ts`).
- **De-dup** is pure given the taken set: `resolveUniqueOrganizationSlug({ base, takenSlugs })` returns `base`, else `base-2`, `base-3`, … (`src/lib/helpers/organizations/resolve-unique-organization-slug.ts`). The service supplies `takenSlugs` from one query (`slug = base OR slug LIKE base-%`).
- **Reserved slugs** live in `src/lib/constants/organizations.ts` as `ORGANIZATION_RESERVED_SLUGS`: `new`, `join`, `api`, `settings`, `members`, `search`. Reserved because each is, or could plausibly become, a static segment under `/org/`. `createOrganizationSchema` takes `{ name }` and refines on the *derived* base slug, so the form's live preview and the action reject the same names. The service checks again after suffixing (a suffixed slug can never be reserved, but the check is one line and the invariant belongs to the writer).
- A concurrent create that loses the unique index race maps the Postgres unique violation to `OrganizationSlugTakenError`; the form tells the user to try again. No service in the repo catches a unique violation today: detect it as `error instanceof DatabaseError && error.code === "23505"` (`DatabaseError` from `pg`, already a dependency) in `src/server/services/organizations/helpers.ts`, since `02`'s `create-lead` needs the same check for `LeadAlreadyInPipelineError`.

### D9. Add a tiny `/org` index page

The middleware protects the `/org` prefix but the design doc gives `/org` itself no page. `src/app/org/page.tsx` redirects: no workspaces → `/org/new`; otherwise → the user's first workspace by `member.createdAt`. Without it `/org` is a 404 behind a login gate, which is a confusing first impression for the landing page's "For businesses" CTA.

### D10. Workspace deletion: hard cascade stays the schema default; no delete path ships

Unchanged from the design doc's recommendation. Revisit before `02` writes the first lead.

---

## Verified plugin column shapes (`better-auth@1.4.22`)

Checked against `node_modules/better-auth/dist/plugins/organization/schema.mjs`. Declare these by hand in `src/server/db/schema.ts` in the existing `/* Auth tables (Better Auth) */` section, and register all three in the `drizzleAdapter` `schema` map in `src/server/auth-config.ts` (keys `organization`, `member`, `invitation` — the plugin's default model names, so no `schema` option on the plugin itself). **`member.role` and `invitation.role` are `text`, not `pgEnum`** — the plugin owns the write. None of the three tables carry `updatedAt` (the plugin never updates them), matching the precedent that the auth tables have no `$onUpdate`. IDs are `text` primary keys the plugin supplies; our `create-organization` service supplies its own with `crypto.randomUUID()`.

**`organization`** — `id` text pk; `name` text notNull; `slug` text notNull unique; `logo` text (nullable); `metadata` text (nullable — the plugin stores a JSON string); `createdAt` timestamp notNull defaultNow.

**`member`** — `id` text pk; `organizationId` text notNull → `organization.id` (cascade); `userId` text notNull → `user.id` (cascade); `role` text notNull; `createdAt` timestamp notNull defaultNow. Indexes: `uniqueIndex("member_org_user_idx")` on `(organizationId, userId)`, `index("member_user_idx")` on `userId`.

**`invitation`** — `id` text pk; `organizationId` text notNull → `organization.id` (cascade); `email` text notNull; `role` text notNull; `status` text notNull default `"pending"` (plugin values: `pending` / `accepted` / `rejected` / `canceled`); `teamId` text (nullable); `inviterId` text notNull → `user.id` (cascade); `expiresAt` timestamp notNull; `createdAt` timestamp notNull defaultNow. Index: `index("invitation_org_status_idx")` on `(organizationId, status)` for the pending list; `index("invitation_email_idx")` on `email` for the dashboard footer.

> **Two additions vs the design doc:** `invitation` needs **`teamId`** (nullable — the plugin's schema always carries it even when the teams feature is off) and **`createdAt`**, both of which `01-organizations.md`'s prose omitted. Without them the adapter insert fails, the same failure mode the `account.refresh_token_expires_at` comment in `schema.ts` records.

**`session`** — add `activeOrganizationId: text("active_organization_id")`, nullable, to the existing `session` table.

- After editing `schema.ts`: **tell the user** to run `bun run db:generate` then `bun run db:migrate`. Never run db commands autonomously; never hand-write a migration.

---

## Implementation

Ordered so `bun run check` can pass after each step. Match existing patterns: service folders with one op per file, typed errors in `src/lib/errors/<domain>.ts`, enums in `src/lib/enums/<domain>.ts`, all Zod schemas in `src/lib/schemas.ts` (import from `zod/v4`), pages as thin shells, section dividers everywhere.

### Step 1 — Schema, row types, auth wiring

- `src/server/db/schema.ts` — `organization`, `member`, `invitation` (shapes above) + `session.activeOrganizationId`. Every import needed (`pgTable`, `text`, `timestamp`, `index`, `uniqueIndex`) already exists.
- `src/server/db/types.ts` — `Organization`, `OrganizationMember`, `OrganizationInvitation` via `InferSelectModel`.
- `src/server/auth-config.ts` — `import { bearer, organization } from "better-auth/plugins"`; add to `plugins`:
  ```ts
  organization({
    allowUserToCreateOrganization: false,
    disableOrganizationDeletion: true,
    organizationHooks: {
      beforeUpdateOrganization: async ({ organization }) => {
        if (organization.slug !== undefined) throw new APIError("BAD_REQUEST", { message: "Workspace slugs cannot change" });
      },
    },
  })
  ```
  (`APIError` from `better-auth/api`.) Register the three tables in the adapter `schema` map. Leave `authDatabaseHooks` untouched.
- `src/lib/auth-client.ts` — `import { organizationClient } from "better-auth/client/plugins"`; add `plugins: [organizationClient()]`. Nothing in this PR calls the client-side org hooks (all writes are server actions), but the client plugin is what makes `useSession` carry `activeOrganizationId` and it costs nothing. If review prefers not to ship an unused plugin, drop it — the server works without it.

### Step 2 — Enums, errors, constants, schemas, types

- `src/lib/enums/organizations.ts` (new) — `OrganizationRole { Owner = "owner", Admin = "admin", Member = "member" }`, `InvitationStatus { Pending = "pending", Accepted = "accepted", Rejected = "rejected", Canceled = "canceled" }` (both TS-only mirrors of plugin text values — recorded deviation from the two-copies rule), `OrgSection { Members = "members", Settings = "settings", Search = "search" }`.
- `src/lib/enums/routes.ts` — add `OrgRoot = "/org"`, `OrgNew = "/org/new"`, `OrgJoin = "/org/join"`; **delete `Search`** (an enum member cannot be a builder; every former use gets the builder below). `SearchStream` stays.
- `src/lib/constants/organizations.ts` (new) — `ORGANIZATION_RESERVED_SLUGS`, `ORGANIZATION_NAME_MAX_CHARACTERS = 64`, `ORGANIZATION_SLUG_MAX_CHARACTERS = 48`, `ORGANIZATION_INVITATION_ROLES: readonly OrganizationRole[]` (all three; the plugin decides who may grant owner).
- `src/lib/constants/search-terminal.ts` — `SEARCH_ORGANIZATION_PARAM = "org"` (the stream's organization query parameter).
- `src/lib/errors/organizations.ts` (new) — `OrganizationNotFoundError` (extends `NotFoundError`, code `ORGANIZATION_NOT_FOUND`), `OrganizationMembershipRequiredError` (extends `ForbiddenError`, code `ORGANIZATION_MEMBERSHIP_REQUIRED`), `OrganizationRoleRequiredError` (extends `ForbiddenError`, code `ORGANIZATION_ROLE_REQUIRED`), `OrganizationSlugTakenError` (code `ORGANIZATION_SLUG_TAKEN`), `OrganizationLastOwnerError` (code `ORGANIZATION_LAST_OWNER` — demoting or removing the only owner), `OrganizationMemberNotFoundError` (extends `NotFoundError`).
- `src/lib/schemas.ts` — new `/* Organizations */` section: `createOrganizationSchema` (`{ name }`, trimmed, 1–64 chars, refined via `toOrganizationSlug` against the reserved list), `updateOrganizationSchema` (`{ organizationId, name, logo }`, logo an `https` URL or null), `inviteMemberSchema` (`{ organizationId, email, role: z.enum(OrganizationRole) }`), `updateMemberRoleSchema` (`{ organizationId, memberId, role }`), `removeMemberSchema` (`{ organizationId, memberId }`), `invitationIdSchema` (`{ invitationId }`), `organizationIdSchema` (`{ organizationId }`). Types via `z.infer`.
- `src/lib/types/organizations.ts` (new) — `WorkspaceSummary = { id; name; slug; role: OrganizationRole }` (what sidebars and the switcher render), `PendingInvitationSummary = { id; organizationName; organizationSlug; role; expiresAt }` (dashboard footer and join page), `WorkspaceContext = { organization: Organization; membership: OrganizationMember }` — this last one imports server row types, which `src/lib/types/` does not do today; put it in `src/server/organizations.ts` beside `requireWorkspace` instead, as `src/server/auth.ts` keeps its types local.

### Step 3 — Pure helpers (unit-tested)

- `src/lib/helpers/organizations/to-organization-slug.ts` — name → base slug (D8).
- `src/lib/helpers/organizations/resolve-unique-organization-slug.ts` — `{ base, takenSlugs }` → first free slug (D8).
- `src/lib/helpers/routes/build-org-route.ts` — `buildOrgRoute({ slug, section? })` → `/org/<slug>` or `/org/<slug>/<section>`; `buildOrgJoinRoute({ invitationId })` → `/org/join/<id>`. Keeps `AppRoute` import-free for the Edge middleware.
- `src/lib/helpers/search/build-search-url.ts` — widen `route: AppRoute` to `route: string` (the page route is now built, not enumerated); add optional `organizationId?: string` that appends `SEARCH_ORGANIZATION_PARAM`.
- `src/lib/helpers/search/build-intent-tokens.ts` — gains a `searchRoute: string` input instead of hard-coding `AppRoute.Search`; callers pass the workspace's search route.

### Step 4 — Services (`src/server/services/organizations/`, all new)

Framework-agnostic, `database?: DbOrTransaction`, typed errors, one op per file. Every org-scoped op calls `assertOrganizationMember` first.

| File | Contract |
|---|---|
| `assert-organization-member.ts` | `{ organizationId, userId }` → `OrganizationMember`; throws `OrganizationMembershipRequiredError`. |
| `assert-organization-role.ts` | `{ organizationId, userId, allowedRoles }` → `OrganizationMember`; calls the above, throws `OrganizationRoleRequiredError`. |
| `find-organization-by-slug.ts` | `{ slug }` → `Organization | null`. Not an assert: the layout turns null into `notFound()`. |
| `list-user-organizations.ts` | `{ userId }` → `WorkspaceSummary[]` ordered by `member.createdAt`. Used by both sidebars, the switcher, and `/org`. |
| `create-organization.ts` | `{ userId, name }` → `Organization`. One transaction: read taken slugs, resolve, insert `organization` + owner `member`; unique violation → `OrganizationSlugTakenError`. |
| `update-organization.ts` | `{ userId, organizationId, name, logo }` → `Organization`; owner/admin. |
| `list-members.ts` | `{ userId, organizationId }` → members joined to `user` (`{ memberId, userId, name, email, image, role, joinedAt }` — declare `WorkspaceMemberRow` in `src/lib/types/organizations.ts`). |
| `update-member-role.ts` | `{ userId, organizationId, memberId, role }`; owner/admin; an admin may not change an owner or grant owner; refuses to demote the last owner (`OrganizationLastOwnerError`). |
| `remove-member.ts` | `{ userId, organizationId, memberId }`; self-removal allowed for any role; otherwise owner/admin and an admin may not remove an owner; refuses to remove the last owner. |
| `list-pending-invitations.ts` | `{ userId, organizationId }` → pending, unexpired invitations for the invite panel. |
| `list-pending-invitations-for-email.ts` | `{ email }` → `PendingInvitationSummary[]` for the dashboard footer (case-insensitive, unexpired, `pending` only). |

Invitation writes are **not** services (D1). `src/app/org/[orgSlug]/actions.ts` calls `auth.api.createInvitation` / `cancelInvitation`; `src/app/org/join/[invitationId]/actions.ts` calls `auth.api.acceptInvitation` / `rejectInvitation`. The plugin's `APIError` is not an `AppError`, so each action catches it and rethrows a typed error (`InvitationRejectedByAuthError` with the plugin's message) so `createAuthenticatedAction` maps it into `ActionResult` rather than surfacing a 500.

### Step 5 — Server-side workspace resolution

- `src/server/organizations.ts` (new, `import "server-only"`) — `requireWorkspace` per D2. Also `requireWorkspaceRole({ slug, allowedRoles })` for the settings page, which calls `notFound()` for non-members and `redirect(buildOrgRoute({ slug }))` for members without the role (a member who lands on settings by URL is bounced to the overview, not shown a 404: they know the workspace exists).

### Step 6 — Route enum + middleware

- `src/middleware.ts` — `PROTECTED_ROUTES` becomes `[AppRoute.Dashboard, AppRoute.OrgRoot]`.
- `tests/unit/auth/middleware.test.ts` — add "a route under `/org` without a session redirects to login".

### Step 7 — Routes + UI

```text
src/app/org/
├── page.tsx                                  D9 redirect
├── new/
│   ├── page.tsx                              thin shell
│   ├── actions.ts                            createWorkspace
│   └── components/create-workspace-form.tsx  name input, live slug preview, reserved-name error
├── join/[invitationId]/
│   ├── page.tsx                              thin shell → join-invitation-panel
│   ├── actions.ts                            acceptInvitation, declineInvitation
│   └── components/join-invitation-panel.tsx  org name, role, accept/decline; email-mismatch state
└── [orgSlug]/
    ├── layout.tsx                            requireWorkspace → SidebarProvider + OrgSidebar
    ├── page.tsx                              overview: member count + links (02 redirects it to pipelines)
    ├── actions.ts                            updateWorkspace, inviteMember, cancelInvitation, updateMemberRole, removeMember, leaveWorkspace
    ├── members/page.tsx                      → member-list + invite-link-panel
    ├── settings/page.tsx                     requireWorkspaceRole(owner|admin) → workspace-settings-form
    ├── search/page.tsx                       moved from dashboard; passes orgSlug through
    ├── search/components/*                   moved unchanged except the three files noted below
    └── components/
        ├── org-sidebar.tsx                   Overview / Members / Search / Settings(role-gated) + footer
        ├── org-switcher.tsx                  every workspace + "Create a workspace" + "My profile" (→ /dashboard)
        ├── member-list.tsx                   rows, role select (optimistic), remove/leave
        ├── invite-link-panel.tsx             email + role form → shows copyable /org/join/<id>; pending list with cancel
        └── workspace-settings-form.tsx       name, logo
```

- **`[orgSlug]/layout.tsx`** mirrors `dashboard/layout.tsx`: `requireWorkspace`, `listUserOrganizations` for the switcher, `SidebarProvider`/`SidebarInset`/`SidebarTrigger`. `OrgSidebar` is a client component taking `{ workspace: WorkspaceSummary; workspaces: WorkspaceSummary[] }` and uses `usePathname` for the active state, like the dashboard sidebar.
- **Search relocation.** `git mv src/app/dashboard/search src/app/org/[orgSlug]/search`. Three files change: `page.tsx` receives `params` and passes `orgSlug` to the shell; `search-terminal-shell.tsx` calls `requireWorkspace({ slug })` instead of `getUser`, builds `searchRoute` with `buildOrgRoute` and the stream URL with `organizationId`, and passes both down; `search-terminal.tsx` takes `searchRoute` and uses it for `router.push` and `buildIntentTokens`. Every `@/app/dashboard/search/...` import inside the moved tree is rewritten to the new path. `viewerUserId` and the `(you)` annotation are untouched.
- **`src/app/api/search/stream/route.ts`** — read `SEARCH_ORGANIZATION_PARAM`; missing → 400; `assertOrganizationMember({ organizationId, userId })` → `OrganizationMembershipRequiredError` becomes a 404 response (same reasoning as the layout); rate limiter key becomes `organizationId` (D3); `RunSearchStreamInput` gains `organizationId` and drops nothing else.
- **Candidate dashboard.** `dashboard/layout.tsx` also loads `listUserOrganizations` and `listPendingInvitationsForEmail`; `dashboard-sidebar.tsx` drops the Search nav item (and the `MagnifyingGlass` import) and gains a `WorkspacesFooter` sub-component: workspace links, pending-invitation Accept links, and "Create a workspace" when there are none. `NavItem.route` narrows to the three remaining routes.
- **Landing.** `audience-split-section.tsx`: `AudienceCardProps` gains `href: string`; candidates keep the features anchor, businesses point at `AppRoute.OrgNew`; the button renders a `next/link` `Link` instead of the anchor.
- Web UI rules apply throughout: Phosphor icons, semantic tokens, shadcn primitives (`Input`, `Label`, `Button`, `Card`, `Badge`, `Separator`, `Alert` are installed; a role picker needs `bunx shadcn@latest add select` and a confirm-remove needs `dialog` — **ask before installing**, or use a native `<select>` styled with tokens and an inline confirm step if the user prefers no new primitives), `cursor-pointer`, optimistic role changes with rollback.

### Step 8 — Tests (`tests/unit/organizations/`)

- `to-organization-slug.test.ts` — casing, punctuation, whitespace runs, leading/trailing hyphens, unicode fallback, length cap.
- `resolve-unique-organization-slug.test.ts` — free base, `-2` on one collision, skips to the first gap, handles a taken set containing unrelated prefixes.
- `build-org-route.test.ts` — root, each section, join route.
- `create-organization-schema.test.ts` — reserved names rejected (`New`, `join`, `  api  `), ordinary names accepted, length cap (follows `tests/unit/candidate-profile/candidate-profile-details-schema.test.ts`).
- `tests/unit/auth/middleware.test.ts` — `/org/*` gated.
- `tests/unit/search/build-intent-tokens.test.ts` does not exist today; if one is added for the new `searchRoute` input, keep it to the route argument.

**No new env vars, no new packages** — the org plugin ships with the pinned `better-auth`. New shadcn primitives (if any) are the only install and need the user's say-so.

---

## Files added / changed (delta from the design doc's table)

| Path | Change |
|---|---|
| `src/server/organizations.ts` | **new** — `requireWorkspace`, `requireWorkspaceRole` (D2) |
| `src/server/services/organizations/` | as in the design doc **plus** `update-organization`, `list-pending-invitations`, `list-pending-invitations-for-email`; **minus** nothing — but no invitation-write service (D1) |
| `src/lib/helpers/organizations/resolve-unique-organization-slug.ts` | **new** — pure de-dup (D8) |
| `src/lib/constants/organizations.ts` | **new** — reserved slugs, limits |
| `src/lib/types/organizations.ts` | **new** — view models for sidebars, member rows, pending invitations |
| `src/lib/enums/organizations.ts` | `InvitationStatus` alongside `OrganizationRole`, `OrgSection` |
| `src/lib/enums/routes.ts` | `OrgRoot`, `OrgNew`, `OrgJoin`; `Search` **removed** |
| `src/lib/helpers/search/build-search-url.ts`, `build-intent-tokens.ts` | route becomes an input; organization param |
| `src/app/org/page.tsx` | **new** — D9 redirect |
| `src/app/org/join/[invitationId]/**` | **new** — D6 |
| `src/app/org/[orgSlug]/components/workspace-settings-form.tsx` | **new** |
| `src/app/(landing)/components/audience-split-section.tsx` | per-card `href` |

Everything else matches the design doc's table.

---

## Verification

The user runs anything that needs the stack or the DB; agents never start servers or run db commands.

1. `bun run check` passes (lint, test, build, typecheck).
2. **User runs** `bun run db:generate` (expect three tables, one column, and the four indexes) then `bun run db:migrate`.
3. Sign up with email → a `candidate_profile` still provisions and no `member` row exists.
4. Create a workspace → correct slug, an `owner` membership, `/org/<slug>` renders. Create a second with the same name → suffixed `-2` slug.
5. As a second user, hit `/org/<slug>` directly → **404, not 403**. Hit `/org/<slug>/settings` as a `member` → redirected to the overview.
6. Invite the second user's email as `member`; copy the link; open it as the second user → accept → a `member` row with role `member`, `session.activeOrganizationId` set by the plugin. Open the same link as a third user → the email-mismatch state, no membership. Sign in as the second user without the link → the dashboard footer shows the pending invitation.
7. The first user cannot demote themselves while sole owner; after promoting the second user to owner, they can.
8. `/dashboard/search` is a 404; `/org/<slug>/search` runs a query end to end including the SSE stream; the stream without an `org` parameter is a 400; with another workspace's id it is a 404.
9. Run the same query from two members of one workspace in quick succession → the rate limit counts them together.
10. Reserved names (`new`, `Join`, `settings`) are rejected by both the form preview and the action.
11. `POST /api/auth/organization/create` and `/organization/delete` are refused; `/organization/update` with a `slug` is refused.

---

## Roadmap after PR 01 (context only — each is its own PR against its existing doc)

CRM track: `02` pipelines/leads → `03` calls. Assessment (take-home) track: `04` GitHub App + webhooks → `05` briefs + rubric (company builder) → `06` lifecycle (invite/disclose/accept, company-owned repo provisioning, submit, expire) → `07` activity/metrics + human review → `08` cited advisory model review. `04` and `02` can run in parallel once `01` lands.

What `02` will expect from this PR, so nothing here paints it in: `requireWorkspace` on every org page, `assertOrganizationMember` at the top of every org service, `src/app/org/[orgSlug]/actions.ts` as the single actions file that grows, `buildOrgRoute` with a growing `OrgSection`, and the search result card (`candidate-card-header.tsx`) living under the workspace so the Shortlist control can reach the organization.
