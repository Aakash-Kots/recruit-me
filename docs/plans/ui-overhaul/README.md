# UI Overhaul

Bring every page onto one visual language, so the platform is clean and demoable on the features it already has. This series is **UI only**: pages are rebuilt on the data their existing reads already return.

> **Visual direction superseded (2026-09-27).** The app no longer imitates GitHub. The brand colour is deep turquoise, flipped by theme: a deep turquoise fill with turquoise-white text in light mode, and a turquoise-white fill with deep turquoise text in dark mode. Green is reserved for success status. Corners are rounder: a 12px base (sm 8 / md 10 / lg 12 / xl 16 px), buttons are pills, and a page's main action is `PrimaryCtaButton`. Where the storyboard or a slice doc below says otherwise, this note wins.

Target designs live in [`storyboard.html`](./storyboard.html) (open it in a browser; every screen has light and dark). Bugs and gaps found along the way go in [`bug-log.md`](./bug-log.md).

---

## Scope rule

Allowed: components, pages, layouts, tokens and CSS, client state and hooks, composing **existing** service functions onto a page, filtering, sorting and merging already-loaded data in the UI, URL search params for UI state, redirects, passing existing parameters such as `callbackURL`, copy changes, and a dev-only kit preview route.

Not allowed: new or changed service functions, queries or return types; new or changed server actions; API routes; stream contracts; Better Auth server config; schema changes; environment variables; integrations.

The one approved data addition is the GitHub avatar from the session user's `image`. Anything a design wants beyond this is listed under **Later** in the relevant doc and is not built here.

---

## Documents

| Doc | Covers |
|---|---|
| [`01-foundation.md`](./01-foundation.md) | Tokens and theme, status colours, component kit and `/dev/kit`, the shared sidebar shell, workbench header |
| [`02-public-auth-onboarding.md`](./02-public-auth-onboarding.md) | `/`, `/login`, `/signup`, 404, `/org`, `/org/new`, `/org/join/[token]`, `/org/invitations/[invitationId]` |
| [`03-candidate.md`](./03-candidate.md) | Every `/dashboard` page, including the workbench |
| [`04-company-core.md`](./04-company-core.md) | `/org/[orgSlug]` overview, search, pipelines, pipeline, closed leads, pipeline settings, lead |
| [`05-company-review-admin.md`](./05-company-review-admin.md) | Briefs, brief editor, assessments, assessment review, events, members, settings |

Each page section has: Today, Calls (every read, action and transport the page uses), Target, Changes (UI work and Later), Bugs closed, and a QA click-through checklist.

---

## Design decisions

| Decision | Choice |
|---|---|
| Component base | shadcn/ui (New York, Neutral). Magic UI only as an accent. Phosphor icons. |
| Themes | Light and dark, both first-class; the theme follows the system by default. |
| Accent | Deep turquoise primary on neutral grays, flipped by theme; green only for success status. |
| Radius | `0.75rem` base: sm 8 / md 10 / lg 12 / xl 16 px. Buttons are pills. |
| Navigation | One shared sidebar shell for both sides: workspace switcher on top, account menu (theme, sign-out, candidate search visibility) at the bottom, breadcrumb header over the page. |
| Page bodies | Bordered list boxes with header rows; detail pages as a timeline plus a metadata sidebar. |
| Status colour | Green live · amber waiting on the viewer · purple finished well · red ended badly · gray not started or cancelled. Assessment colour depends on the viewer's side (see `01-foundation.md`). |
| Claim verdicts | Not statuses. Company views show them neutral (gray, no icons) with `CLAIM_VERDICT_LABELS`; only candidates see green and red on their own claims. |
| Terminal styling | Only where content is literally a log: the workbench, command and prompt logs, and the assessment event log. |

---

## Git workflow for this series

- **`ui-overhaul`** is the long-lived feature branch for the whole series. It holds these docs and is branched from `main`.
- Each slice is a short branch off `ui-overhaul`, named as in the docs' Slices tables (`ui-kit`, `ui-lead-page`, …). Its PR targets **`ui-overhaul`**, not `main`.
- Merge `main` into `ui-overhaul` regularly so the final merge stays small.
- `ui-overhaul` merges into `main` once, when the series is done and QA'd end to end.

---

## Build order

The foundation goes first. After `ui-shell` lands, the four page tracks can run in parallel, respecting the cross-doc dependencies marked below. Each doc's Slices table has the exact dependencies.

| Phase | Slices | Doc |
|---|---|---|
| 1. Foundation | `ui-tokens` → `ui-kit` (with `/dev/kit`) → `ui-shell` → `ui-workbench-header` | 01 |
| 2a. Public and auth | `ui-auth-form` → `ui-signup-audience` → `ui-landing`; `ui-org-entry` after `ui-auth-form` | 02 |
| 2b. Candidate | `ui-candidate-lists` → `ui-candidate-profile` → `ui-candidate-github-resume` → `ui-candidate-resume-revise` → `ui-candidate-assessment` → `ui-workbench-chrome` | 03 |
| 2c. Company core | `ui-org-pipelines` → `ui-pipeline-views` → `ui-lead-page` → `ui-org-overview` → `ui-org-search` | 04 |
| 2d. Company review and admin | `ui-assessment-evidence` → `ui-assessment-review`; `ui-briefs`, `ui-assessment-events`, `ui-members`, `ui-settings` | 05 |

