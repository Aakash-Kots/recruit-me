# 01 — Organizations

## Goal

Give the platform a business entity. A user can create a workspace, invite teammates, and land on a `/org/[orgSlug]` shell that every later PR in this series hangs pages off. Recruiter search moves into that shell.

Nothing about the candidate side changes: every user still gets a `candidate_profile` at signup, and a workspace member who never fills theirs in simply has an empty one.

## Depends on

Nothing in this series. `01-foundations.md` in the search pipeline deferred roles with the note that the reversal was "a nullable column with `default 'candidate'`". This PR re-verifies that assessment and takes a cheaper route: **no role column at all**.

---

## Why membership, not a role

Every table in the search pipeline keys off `candidateProfile.id`. None reads a role. The only question a role column would answer — "is this person a business user?" — is answered more precisely by "does this person belong to a workspace?", and that answer can be true *and* the person can still be a candidate. A founder who codes is both, and a role column would force them to be one.

So:

- `user` is untouched. The signup hook in `src/server/auth-hooks.ts` still provisions a candidate profile for everyone.
- A workspace is an `organization` row. Membership is a `member` row with a role.
- "Business user" is a query, not a column.

---

## The Better Auth organization plugin

The pinned `better-auth@1.4.22` ships an `organization` plugin under `better-auth/plugins`. It supplies organizations, members, invitations, an active-organization pointer on the session, role checks, and a matching client plugin. Using it costs no new dependency.

What it dictates, and what it does not:

- **It dictates table and column names.** `organization` (`id`, `name`, `slug`, `logo`, `metadata`, `createdAt`), `member` (`id`, `organizationId`, `userId`, `role`, `createdAt`), `invitation` (`id`, `organizationId`, `email`, `role`, `status`, `expiresAt`, `inviterId`), and a nullable `activeOrganizationId` on `session`. These are declared in `src/server/db/schema.ts` by hand, exactly as the four existing auth tables are, and registered in the adapter's `schema` map in `src/server/auth-config.ts`. **Verify the column list against the pinned version's plugin source before generating the migration** — the shape drifted between 1.2 and 1.4.
- **It writes `member.role` as plain text**, so the column is `text`, not a `pgEnum`. `OrganizationRole` in `src/lib/enums/organizations.ts` (`Owner = "owner"`, `Admin = "admin"`, `Member = "member"`) mirrors the plugin's defaults and is what app code compares against. This is a recorded deviation from the two-copies rule, for the same reason the Better Auth tables have no `$onUpdate`: the plugin owns the writes.
- **It does not do authorization inside our services.** Services are framework-agnostic and cannot call `auth.api.hasPermission`. Every service that touches organization data takes `{ userId, organizationId }` and calls `assertOrganizationMember` (below) first. The plugin's checks guard the auth endpoints; ours guard the data.
- **Invitation emails do not exist.** The plugin calls a `sendInvitationEmail` hook; with no provider in the stack, the hook writes nothing and the invite is a link the inviter copies. `09-operations.md` records the gap.

### Membership assertion

```ts
// src/server/services/organizations/assert-organization-member.ts
export async function assertOrganizationMember(
  input: AssertOrganizationMemberInput,
): Promise<OrganizationMembership>
```

Select from `member` by `(organizationId, userId)`; throw `OrganizationMembershipRequiredError` (a `ForbiddenError` subclass with a stable code) when absent. Returns the membership so a caller that also needs the role does not query twice. Every organization-scoped service in PRs 02–09 calls this on entry, and pages resolve it once in the `/org/[orgSlug]` layout.

`assertOrganizationRole` layers on it for the few writes that are owner-or-admin only: deleting a workspace, changing another member's role, connecting or disconnecting the GitHub App.

---

## Schema changes

```ts
export const organization = pgTable("organization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  metadata: text("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const member = pgTable(
  "member",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("member_org_user_idx").on(table.organizationId, table.userId),
    index("member_user_idx").on(table.userId),
  ],
);
```

