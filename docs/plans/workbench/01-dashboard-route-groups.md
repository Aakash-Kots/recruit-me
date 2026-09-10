# 01 — Dashboard Route Groups

## Goal

Split `src/app/dashboard/` into two route groups, so a full-viewport page can live under `/dashboard` without the sidebar around it. `src/app/dashboard/layout.tsx` keeps only the auth gate. The sidebar chrome moves to `src/app/dashboard/(shell)/layout.tsx`, and every existing page moves under `(shell)/` with it.

This is a pure restructure. No URL changes and nothing looks different. A reviewer should see about 41 renames, 18 files that each change one to five import lines, one rewritten layout and one new layout. `02` then adds `(workbench)/` next to `(shell)/`.

## Depends on

Nothing.

---

## Why a route group

A Next.js layout always wraps everything under it. `src/app/dashboard/layout.tsx` currently does two jobs at once:

1. **The gate.** It calls `getUser()` and redirects to `AppRoute.Login` when the session does not resolve. The middleware only proves that a cookie was sent.
2. **The chrome.** `SidebarProvider`, `DashboardSidebar`, a sticky 56px header with `SidebarTrigger`, and a padded content column. It also runs three queries only the sidebar needs: `findProfileSearchability`, `listUserOrganizations` and `listPendingInvitationsForEmail`.

The workbench (`02`) needs job 1 and must not get job 2. Its surface is a full-height, three-pane layout with a 40px header of its own. It cannot sit inside `px-6 py-10` next to a sidebar.

A route group is the only way to escape a parent layout's chrome without changing the URL. So the chrome moves one level down, into a group that every existing page joins, and the gate stays where it is.

## Route-group semantics that matter here

- **A `(name)` folder is left out of the URL.** `src/app/dashboard/(shell)/resume/page.tsx` still serves `/dashboard/resume`. Every `AppRoute` value stays the same.
- **Two groups may not resolve the same URL.** Next.js fails the build when two files map to one path. `(shell)` owns every URL that exists today. `(workbench)` will own exactly one: `/dashboard/assessments/[assessmentId]/workbench`. That URL does not exist in `(shell)`, because `(shell)/assessments/[assessmentId]/` contains only `page.tsx` and `components/`. The same rule means `page.tsx` must leave the dashboard root: once `(shell)/page.tsx` serves `/dashboard`, a root `page.tsx` would collide with it.
- **Dynamic segments at the same depth must use the same slug name.** Next.js rejects `[assessmentId]` in one group and `[id]` in the other at the same path position. `02` must use `(workbench)/assessments/[assessmentId]/`. This doc keeps `[assessmentId]` unchanged.
- **Navigating between groups is a soft navigation** as long as neither group has its own root layout. `src/app/layout.tsx` stays the only root layout, so going from `/dashboard/assessments/x` to `/dashboard/assessments/x/workbench` is client-side. `(shell)/layout.tsx` unmounts, `dashboard/layout.tsx` stays mounted, and there is no full reload.
- **Precedent in this repo.** `src/app/(auth)/` and `src/app/(landing)/` already use groups the same way, and `src/app/(auth)/layout.tsx` is a gate that renders almost nothing, the same shape the dashboard root takes here.

---

## The tree

```text
BEFORE                                          AFTER
src/app/dashboard/                              src/app/dashboard/
├── layout.tsx        gate + chrome             ├── layout.tsx            gate only (rewritten)
├── loading.tsx                                 ├── actions.ts            unchanged
├── page.tsx          /dashboard                ├── components/           unchanged (see below)
├── actions.ts                                  └── (shell)/
├── components/                                     ├── layout.tsx        chrome (new)
├── assessments/                                    ├── loading.tsx       moved
├── calls/                                          ├── page.tsx          moved   /dashboard
├── github/                                         ├── assessments/      moved   /dashboard/assessments/**
└── resume/                                         ├── calls/            moved   /dashboard/calls
                                                    ├── github/           moved   /dashboard/github
                                                    └── resume/           moved   /dashboard/resume/**
```