Cross-doc dependencies:
- `ui-candidate-github-resume` (03) depends on `ui-auth-form` (02), which owns `github-auth-button.tsx`.
- `ui-candidate-assessment` (03) depends on `ui-assessment-evidence` (05), which owns the assessment components both sides share.
- `ui-workbench-chrome` (03) depends on `ui-workbench-header` (01).
- Search layout is decided: results as boxes (04).

---

## Decisions needed

Each doc proposes an answer; the slice follows the proposal unless it is changed before the slice starts.

**Decided**
- **Search layout** (04): results as bordered list boxes, with the prompt and commands kept.

**Foundation** (01)
- Light-theme amber and label fills use literal values (`#9a6700` and fills) rather than the existing terminal yellow, which reads brown.
- Radius scale: sm 8 / md 10 / lg 12 / xl 16 px off a 12px base (superseded the earlier flat 6px remap).
- Candidate sidebar top: workspace switcher plus a small group for pending invitations and "Create a workspace".
- Candidate nav label "Profile" becomes "Overview"; nav order follows the storyboard.

**Public and auth** (02)
- An explicit safe `callbackURL` wins over `?as=`.
- A returning GitHub user who chose "I'm hiring" lands on `/org`, not `/org/new`.
- Resend countdown of 5:00, matching the rate-limit window, so resend never hits the limit.
- The unknown-email offer switches to sign-up in place, keeping the email out of the URL.
- Rename `AuthTerminal*` components to `AuthForm*`.
- "Sign out and switch account" on an invitation opened by the wrong account.

**Candidate** (03)
- Keep the experience, skills and education boxes on the profile.
- Accounts without a GitHub avatar show initials.

**Company core** (04)
- Pipeline page opens on the List view; the view is held in `?view=list|board`.

**Company review and admin** (05)
- The brief preview shows the saved version, with an "Unsaved changes" hint.
- Brief rows are plain (not links) for members who can't edit.
- Assessment review is one page with jump links in the sidebar, not tabs.
- The events page drops the "temporary view" line.

---

## Implementation workflow

Each slice is built in its own Claude Code session and git worktree, one slice per session.

1. **Read.** `README.md`, `01-foundation.md` (the kit API every page uses), the slice's own doc section, the storyboard frame it cites, `bug-log.md`, the repo `CLAUDE.md` and the matching `.claude/rules/` files.
2. **Plan.** Enter plan mode and scope the build: files to add, change and delete, components used, helpers with tests, QA checklist to be run. Stop for approval.
3. **Build** on approval, on branch `ui-<name>` off the latest `origin/ui-overhaul`.
4. **Gate.** `bun run check` passes; the convention reviewer has no open findings; the scope guard below is empty.
5. **PR** into `ui-overhaul` with the page's QA checklist in the body, unticked. QA and merge happen by hand on the PR.

Scope guard (must print nothing):

```bash
git diff --name-only origin/ui-overhaul...HEAD -- src/server server workers src/app/api
```

### Waves

A wave starts once every slice it depends on has merged into `ui-overhaul`.

| Wave | Slices |
|---|---|
| 1 | `ui-tokens` |
| 2 | `ui-kit` |
| 3 | `ui-shell`, `ui-auth-form` |
| 4a | `ui-org-pipelines`, `ui-pipeline-views`, `ui-org-search`, `ui-assessment-evidence`, `ui-briefs`, `ui-assessment-events` |
| 4b | `ui-members`, `ui-settings`, `ui-candidate-lists`, `ui-candidate-github-resume`, `ui-signup-audience`, `ui-org-entry`, `ui-workbench-header` |
| 5 | `ui-lead-page`, `ui-org-overview`, `ui-assessment-review`, `ui-candidate-profile`, `ui-candidate-resume-revise`, `ui-candidate-assessment`, `ui-landing`, `ui-workbench-chrome` |

Parallel slices stay out of each other's way: shared files have one owner slice (named in the docs), constants files are append-only, a slice rebases onto `ui-overhaul` right before merge, and a slice edits only its own lines in `bug-log.md`.

---

## Every slice PR

- Branch off `ui-overhaul`; PR into `ui-overhaul`.
- No change under `src/server/`, `server/`, `workers/`, `src/app/api/`, `src/server/db/`, and no change to server action behaviour. If a slice seems to need one, stop and move the item to Later.
- Run the page's QA checklist from its doc and paste it, ticked, into the PR body. Every checklist ends with both themes, visible keyboard focus and no console errors.
- `bun run check` passes.
- Update `bug-log.md` for any bug the slice fixes (status `fixed` with the PR link) or finds.
