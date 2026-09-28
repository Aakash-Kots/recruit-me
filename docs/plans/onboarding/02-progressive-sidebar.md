# 02 — Progressive sidebar

## Goal

In a workspace still being set up by a hiring user, the sidebar only lists sections that have something in them. Items appear as the workspace reaches each milestone. "Skip tour" (03), or any viewer whose intent isn't hiring, gets the full sidebar.

## Depends on

- 01: `primaryIntent` and `onboardingTourDismissedAt` via `requireUserWithIntent`.

It also reuses:

- `buildWorkspaceNavGroups` (`src/lib/helpers/app-shell/build-workspace-nav-groups.ts`)
- `AppShell` (`src/shared-components/app-shell.tsx`) and `AppSidebar` (`src/shared-components/app-sidebar.tsx`)
- `AppNavItem` / `AppNavGroup` (`src/lib/types/app-shell.ts`)
- `buildOverviewSetupSteps` and `GetStartedBox`, the existing checklist, which stays the hub for "what's next"
- `findGithubInstallation` (`src/server/services/github-app/find-installation.ts`)

---

## 1. Milestones

Add a TS enum `WorkspaceMilestone` to `src/lib/enums/onboarding.ts`. It is never stored, so it has no pgEnum:

| Milestone | True when |
|---|---|
| `HasRole` | the workspace has any role |
| `HasDraftAssessment` | any role assessment is `draft` |
| `HasPublishedAssessment` | any role assessment is `active`, or any assessment has been sent |
| `HasSentAssessment` | any `assessment` row exists for the workspace |

`src/server/services/organizations/find-workspace-setup-progress.ts` returns `WorkspaceSetupProgress = { milestones: readonly WorkspaceMilestone[]; isGithubConnected: boolean }`.
- It runs four `exists` sub-selects in a single query, plus the GitHub installation lookup, in parallel.
- It is scoped by `organizationId` and takes no actor, because milestones are workspace facts.
- It must stay cheap: it runs on every workspace page render through the layout.
- `HasPublishedAssessment` is a ladder: sending needs a published assessment, so a sent one keeps the milestone. Un-publishing the only assessment afterwards must not hide Search. The rule lives in the pure `toWorkspaceMilestones` (`src/lib/helpers/onboarding/`).

`org-overview-panel.tsx` currently works out `hasRole`, `hasActiveRoleAssessment` and `isGithubConnected` from full lists, and hardcodes `hasSentAssessment: false`. It should read these from the progress service and keep its lists only for the rows it renders. `BuildOverviewSetupStepsInput` can then take `WorkspaceSetupProgress` directly.

## 2. Reveal map

`AppNavItem` gains `revealedBy?: WorkspaceMilestone` in `src/lib/types/app-shell.ts`. Omitted means always shown. The `tourId` field belongs to 03, which is the first thing to read it.

In `buildWorkspaceNavGroups`:

| Item | `revealedBy` |
|---|---|
| Overview | none |
| Roles | `HasRole` |
| Candidates | `HasSentAssessment` |
| Assessments | `HasSentAssessment` |
| Search | `HasPublishedAssessment` |
| Settings | none |

The Copilot card isn't a nav item. `AppSidebar` gets a `showCopilot: boolean` prop, computed the same way from `HasPublishedAssessment`. The ⌘J shortcut lives in the card, so it goes with it; `/copilot` still resolves when opened directly.

## 3. Filtering

`buildWorkspaceNavGroups({ workspace, visibility })` takes `NavVisibility`, a discriminated union:
- `{ type: NavVisibility.All }`
- `{ type: NavVisibility.Progressive, milestones }`

It filters items whose `revealedBy` isn't in `milestones` and drops groups left empty. For example, "Tools" disappears until Search appears.

`resolveNavVisibility({ intent, tourDismissedAt, milestones })` is a pure helper, unit tested. It returns `Progressive` only when the intent is hiring and the tour hasn't been dismissed. Otherwise it returns `All`.

**Breadcrumbs.** `AppShellHeader` works out its trail from `navGroups`. Hidden routes still resolve, since only the link is hidden, so the header should get the **unfiltered** groups and the sidebar the filtered ones. A deep link to `/candidates` before it's revealed then still gets a correct breadcrumb.

## 4. Wiring

- `src/app/org/[orgSlug]/layout.tsx` calls `requireUserWithIntent()` (01) and `findWorkspaceSetupProgress`, next to its existing fetches, and passes `progress` and `onboarding` into `AppShell`.
- The `AppShellContext.Workspace` branch of `AppShellProps` gains those two props. `AppShell` builds both nav sets and passes the filtered one to `AppSidebar`.

## 5. Fresh layout data

App Router layouts don't re-render on a soft `router.push`. The server actions that complete a milestone must refresh the router, or the new item won't appear until a hard reload. In `src/app/org/[orgSlug]/actions.ts`, these lack `refreshRouter: true` today:

- `createWorkspaceRole` (its form calls `router.refresh()` by hand; switch to the flag and drop the manual call)
- `addWorkspaceRoleAssessment`
- `issueRoleCandidateAssessment`
- `sendSearchAssessment`

`publishWorkspaceRoleAssessment` already refreshes.

Copilot can create roles and send assessments too. Its decisions run on the Hono server (`server/routes/copilot-ws.ts`), which can't refresh a Next router, so `useCopilotSocket` calls `router.refresh()` when an `ActionUpdated` frame arrives with status `Confirmed`.

## Tests

- `buildWorkspaceNavGroups`: `All` returns today's groups. `Progressive` with no milestones returns Overview + Settings. Each milestone reveals its items. Empty groups are dropped.
- `resolveNavVisibility`: hiring + not dismissed returns `Progressive`. Dismissed returns `All`. Assessment intent returns `All`.
- `buildOverviewSetupSteps`: existing tests adjusted to the new input shape.

## QA

1. A new workspace shows only Overview + Settings, and the checklist fills Overview.
2. Creating a role from the checklist makes Roles appear without a reload.
3. Creating an assessment reveals nothing new; the checklist moves on. Publishing it makes Search and the Copilot card appear.
4. Sending from Search makes Candidates and Assessments appear.
5. An existing workspace, or a user who picked Hiring while already a member, sees the full sidebar.
6. Opening `/org/<slug>/candidates` directly before it's revealed renders with a correct breadcrumb.