`02` adds `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/` next to `(shell)/`.

---

## Layouts

### `src/app/dashboard/layout.tsx` — gate only

```tsx
type DashboardLayoutProps = { children: ReactNode };

/** Signed-in boundary for every /dashboard route; each route group brings its own frame. */
export default async function DashboardLayout({ children }: DashboardLayoutProps) {
  // The middleware only proves a cookie was sent; this proves it resolves.
  if (!(await getUser())) redirect(AppRoute.Login);
  return children;
}
```

The imports shrink to `ReactNode`, `redirect`, `AppRoute` and `getUser`. It renders `children` bare, with no wrapper element, so the DOM of every existing page is unchanged.

### `src/app/dashboard/(shell)/layout.tsx` — the chrome

This is the body of today's layout, minus the redirect, under a new name:

```tsx
type ShellLayoutProps = { children: ReactNode };

/** The sidebar app frame shared by every candidate page except the workbench. */
export default async function ShellLayout({ children }: ShellLayoutProps) {
  const user = await requireUser();
  const [isSearchable, workspaces, pendingInvitations] = await Promise.all([
    findProfileSearchability({ userId: user.id }),
    listUserOrganizations({ userId: user.id }),
    listPendingInvitationsForEmail({ email: user.email }),
  ]);
  return (
    <SidebarProvider>
      <DashboardSidebar … />
      <SidebarInset>
        <header className="…identical classes…"><SidebarTrigger className="cursor-pointer" /></header>
        <div className="flex-1 px-6 py-10">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
```

- **`requireUser()`, not a second `getUser()` plus redirect.** `src/server/auth.ts` already defines it for this case: "Server components repeat the layout's gate so each is safe rendered alone; the memoized getUser means the extra call costs nothing." `getUser` is wrapped in React `cache`, so the gate and the shell share one session lookup per request. `CandidateAssessmentPanel` already calls `requireUser()` the same way.
- **The three sidebar queries move with the chrome.** The workbench never renders the sidebar and should not pay for three queries per navigation. They stay in `Promise.all`, byte-for-byte the same.
- **The JSX is copied exactly**, including the header classes. The only diff should be the redirect line and the component name.

### `loading.tsx` moves to `(shell)/loading.tsx`

A `loading.tsx` becomes a Suspense boundary around its segment's children, placed *inside* that segment's layout. Today the boundary sits inside the chrome layout, so the skeleton appears in the content column with the sidebar present.

If it stayed at the dashboard root, it would sit inside the gate layout and *above* `(shell)/layout.tsx`. A hard load of `/dashboard/resume` would then show the profile skeleton full-width, with no sidebar, while the shell's three queries resolve. That is a visible change. It would also wrap `(workbench)`, handing `02` a stacked-cards skeleton for a three-pane surface.

Moving it to `(shell)/loading.tsx` puts it back in the same position relative to the chrome. `(workbench)` gets its own loading state in `02`.

---

## `components/` stays at the dashboard root

`src/app/dashboard/components/` holds `dashboard-sidebar.tsx`, `sidebar-visibility-toggle.tsx` and the eight `profile-*.tsx` files. It stays where it is. There are three reasons:

1. **It is not a route segment.** It has no `page.tsx`, so it maps to no URL and the grouping rules do not touch it. Only route folders have to move to change which layout wraps them.
2. **It serves the dashboard as a whole, not the shell.** The sidebar is consumed by `(shell)/layout.tsx` and the profile components by `(shell)/page.tsx`. Both reach it through the absolute alias `@/app/dashboard/components/*`, which works from any depth. `02`'s workbench header may reuse something from here later, such as the theme toggle row. Burying the folder in `(shell)/` would make that reach across a group boundary look wrong.
3. **It keeps the diff honest.** Moving it would rewrite 14 more import lines: 12 inside `components/` itself, plus `layout.tsx` and `page.tsx`. That is churn with no behavioral content, in a PR whose whole value is being easy to review.