`invitation` follows the plugin's shape. `session` gains `activeOrganizationId: text("active_organization_id")`, nullable, unused by our pages (the slug in the URL is authoritative) but required by the plugin.

Slugs are generated from the name at creation, lower-cased, de-duplicated with a numeric suffix, and never changed afterwards: they are in every URL a member has bookmarked or pasted. Reserved slugs (`new`, `settings`, `api`) are rejected by the schema in `src/lib/schemas.ts`.

Row types `Organization`, `OrganizationMember`, `OrganizationInvitation` go in `src/server/db/types.ts`.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`. Never run these autonomously.

---

## Routes

```text
src/app/org/
├── new/
│   ├── page.tsx                      create a workspace (name → slug preview)
│   └── components/create-workspace-form.tsx
└── [orgSlug]/
    ├── layout.tsx                    membership gate + workspace sidebar
    ├── page.tsx                      redirects to pipelines once 02 lands; until then, members
    ├── actions.ts                    the workspace's server actions (grows with 02–07)
    ├── members/page.tsx              list, invite link, role changes, remove
    ├── settings/page.tsx             name, logo; GitHub App section arrives in 04
    ├── search/page.tsx               the recruiter search terminal, relocated
    └── components/
        ├── org-sidebar.tsx
        ├── org-switcher.tsx          every workspace the user belongs to
        ├── member-list.tsx
        └── invite-link-panel.tsx
