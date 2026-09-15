# UI Bug Log

Every UI bug or gap found during the audit. One entry per finding, filed under the page where it shows up. Issues that span pages go under **Global**.

## How to log

```markdown
- **UI-000** · `type` · `severity` · open
  What is wrong, in one or two sentences.
  Repro: steps, or the state needed to see it (theme, empty data, role).
  Screenshot: path or link, optional.
```

**Type**

| Type | Meaning |
|---|---|
| `bug` | Broken behavior: errors, dead links, wrong data, crashes. |
| `ux` | Works, but confusing, slow, or awkward to use. |
| `visual` | Styling: spacing, alignment, contrast, dark mode, off-token colors. |
| `copy` | Wrong, unclear, or inconsistent text. |
| `missing` | An expected state or element is absent (empty state, loading, feedback). |

**Severity**

| Severity | Meaning |
|---|---|
| `blocker` | The flow cannot continue, or the page is broken. |
| `major` | Clearly wrong, and noticeable to any user. |
| `polish` | Minor; fix when touching the page. |

**Status**: `open` → `fixed` (add the PR link) or `wontfix` (add a reason).

IDs increase globally and are never reused.

---

## Global

- **UI-001** · `visual` · `major` · fixed ([#60](https://github.com/Aakash-Kots/recruit-me/pull/60))
  The candidate and company shells duplicate the same sidebar scaffolding and sticky header JSX instead of sharing one component. The header holds only a sidebar trigger (no breadcrumb). Theme and sign-out live only in the sidebar footer and disappear when it collapses, and the org switcher is a plain `Select`.
  Repro: `src/app/dashboard/(shell)/layout.tsx`, `src/app/org/[orgSlug]/layout.tsx`.

- **UI-002** · `visual` · `polish` · open
  `--radius` is `0.625rem` (10px), rounder than the GitHub look (~6px).
  Repro: `src/app/globals.css`.

- **UI-003** · `ux` · `polish` · fixed ([#58](https://github.com/Aakash-Kots/recruit-me/pull/58) system default; [#61](https://github.com/Aakash-Kots/recruit-me/pull/61) auth-page toggle)
  The theme is pinned to light (`defaultTheme="light"`, `enableSystem={false}`), so dark-mode users get light until they toggle. The auth pages have no toggle (the landing nav does).
  Repro: `src/shared-components/theme-provider.tsx` usage in `src/app/layout.tsx`.

- **UI-004** · `visual` · `polish` · fixed ([#64](https://github.com/Aakash-Kots/recruit-me/pull/64))
  The workbench has its own `WorkbenchHeader`, unrelated to the app shell's header styling.
  Repro: `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/layout.tsx`.

- **UI-020** · `bug` · `major` · fixed ([#71](https://github.com/Aakash-Kots/recruit-me/pull/71))
  A server action that fails input validation returns the raw Zod issue list as its error message, so the form alert shows JSON.
  Repro: Settings → meeting links → Edit → set the link to `not a url` → Save.

- **UI-021** · `visual` · `polish` · fixed ([#71](https://github.com/Aakash-Kots/recruit-me/pull/71))
  `AlertBanner`'s icon renders in the text colour instead of its tone. In `alert.tsx`, `[&>svg]:text-current` overrides the banner's `text-status-*` icon class.
  Repro: any amber, red or green `AlertBanner`, e.g. Settings with `?github=request_pending`; inspect the icon's computed colour.

- **UI-025** · `visual` · `major` · fixed ([#78](https://github.com/Aakash-Kots/recruit-me/pull/78))
  Every sidebar page got `px-6 py-6` from the shell, but each panel then wrapped itself in its own `mx-auto max-w-{2xl|3xl|4xl|5xl|6xl}` cap. Six different caps made padding look inconsistent and wasted width on wide screens. The shell now owns padding and width once (`px-4 py-6 sm:px-6`, a single `max-w-[120rem]` cap that only bites on ultra-wide monitors); panels no longer set a page-level max-width, forms cap their own fields, and long prose caps with `max-w-prose`.
  Repro: any sidebar page at 1440px+ width, before the fix, next to another with a different cap.

---

## Public and auth

### `/` — landing

- **UI-006** · `visual` · `major` · open
  The nav uses GitHub's logo (`GithubLogo` from Phosphor) as the recruit-me brand mark. It reads as GitHub's product and is a trademark risk. Replace it with our own mark.
  Repro: `src/app/(landing)/components/landing-nav.tsx`.

- **UI-007** · `missing` · `major` · open
  The page leads with a feature that isn't built: the hero eyebrow says "Phase 2 · agentic demo capture", and a full forced-dark section is "Coming next". Shipped features are absent: assessments in real repos and the workbench, claim verification, search with score breakdown, and pipelines, leads and calls.
  Repro: `hero-section.tsx`, `demo-capture-section.tsx`, `bento-section.tsx`.

- **UI-008** · `bug` · `major` · open
  "Create a workspace" links a signed-out visitor straight to `/org/new` instead of to sign-up with the company option preselected.
  Repro: `src/app/(landing)/components/audience-split-section.tsx` (`AppRoute.OrgNew`).

- **UI-009** · `ux` · `major` · open
  There's no real call to action for companies. Every primary button (nav, hero, closing section) says "Build my profile", and "Browse candidates" only scrolls to `#audiences`.
  Repro: `landing-nav.tsx`, `hero-section.tsx`, `final-cta-section.tsx`.

- **UI-010** · `copy` · `polish` · open
  The "Role-aware" card promises "branching on your role", but accounts have no role. All six feature cards' "Learn more" links go to the same anchor.
  Repro: `src/app/(landing)/components/bento-section.tsx`.

- **UI-011** · `copy` · `polish` · open
  The hero figures ("34 repositories · 6 languages · 4 live demos · 8 months of signal") are meant as an example profile, but read as company traction metrics.
  Repro: `LANDING_HERO_STATS` in `src/lib/constants/landing.ts`.

- **UI-012** · `visual` · `major` · open
  Magic UI effects are used throughout (AnimatedGridPattern, AnimatedShinyText, BorderBeam, NumberTicker, BlurFade on every section, Ripple, Safari mockup, a forced-dark section). This conflicts with the "Magic UI as accent" direction and reads as a generic template. Keep the typewriter as the one signature motion.
  Repro: all of `src/app/(landing)/components/`.

### `/login`

- **UI-005** · `ux` · `major` · fixed ([#61](https://github.com/Aakash-Kots/recruit-me/pull/61))
  Sign-in and sign-up are a full-page terminal. Fields appear one at a time, which can stop password managers filling both at once, and the page needs a note explaining it's "an ordinary form". A recruiter landing here for the first time meets a developer-tool metaphor. Redesign as a GitHub-style sign-in form with all fields visible (see storyboard). Keep the typewriter, cycling through hiring lines, and keep the flow logic: error resume, carried email, sign-in link, unknown-email offer.
  Repro: `/login` or `/signup`. `src/app/(auth)/components/auth-terminal.tsx`.

### `/signup`

See UI-005, which covers both routes.

### 404

---

## Candidate

### `/dashboard`

### `/dashboard/github`

### `/dashboard/resume`

- **UI-019** · `bug` · `major` · fixed ([#69](https://github.com/Aakash-Kots/recruit-me/pull/69))
  If an upload's server action or the storage PUT rejects (dropped connection, blocked storage host), no error is shown; the button just re-enables. Only a failed response was handled, not a rejected request.
  Repro: `/dashboard/resume` → block the storage host in DevTools → upload a valid PDF.

### `/dashboard/resume/revise`

### `/dashboard/assessments`

### `/dashboard/assessments/[assessmentId]`

### `/dashboard/assessments/[assessmentId]/workbench`

### `/dashboard/calls`

- **UI-024** · `bug` · `major` · fixed ([#62](https://github.com/Aakash-Kots/recruit-me/pull/62))
  A call moved to "Already happened" the moment it started, so a candidate running late lost the Join link for a call still under way. `splitCandidateCalls` split on `scheduledAt`; it now splits on `scheduledAt + durationMinutes`.
  Repro: a scheduled call that started a few minutes ago and has not ended → it shows under Already happened with no Join button.

---

## Company onboarding

### `/org`

### `/org/new`

### `/org/join/[token]`

### `/org/invitations/[invitationId]`

---

## Company workspace

### `/org/[orgSlug]`

### `/org/[orgSlug]/search`

- **UI-018** · `bug` · `major` · open (confirmed in `ui-org-search` QA; left out of that slice by the doc)
  After a search fails, submitting the same query again does nothing: no new stream request, and the query stays in the input. The URL doesn't change, so the stream never restarts. Reloading the page does re-run it.
  Repro: run a search that ends in a `failed` frame (e.g. the local QA env's dummy provider keys give "Search failed. Try again."), then submit the same query.

### `/org/[orgSlug]/pipelines`

### `/org/[orgSlug]/pipelines/[pipelineId]`

- **UI-019** · `visual` · `major` · fixed ([#78](https://github.com/Aakash-Kots/recruit-me/pull/78) shell cause; the kit `StageIndicator` cause remains)
  Horizontally scrolling content widens the whole page inside the shell. There are two causes. First, `SidebarInset` is a `flex-1` item with no `min-w-0`. Second, the kit `StageIndicator`'s `sr-only` span is absolutely positioned, so it escapes any scroll container that isn't itself positioned. The pipeline Board works around both on its scroller (`relative` + `contain: inline-size`), but the root causes in the shell and kit remain.
  Repro: before the workaround, `/pipelines/[pipelineId]?view=board` at 1024px width → the page gains a horizontal scrollbar.

### `/org/[orgSlug]/pipelines/[pipelineId]/closed`

- **UI-016** · `bug` · `major` · fixed ([#70](https://github.com/Aakash-Kots/recruit-me/pull/70))
  If reopening a closed lead fails, no error is shown.
  Repro: closed leads page → Reopen → make the action fail.

- **UI-017** · `copy` · `polish` · fixed ([#70](https://github.com/Aakash-Kots/recruit-me/pull/70))
  With a filter active and no matching leads, the empty message reads as if the pipeline has no closed leads at all.
  Repro: closed leads page with closed leads → apply a filter that matches none.

### `/org/[orgSlug]/pipelines/[pipelineId]/settings`

### `/org/[orgSlug]/leads/[leadId]`

- **UI-013** · `bug` · `polish` · open
  The lead's source (search or manual) is loaded by `loadLeadDetail` but never rendered.
  Repro: any lead page. `lead-header.tsx` receives `source` and doesn't display it.

### `/org/[orgSlug]/briefs`

### `/org/[orgSlug]/briefs/[briefId]`

### `/org/[orgSlug]/assessments`

### `/org/[orgSlug]/assessments/[assessmentId]`

- **UI-019** · `bug` · `major` · fixed ([#68](https://github.com/Aakash-Kots/recruit-me/pull/68))
  The terminal command log and agent transcript viewer hang on their loading state when a page request fails at the network level, so "Try again" never appears. Both assessment pages are affected (the components are shared).
  Repro: submitted workbench assessment → go offline in devtools → "Show commands" or pick a transcript session. The awaited server action rejects instead of returning `!ok`.

### `/org/[orgSlug]/assessments/[assessmentId]/events`

### `/org/[orgSlug]/calls`

### `/org/[orgSlug]/members`

### `/org/[orgSlug]/settings`

- **UI-014** · `bug` · `major` · fixed ([#71](https://github.com/Aakash-Kots/recruit-me/pull/71))
  Editing a call (meeting) link closes the edit form before the save returns. If the save fails, the typed changes are lost.
  Repro: Settings → call links → edit a link → make the save fail (e.g. invalid URL rejected server-side).

- **UI-015** · `bug` · `polish` · fixed ([#71](https://github.com/Aakash-Kots/recruit-me/pull/71))
  After installing the GitHub App, the "approval pending" outcome is shown as an error, though it isn't one.
  Repro: Settings → connect GitHub in an org where installs need owner approval → return to settings.

---

## Handoff: candidate ↔ company

Findings that only appear when crossing sides: invitation, acceptance, submission, review, and call booking.