The colocation rule in `.claude/rules/components.md` ("group them in a `components/` subdirectory within the route") still holds. `dashboard/` is the route that owns them, and route-specific components (`assessments/…/components/`, `resume/revise/components/`, …) move with their pages.

---

## Moved files (41)

Each move is a plain rename into `src/app/dashboard/(shell)/`, keeping the relative path:

```text
page.tsx                                                  loading.tsx
assessments/page.tsx                                      assessments/components/candidate-assessments-panel.tsx
assessments/[assessmentId]/page.tsx
assessments/[assessmentId]/components/assessment-acceptance.tsx
assessments/[assessmentId]/components/assessment-progress.tsx
assessments/[assessmentId]/components/candidate-assessment-panel.tsx
assessments/[assessmentId]/components/retry-provisioning-button.tsx
assessments/[assessmentId]/components/submit-assessment-form.tsx
calls/page.tsx                                            calls/components/candidate-call-list.tsx
calls/components/candidate-calls-panel.tsx
github/page.tsx                                           github/components/github-link-card.tsx
github/components/github-panel.tsx
resume/page.tsx                                           resume/components/claim-verdicts-card.tsx
resume/components/resume-card.tsx                         resume/components/resume-panel.tsx
resume/components/resume-revision-cta.tsx
resume/revise/page.tsx
resume/revise/components/{revise-panel, revision-analyse-overlay, revision-applied-card,
  revision-certification-fields, revision-comment-card, revision-comment-connector,
  revision-comment-gutter, revision-document-block, revision-document-frame,
  revision-document-page, revision-document, revision-education-fields,
  revision-experience-fields, revision-flow, revision-link-fields, revision-preview-frame,
  revision-project-fields, revision-review-surface, revision-structure-panel}.tsx   (19 files)
```

Execute the moves with `git mv` so history follows. Quote the parentheses:

```bash
mkdir -p "src/app/dashboard/(shell)"
for entry in page.tsx loading.tsx assessments calls github resume; do
  git mv "src/app/dashboard/$entry" "src/app/dashboard/(shell)/$entry"
done
```

## Changed imports (33 lines in 18 files)

The dashboard has no relative imports. Every internal import uses the `@/app/dashboard/…` alias, and nothing outside `src/app/dashboard/` imports from it. So the whole rewrite is one substitution: `@/app/dashboard/(assessments|calls|github|resume)/` becomes `@/app/dashboard/(shell)/$1/`.

```bash
grep -rlE '@/app/dashboard/(assessments|calls|github|resume)/' src \
  | xargs sed -i '' -E 's#@/app/dashboard/(assessments|calls|github|resume)/#@/app/dashboard/(shell)/\1/#g'
```

| File (under `(shell)/`) | Lines | Imports rewritten |
|---|---|---|
| `assessments/page.tsx` | 1 | `candidate-assessments-panel` |
| `assessments/[assessmentId]/page.tsx` | 1 | `candidate-assessment-panel` |
| `assessments/[assessmentId]/components/candidate-assessment-panel.tsx` | 2 | `assessment-acceptance`, `assessment-progress` |
| `assessments/[assessmentId]/components/assessment-progress.tsx` | 2 | `retry-provisioning-button`, `submit-assessment-form` |
| `calls/page.tsx` | 1 | `candidate-calls-panel` |
| `calls/components/candidate-calls-panel.tsx` | 1 | `candidate-call-list` |
| `github/page.tsx` | 1 | `github-panel` |
| `github/components/github-panel.tsx` | 1 | `github-link-card` |
| `resume/page.tsx` | 1 | `resume-panel` |
| `resume/components/resume-panel.tsx` | 3 | `claim-verdicts-card`, `resume-card`, `resume-revision-cta` |
| `resume/revise/page.tsx` | 1 | `revise-panel` |
| `resume/revise/components/revise-panel.tsx` | 1 | `revision-flow` |
| `resume/revise/components/revision-flow.tsx` | 5 | `revision-applied-card`, `revision-document-frame`, `revision-preview-frame`, `revision-review-surface`, `revision-structure-panel` |
| `resume/revise/components/revision-review-surface.tsx` | 2 | `revision-comment-gutter`, `revision-document` |
| `resume/revise/components/revision-document.tsx` | 2 | `revision-document-block`, `revision-document-page` |
| `resume/revise/components/revision-comment-gutter.tsx` | 2 | `revision-comment-card`, `revision-comment-connector` |
| `resume/revise/components/revision-structure-panel.tsx` | 5 | the five `revision-*-fields` components |
| `resume/revise/components/revision-document-frame.tsx` | 1 | `revision-analyse-overlay` |