```

`AppRoute` gains `OrgRoot = "/org"`, `OrgNew = "/org/new"`, and a set of *builders* in `src/lib/helpers/routes/build-org-route.ts` for slug-parameterised paths (`buildOrgRoute({ slug, section: OrgSection.Search })`). The enum stays import-free for the Edge middleware; the builder is what pages and links use.

`src/middleware.ts` adds `AppRoute.OrgRoot` to `PROTECTED_ROUTES`. As with `/dashboard`, the middleware proves a cookie exists and the layout proves it resolves.

The `[orgSlug]` layout resolves the slug, calls `assertOrganizationMember`, and renders `notFound()` — not a 403 — when the user is not a member. A 403 confirms the workspace exists to someone who guessed its slug.

### The search relocation

`src/app/dashboard/search/` moves to `src/app/org/[orgSlug]/search/`. The twenty components move with it unchanged; the shell reads the organization from the layout instead of only `requireUser()`. `AppRoute.Search` is redefined as a builder, the dashboard sidebar loses its Search entry, and `/api/search/stream` gains an `organizationId` query parameter that it validates through `assertOrganizationMember` before running the pipeline. The stream's rate limit key changes from `userId` to `organizationId:userId` so one workspace cannot exhaust a shared budget through many members.

The `(you)` annotation on a searcher's own result row survives the move and is now the honest answer to "can a founder see how they rank": yes, from inside their workspace.

### Candidate dashboard

`src/app/dashboard/components/dashboard-sidebar.tsx` gains a "Workspaces" footer: the list of workspaces the user belongs to, and a "Create a workspace" link when there are none. The landing page's "For businesses" card in `audience-split-section.tsx` finally points somewhere: `AppRoute.OrgNew`.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `organization`, `member`, `invitation`; `session.activeOrganizationId` |
| `src/server/db/types.ts` | three row types |
| `src/server/auth-config.ts` | `organization()` plugin; register the three tables in the adapter schema |
| `src/lib/auth-client.ts` | `organizationClient()` plugin |
| `src/lib/enums/organizations.ts` | **new** — `OrganizationRole`, `OrgSection` |
| `src/lib/errors/organizations.ts` | **new** — `OrganizationNotFoundError`, `OrganizationMembershipRequiredError`, `OrganizationRoleRequiredError`, `OrganizationSlugTakenError` |
| `src/lib/schemas.ts` | `createOrganizationSchema`, `inviteMemberSchema`, `updateMemberRoleSchema` |
| `src/lib/helpers/organizations/to-organization-slug.ts` | **new** — pure, unit-tested |
| `src/lib/helpers/routes/build-org-route.ts` | **new** — slug-parameterised route builder |
| `src/server/services/organizations/*.ts` | **new** — `create-organization`, `find-organization-by-slug`, `list-user-organizations`, `assert-organization-member`, `assert-organization-role`, `list-members`, `update-member-role`, `remove-member` |
| `src/app/org/new/`, `src/app/org/[orgSlug]/` | **new** — see Routes |
| `src/app/dashboard/search/` | **moved** to `src/app/org/[orgSlug]/search/` |
| `src/app/api/search/stream/route.ts` | organization gate, new rate-limit key |
| `src/app/dashboard/components/dashboard-sidebar.tsx` | Search entry removed; Workspaces footer |
| `src/lib/enums/routes.ts` | `OrgRoot`, `OrgNew`; `Search` becomes a builder |
| `src/middleware.ts` | protect `/org` |
| `tests/unit/organizations/` | slug generation, route builder |

No new environment variables. No new packages.

---

## Key decisions

**The plugin over a hand-rolled entity.** Invitations with expiry, role transitions, and the client-side hooks are precisely the boring code that is easy to get subtly wrong. The cost is table shapes we do not control, which is a cost this repo already pays for the four auth tables.

**Slug in the URL, not active organization in the session.** Shareable, and it removes a whole class of "which workspace am I in" bugs. The plugin's `activeOrganizationId` is set by the layout as a courtesy to plugin endpoints and never read by our code.

**`notFound()` for non-members.** Existence is information.

**Search moves.** The strongest argument against — candidates dogfooding their own rank — survives because a candidate can create a workspace. The argument for is that the next PR attaches shortlist to the result card, and shortlist without a workspace is meaningless.

---

## Rejected alternatives

- **A `role` column on `user`.** Forces a person to be one thing. Every downstream table would then need to know which thing, and the search pipeline already keys off `candidateProfile.id` on the assumption that everyone has one.
- **A separate business signup.** A second auth flow for a product with one `user` table is a second thing to maintain and a wrong door for the founder who signed up as a candidate first. `/org/new` is reachable from anywhere a signed-in user is.
- **Route group `(business)` with unslugged paths.** See the decision above.
- **Keeping search at `/dashboard/search` and gating only shortlist.** Viable, and it is the reversal recorded in the README. Rejected here because it leaves the recruiter product split across two navigation trees.

---

## Verification

1. `bun run check` passes.
2. `bun run db:generate` emits three tables and one column; `bun run db:migrate` applies. *(User runs these.)*
3. Sign up with email; confirm a candidate profile still provisions and no `member` row exists.
4. Create a workspace; confirm the slug, the `owner` membership, and that `/org/<slug>` renders. Create a second with the same name; confirm the suffixed slug.
5. Sign in as a second user and hit `/org/<slug>` directly; confirm a 404, not a 403.
6. Generate an invite link, accept it as the second user; confirm a `member` row with the invited role, and that the first user cannot demote the last owner.
7. Confirm `/dashboard/search` is gone and `/org/<slug>/search` runs a query end to end, including the SSE stream.
8. Run the same query from two members of one workspace in quick succession; confirm the rate limit counts them together.
9. Reserved slug `new` is rejected by the form and by the action.

---

## Open questions

- **Who may create a workspace?** Anyone, for now. See the README.
- **Should a workspace be deletable by its owner, and what happens to leads and assessments?** Cascade is the honest default and is what the schema does. A soft delete would need a `deletedAt` and every query to filter on it. Decide before `02` writes the first lead.
- **Is `activeOrganizationId` worth keeping in sync at all?** It is written for the plugin's benefit only. If no plugin endpoint we call reads it, drop the write and leave the column.