The following imports do **not** change:

- `@/app/dashboard/actions`, imported by `assessment-acceptance`, `submit-assessment-form`, `retry-provisioning-button`, `resume-card`, `revision-flow`, `revision-preview-frame`, `revision-document-frame`, `profile-header` and `sidebar-visibility-toggle`.
- `@/app/dashboard/components/*`, imported by `page.tsx`, the new shell layout and the files inside `components/`.

---

## What is unaffected, and why

- **`src/app/dashboard/actions.ts`.** A server action is a module export referenced by an id, not a route. The file does not move, so neither its path nor its importers change. Actions invoked from pages under `(shell)` behave the same.
- **Route handlers.** The only ones are `src/app/api/auth/[...all]/route.ts`, `src/app/api/github/setup/route.ts` and `src/app/api/search/stream/route.ts`, all outside the dashboard.
- **`src/middleware.ts`.** `PROTECTED_ROUTES = [AppRoute.Dashboard, AppRoute.OrgRoot]` matches on URL prefix, so it cannot see groups. It already covers `02`'s `/dashboard/assessments/[id]/workbench`.
- **`src/lib/enums/routes.ts` and every link.** URLs are unchanged, including the sidebar's `NAV_ITEMS`, `isRouteActive`, which compares against `usePathname()`, and the inline `${AppRoute.Assessments}/${assessment.id}` link in `candidate-assessments-panel.tsx`.
- **Cache invalidation.** There is no `revalidatePath` or `revalidateTag` anywhere in `src/`, so no path strings name a file location.
- **404s.** There is no dashboard `not-found.tsx`, `error.tsx` or `template.tsx`. `notFound()` from `CandidateAssessmentPanel` still falls through to `src/app/not-found.tsx`, as it does today.
- **Everything outside `src/app/`.** Nothing in `tests/`, `workers/`, `server/`, `scripts/` or the configs references a dashboard file path.
- **Historical design docs.** `docs/plans/business-platform/{03,06,07,08}` and `docs/plans/evidence-signals/{04,05,06,07}` cite pre-group paths such as `src/app/dashboard/assessments/...`. They describe what was built when it was built, so they are not edited. New docs in this series use the `(shell)` paths.

---

## Schema changes

None.

## UI

None, by construction. Every page renders the same DOM inside the same chrome, and the loading skeleton appears in the same place.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/app/dashboard/layout.tsx` | Rewritten: gate only, renders `children` bare |
| `src/app/dashboard/(shell)/layout.tsx` | **New**: the sidebar chrome and its three queries, gated with `requireUser()` |
| `src/app/dashboard/(shell)/loading.tsx` | Moved from `src/app/dashboard/loading.tsx`, content unchanged |
| `src/app/dashboard/(shell)/page.tsx` | Moved, content unchanged |
| `src/app/dashboard/(shell)/{assessments,calls,github,resume}/**` | Moved (39 files); 18 of them get the import rewrite above |
| `src/app/dashboard/actions.ts`, `src/app/dashboard/components/**` | Unchanged |

---

## Key decisions

**The gate stays at the dashboard root; the chrome moves down.** Doing it the other way round, with a gate inside each group, would duplicate the gate and let a future third group forget it. One gate above all groups makes forgetting impossible.

**Every existing page moves, not only the ones near the workbench.** Chrome is a property of the group. Moving a subset would leave pages at the root with no chrome.

**`components/` stays put.** It is not a segment and serves the whole dashboard, and moving it would add 14 no-op import rewrites. See the section above.

**`loading.tsx` moves.** Its position relative to the chrome is what makes the skeleton look the same.

**`requireUser()` in the shell layout.** It is the repo's documented idiom for "repeat the gate so this component is safe alone", and it is free because of the `cache` wrapper.

---

## Rejected alternatives

- **Putting the workbench outside `/dashboard`** (for example `/workbench/[assessmentId]`). That avoids groups but forks the candidate's URL space. It needs a new `PROTECTED_ROUTES` entry and puts a candidate page outside the tree that already gates candidates. The contract fixes the path under `/dashboard/assessments/[assessmentId]/`.
- **Chrome that switches on the pathname inside one layout.** Layouts do not receive the pathname. It would need a middleware-injected header or a client wrapper that renders the sidebar conditionally, and the sidebar queries would run for the workbench anyway.
- **A second root layout for the workbench.** That would force a full reload between the assessment page and the workbench, and duplicate `<html>`/`<body>`, fonts and theme setup.
- **Moving the route components but leaving `components/` folders behind.** That would leave `assessments/`, `resume/` and the others at the root as ghost segments with no page, and break colocation.
- **Moving `components/` into `(shell)/components/`.** See above: it is not a segment, it is shared beyond the shell, and it adds 14 import rewrites.
- **Parallel routes (`@slot`).** These solve rendering two pages at once, not escaping chrome, and add default-file plumbing for nothing.

---

## Verification

1. `bun run check` passes: lint, tests, build and typecheck.
2. `grep -rnE '@/app/dashboard/(assessments|calls|github|resume)/' src` prints nothing.
3. `git diff main...HEAD -M --stat` shows the moved files as renames, not delete-and-add pairs. The only files with changed lines are the 18 listed above plus the two layouts.
4. Compare the "Route (app)" table printed by `bun run build` on `main` and on the branch. The lists of `/dashboard…` routes must be identical.
5. Ask the user to start the stack, then sign in as a candidate and load each URL with a hard reload and again via sidebar navigation. Check that the sidebar, the 56px header and the content padding are pixel-identical to `main`, and that the sidebar's active item is correct:
   - `/dashboard`: profile.
   - `/dashboard/resume`, then `/dashboard/resume/revise`: the revision flow, including the analyse overlay and preview frame.
   - `/dashboard/github`.
   - `/dashboard/calls`.
   - `/dashboard/assessments`: the list.
   - `/dashboard/assessments/<id>` for an `invited` assessment (the acceptance screen) and an `in_progress` one (progress, submit form).
   - `/dashboard/assessments/<unknown-id>`: the root 404, as on `main`.
6. Throttle the network and hard-reload `/dashboard/resume`. The stacked-card skeleton should appear inside the content column with the sidebar visible, not full-width.
7. Sign out and load `/dashboard/calls`: the middleware redirects to `/login`. Then sign in, delete the session row in the database, and reload: the root layout redirects to `/login`. This proves the gate survived the split.
8. Exercise one server action from each area: toggle search visibility in the sidebar footer, accept or decline an invitation, and save a resume revision draft. Each must behave exactly as on `main`.
9. Collapse the sidebar, navigate between two `(shell)` pages, and confirm it stays collapsed. The provider now lives in `(shell)/layout.tsx`, which persists across `(shell)` navigations, just as it persisted in the root layout.

---

## Open questions

- **Should `components/` eventually split?** If the workbench grows its own shared pieces, the profile components might move into `(shell)/components/` and `components/` become cross-group only. That is not worth doing until there is a second consumer.
- **A dashboard-level `not-found.tsx`.** Unknown assessment ids render the bare root 404 without the sidebar, both today and after this change. A `(shell)/not-found.tsx` would keep the chrome. It is a product call, deliberately out of scope for a zero-change PR.
