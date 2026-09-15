# 01 — Foundation: tokens, kit, shell

This doc covers the layer every page slice builds on: the token and theme changes, the shared component kit with its dev-only preview page, the shared sidebar shell that replaces the candidate and company layouts' duplicated scaffolding, and the workbench header restyle. It draws on the `#kit` and `#tokens` storyboard frames, the sidebar and header markup in `#overview`, `#pipeline`, `#lead`, `#profile` and `#assessment`, the Global section of `bug-log.md` (UI-001 to UI-004), and the shells trace (`trace/00-shells.md`), checked against the source.

## Slices

| # | Branch | Scope | Depends on |
|---|---|---|---|
| 1 | `ui-tokens` | Radius, status tokens, Tailwind mapping, `next-themes` defaults, `Theme.System`. No component changes. | — |
| 2 | `ui-kit` | shadcn installs (`avatar`, `breadcrumb`, `toggle-group`), the shared kit components, tone constants for every status domain, `AssessmentStatusBadge` → `AssessmentStatusLabel`, `MetricTile` restyle, `/dev/kit` preview page. | 1 |
| 3 | `ui-shell` | One shared sidebar shell for `src/app/dashboard/(shell)/layout.tsx` and `src/app/org/[orgSlug]/layout.tsx`: workspace switcher, nav, account menu, breadcrumb header, sidebar tokens. Page bodies unchanged. | 2 |
| 4 | `ui-workbench-header` | Restyle `WorkbenchHeader` to the shell header's look with a breadcrumb trail. Behaviour unchanged. | 2, 3 |

Slices 3 and 4 touch different files and can be reviewed in parallel once 2 lands; 4 waits on 3 only so the two headers are compared side by side before merging.

## Decisions needed

- **Light amber is not a terminal value.** The brief says amber, purple and red come from `--terminal-ansi-*`. Red and purple do in both themes, and so does dark amber (`#d29922`). Light `--terminal-ansi-yellow` is `#4d2d00`, which reads as brown on a label. The storyboard's light amber is `#9a6700`. Separately, the label tints (`#fff8c5`, `#fbefff`, `#ffebe9`) and the dark solid pills (`#8957e5`, `#da3633`) are GitHub Primer values that are not in `globals.css` either. **Proposal:** use `#9a6700` for light amber and the Primer tints and solids as literal tokens. Every other foreground aliases a `--terminal-ansi-*` value. All pairs were checked at ≥ 4.5:1 contrast.
- **Radius scale.** With `--radius: 0.375rem`, shadcn's formula gives buttons and inputs (`rounded-md`) 4px and cards (`rounded-xl`) 10px, the opposite of the storyboard (6px boxes, buttons and inputs; 8px menus). **Proposal:** remap the scale to sm 4px, md 6px, lg 6px, xl 8px (see Tokens).
- **Assessment tone depends on who is looking.** Under the colour rule, "Invited" waits on the candidate (amber) but not on the company (gray), and "Submitted" waits on the company (amber) but not on the candidate. **Proposal:** make the tone audience-keyed on the existing `DashboardAudience` enum, and show "Awaiting review" instead of "Submitted" on the business side only, matching the storyboard.
- **Claim verdict colours.** The storyboard shows green "Corroborated" and red "Contradicted" with icons. `src/app/org/[orgSlug]/search/components/candidate-verdict-badge.tsx` records a deliberate fairness policy for recruiters: no red beside a stranger's name, no icon, and a filled badge only means "we could check". The candidate's own resume page (`claim-verdicts-card.tsx`) already uses green and red. **Proposal:** keep the policy. Recruiter-facing verdicts are all gray labels, filled when checkable. Candidate-facing verdicts use green, gray and red.
- **Candidate sidebar top.** The kit says the switcher replaces the candidate sidebar's workspaces list, but the `#profile` frame shows a brand mark there plus a "Workspaces" group. **Proposal:** put the switcher on both sides. On the candidate side, its trigger reads "Candidate profile" with the brand mark. Joined workspaces move into the switcher. A small "Workspaces" group stays in the sidebar for pending invitations and "Create a workspace", because invitations need to stay visible: the sidebar is how someone who signed up from an invitation link finds it again.
- **Search visibility switch.** Today the "Searchable" switch in the candidate sidebar footer is the only control for `updateSearchVisibility`, and the storyboard footer has no room for it. **Proposal:** make it a checkbox item in the candidate-side account menu ("Visible in company search"), with the same optimistic update and rollback. The profile slice keeps the account menu as the control and adds a "Turn on search visibility" shortcut button to the `/dashboard` profile-strength row, shown only while visibility is off; it calls the existing `updateSearchVisibility(true)` action and then `router.refresh()`.
- **Company "Overview" nav item.** `/org/[orgSlug]` redirects to Pipelines until the overview slice ships. **Proposal:** the overview slice adds the nav item, not this one. Otherwise "Overview" would be highlighted on a page that immediately redirects to Pipelines.
- **Nav order and labels.** **Proposal:** adopt the storyboard. On the candidate side, "Profile" becomes "Overview", and the order is Overview, GitHub, Resume, Assessments, Calls. On the company side the order is Search, Pipelines, Briefs, Assessments, Calls, then a "Workspace" group with Members and Settings.

---

## Tokens and theme (`ui-tokens`)

### Today

`src/app/globals.css` sets `--radius: 0.625rem`, a green primary on neutral grays, a green-mono chart/contrib ramp, and GitHub's terminal palette as `--terminal-ansi-*` in `:root` and `.dark`. There are no status colours: every status is a shadcn `Badge` variant (`default` = green fill, `destructive` = red), so "in progress", "submitted" and "corroborated" all render the same green. `src/shared-components/theme-provider.tsx` pins `defaultTheme={Theme.Light}` with `enableSystem={false}`. `Theme` (`src/lib/enums/theme.ts`) has only `Light` and `Dark`.

### Changes

**Radius** (closes UI-002). In `:root`, `--radius: 0.375rem`. In `@theme inline`:

| Utility | Today | New | Result |
|---|---|---|---|
| `--radius-sm` | `radius - 4px` | `radius - 2px` | 4px (tags, kbd, skeleton bars) |
| `--radius-md` | `radius - 2px` | `var(--radius)` | 6px (buttons, inputs, list boxes) |
| `--radius-lg` | `var(--radius)` | `var(--radius)` | 6px (alerts, dialogs) |
| `--radius-xl` | `radius + 4px` | `radius + 2px` | 8px (menus, legacy `Card`) |

**Status tokens.** Declare these in both `:root` and `.dark`. Aliases must be redeclared in `.dark` whenever the two themes point at different `--terminal-ansi-*` steps. Otherwise the alias resolves once on `<html>`, as the `--sidebar-*` aliases already do.

| Token | Light | Dark | Used for |
|---|---|---|---|
| `--status-green` | `var(--terminal-ansi-bright-green)` `#1a7f37` | `var(--terminal-ansi-green)` `#3fb950` | Green label text, icon, border |
| `--status-green-muted` | `var(--accent)` `#dafbe1` | `var(--accent)` `#0e2b16` | Green label fill |
| `--status-amber` | `oklch(0.554 0.117 75.008)` `#9a6700` | `var(--terminal-ansi-yellow)` `#d29922` | Amber label, banner icon |
| `--status-amber-muted` | `oklch(0.972 0.066 101.011)` `#fff8c5` | `color-mix(in oklch, var(--status-amber) 15%, transparent)` | Amber label and banner fill |
| `--status-purple` | `var(--terminal-ansi-magenta)` `#8250df` | `var(--terminal-ansi-magenta)` `#bc8cff` | Purple label |
| `--status-purple-muted` | `oklch(0.966 0.025 317.721)` `#fbefff` | `color-mix(in oklch, var(--status-purple) 15%, transparent)` | Purple label fill |
| `--status-purple-emphasis` | `var(--terminal-ansi-magenta)` | `oklch(0.584 0.205 295.559)` `#8957e5` | Solid state pill |
| `--status-red` | `var(--terminal-ansi-red)` `#cf222e` | `var(--terminal-ansi-red)` `#ff7b72` | Red label, danger text |
| `--status-red-muted` | `oklch(0.955 0.022 24.438)` `#ffebe9` | `color-mix(in oklch, var(--status-red) 15%, transparent)` | Red label and banner fill |
| `--status-red-emphasis` | `var(--terminal-ansi-red)` | `oklch(0.586 0.201 26.793)` `#da3633` | Solid state pill |
| `--status-emphasis-foreground` | `oklch(1 0 0)` | `oklch(1 0 0)` | Text on purple and red pills |

Green pills use `bg-primary text-primary-foreground`. Gray labels use `border-border text-muted-foreground`, and gray pills `bg-muted text-foreground`. Neither needs new tokens. Borders come from the opacity modifier (`border-status-amber/40`) rather than more tokens.

**Tailwind mapping.** Add to `@theme inline`: `--color-status-green`, `--color-status-green-muted`, `--color-status-amber`, `--color-status-amber-muted`, `--color-status-purple`, `--color-status-purple-muted`, `--color-status-purple-emphasis`, `--color-status-red`, `--color-status-red-muted`, `--color-status-red-emphasis` and `--color-status-emphasis-foreground`, each set to its `var(--status-…)`. For the terminal log box, also add `--color-terminal-ansi-{red,green,yellow,blue,magenta,cyan}`, each set to `var(--terminal-ansi-…)`. That yields `text-status-amber`, `bg-status-red-muted`, `text-terminal-ansi-blue` and so on, which are semantic utilities with no arbitrary values.

**Theme provider** (closes UI-003 for signed-in pages; the auth slice adds the auth-page toggle). Add `Theme.System = "system"` to `src/lib/enums/theme.ts` and reword its JSDoc, since `system` is not a class. `ThemeProvider` becomes `defaultTheme={Theme.System}` with `enableSystem`, keeping `attribute="class"`, `disableTransitionOnChange` and `storageKey="recruit-me-theme"`. `next-themes` only writes storage when `setTheme` runs, so anyone who never toggled starts following the OS, and anyone who did keeps their stored choice. `ThemeToggle` (used by `landing-nav.tsx`) already reads `resolvedTheme` and needs no change.

### Calls

| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `next-themes` `ThemeProvider` / `useTheme` | Client library | `src/shared-components/theme-provider.tsx`, `theme-toggle.tsx` | Kept; defaults changed |

### Bugs closed

UI-002, UI-003 (signed-in and landing pages; the auth-page toggle lands in the auth slice).

### QA

Setup: a browser profile with no `recruit-me-theme` in localStorage, and one with `light` stored; the OS set to dark.

1. [ ] Open `/` with no stored theme and the OS set to dark → the page paints dark with no light flash.
2. [ ] Switch the OS to light while the page is open → the page follows without a reload.
3. [ ] Open with `light` stored and the OS set to dark → the page stays light.
4. [ ] Use the landing nav theme toggle → the theme flips and the choice survives a reload.
5. [ ] Check `/dashboard`, `/org/[orgSlug]/pipelines`, a dialog, a dropdown and a select → buttons and inputs are 6px, cards 8px, and no focus ring is clipped.
6. [ ] Open the workbench → xterm and CodeMirror colours are unchanged; only corners changed.
7. [ ] Inspect `<html>` in devtools → every `--status-*` variable resolves to the table's value in both themes.
8. [ ] Contribution graph, charts and search status shimmer are unchanged.
9. [ ] Both themes checked; keyboard focus visible on every control; no console errors (no hydration warnings on `<html>`).

---

## Status labels

### The rule and how it is applied

Green = live (open, active, in progress). Amber = waiting on the viewer (awaiting review, no outcome, overdue). Purple = finished well (completed, hired, closed pipeline). Red = ended badly (declined, expired, rejected, no-show). Gray = not started or cancelled.

Two interpretations keep the rule from bending:

- Purple is only for the terminal outcome of a record. A healthy steady state, such as a synced GitHub account or a parsed resume, is green.
- Values that are not lifecycle states (roles, reasoning confidence, event source, stack tags) are gray labels and do not count as statuses.

### Mapping

`StatusTone` (`Green`, `Amber`, `Purple`, `Red`, `Gray`) lives in `src/lib/enums/status.ts`. Each domain gets a `Record<Enum, StatusTone>` constant beside its existing `*_LABELS` constant, so a missing value is a type error. The kit slice adds every constant below; page slices consume them.

| Domain | Value | Label shown | Tone | Rendered today | Constant |
|---|---|---|---|---|---|
| Assessment | `invited` | Invited | Candidate: amber · Business: gray | `AssessmentStatusBadge` in `assessments-panel.tsx`, `assessment-detail-panel.tsx`, lead `assessment-card.tsx`, `candidate-assessments-panel.tsx`, `assessment-progress.tsx` | `ASSESSMENT_STATUS_TONES` (keyed by `DashboardAudience`) in `src/lib/constants/assessments.ts` |
| | `accepted` | Provisioning | Green | same | same |
| | `in_progress` | In progress | Green | same | same |
| | `submitted` | Candidate: Submitted · Business: Awaiting review | Candidate: green · Business: amber | same | same, plus a business-only label override |
| | `completed` | Completed | Purple | same | same |
| | `declined` | Declined | Red | same | same |
| | `expired` | Expired | Red | same | same |
| | `cancelled` | Cancelled | Gray | same | same |
| Assessment flag | `isOverdue` | Overdue (a second label beside the status) | Amber | Destructive badge beside the status | Fixed tone inside `AssessmentStatusLabel` |
| Lead | `active` | Active | Green | `lead-header.tsx`, `closed-leads-panel.tsx`, `shortlist-control.tsx` | `LEAD_STATUS_TONES` in `src/lib/constants/leads.ts` |
| | `hired` | Hired | Purple | same | same |
| | `rejected` | Rejected | Red | same | same |
| | `withdrawn` | Withdrawn | Gray | same | same |
| Pipeline | `open` | Open | Green | Not rendered as a label; `pipelines-panel.tsx` groups by it | `PIPELINE_STATUS_TONES` in `src/lib/constants/pipelines.ts` |
| | `closed` | Closed | Purple | same | same |
| Call | `scheduled` (future) | Scheduled | Green | `calls-panel.tsx`, lead `call-card.tsx` | `CALL_STATUS_TONES` in `src/lib/constants/calls.ts` |
| | `scheduled` (end time passed) | No outcome | Amber | Not shown; derived in the overview and calls slices from `scheduledAt` + `durationMinutes` | Tone fixed where derived |
| | `completed` | Completed | Purple | same as scheduled | `CALL_STATUS_TONES` |
| | `no_show` | No-show | Red | same | same |
| | `cancelled` | Cancelled | Gray | same | same |
| Claim verdict (candidate) | `corroborated` | Corroborated | Green | `claim-verdicts-card.tsx` | `CLAIM_VERDICT_TONES` in `src/lib/constants/claims.ts` |
| | `partially_corroborated` | Partly corroborated | Gray | same | same |
| | `unsupported` | Couldn't check | Gray | same | same |
| | `contradicted` | Conflicts with evidence | Red | same | same |
| | `not_verifiable` | Not checkable | Gray | same | same |
| Claim verdict (recruiter) | all five | as above | Gray; filled for corroborated and partial, outline otherwise (see Decisions) | `candidate-verdict-badge.tsx` | Unchanged policy inside that component |
| GitHub sync | `pending` / null | Queued | Gray | Plain text in `github-link-card.tsx` | `GITHUB_SYNC_STATUS_TONES` in `src/lib/constants/github.ts` |
| | `syncing` | Syncing now | Green | same | same |
| | `synced` | Up to date | Green | same | same |
| | `failed` | Last sync failed | Red | same, plus a destructive alert | same |
| Resume parse | `pending` | Queued | Gray | Plain text in `resume-card.tsx` | `RESUME_PARSE_STATUS_TONES` in `src/lib/constants/resume.ts` |
| | `extracting` | Reading document | Green | same | same |
| | `parsing` | Parsing | Green | same | same |
| | `parsed` | Ready | Green | same | same |
| | `failed` | Parse failed | Red | same | same |
| Brief | `draft` | Draft | Gray | `briefs-panel.tsx`, `brief-editor-panel.tsx` | `ASSESSMENT_BRIEF_STATUS_TONES` |
| | `active` | Active | Green | same | same |
| | `archived` | Archived | Gray | same | same |
| Pull request | `open` / `merged` / `closed` | Open / Merged / Closed | Green / Purple / Red | Plain text in `pull-request-table.tsx` | `PULL_REQUEST_STATE_TONES` |
| | draft flag | Draft | Gray | Outline badge | Fixed tone |
| CI verdict | `passing` / `failing` / `running` / `no_runs` | as labelled | Green / Red / Gray / Gray | `pull-request-checks.tsx` | `PULL_REQUEST_CI_VERDICT_TONES`. Running is gray, following the colour rule with no amber exception for GitHub's pending colour. |
| Check run | `success` · `failure`, `timed_out` · `action_required` · `neutral`, `cancelled`, `skipped`, `stale` | as labelled | Green · Red · Amber · Gray | Plain text in `pull-request-checks.tsx` | `CHECK_RUN_CONCLUSION_TONES` |
| GitHub App | `active` / `suspended` / `removed` | Connected / Suspended on GitHub / Uninstalled on GitHub | Green / Amber / Red | `github-installation-panel.tsx` | `GITHUB_INSTALLATION_STATUS_TONES` |
| Resume suggestion | `high` / `medium` / `low` | as labelled | Amber / Gray / Gray | `revision-comment-card.tsx` | `RESUME_SUGGESTION_SEVERITY_TONES` |
| Workbench sandbox | Connecting, `creating`, `running`, `paused`, `terminated`, `failed` | Connecting / Starting / Ready / Paused / Closed / Failed | Dot: gray / gray / green / gray / gray / red | `ConnectionPill` in `workbench-header.tsx` | File-local in that header |

### Replacing today's badge components

- `src/shared-components/assessment-status-badge.tsx` becomes `assessment-status-label.tsx` (`AssessmentStatusLabel`, renamed from `AssessmentStatusBadge`). It takes `status`, `isOverdue` and `audience: DashboardAudience`, reads the label from `ASSESSMENT_STATUS_LABELS` (with the business-side "Awaiting review" override for `submitted`) and the tone from `ASSESSMENT_STATUS_TONES`, and renders one `StatusLabel`, plus an amber "Overdue" label when flagged. The kit slice updates the five call sites (imports and an `audience` prop only). The per-status `Badge` variant map is deleted.
- Page-local maps (`VERDICT_BADGE_VARIANTS` in `claim-verdicts-card.tsx` and `pull-request-checks.tsx`, `SEVERITY_BADGE_VARIANTS`, and the inline `variant={… ? "secondary" : "outline"}` in `lead-header.tsx`, `call-card.tsx`, `calls-panel.tsx`, `closed-leads-panel.tsx`, `github-installation-panel.tsx`, `briefs-panel.tsx`) are replaced by `<StatusLabel tone={X_TONES[v]} label={X_LABELS[v]} />` in the slice that redesigns each page. No domain gets a one-line wrapper component.
- `candidate-verdict-badge.tsx` keeps its one-prop API and policy. Only its classes move to `StatusLabel`'s gray styling.

---

## Component kit (`ui-kit`)

### Today

`src/shared-components/` holds composed domain pieces (metric tiles, milestones, workbench panels) but no layout-level kit. Pages build boxes from shadcn `Card`, statuses from `Badge` variants, empty states as ad-hoc muted paragraphs (for example `CallSection` in `calls-panel.tsx`), and loading with one `loading.tsx` of three `Skeleton` cards. Installed shadcn primitives include `alert`, `badge`, `button`, `card`, `dropdown-menu`, `input`, `separator`, `sidebar`, `skeleton`, `table`, `tabs` and `tooltip`. `avatar`, `breadcrumb` and `toggle-group` are not installed.

### Target

`storyboard.html#kit`. Every component below lives in `src/shared-components/` as its own file (several named exports per file is fine; no `index.ts`). shadcn installs go to `src/shadcn-components/` via `bunx shadcn@latest add avatar breadcrumb toggle-group`. Page-specific pieces (repo card, score bar, assessment stepper, date tile) are built in their page slices and only promoted here when a second page needs them.

| Component | File | Purpose | Props (in words) | Built on | Replaces |
|---|---|---|---|---|---|
| `StatusLabel` | `status-label.tsx` | Outlined, tinted pill for a status in lists, metadata and timelines | `tone: StatusTone`, `label`, optional leading Phosphor `icon` | `Badge` (`outline`) with a tone → class map (`text-status-X bg-status-X-muted border-status-X/40`) | Status `Badge` variant maps (see Status labels) |
| `AssessmentStatusLabel` | `assessment-status-label.tsx` | Assessment status plus overdue flag | `status`, `isOverdue`, `audience` | `StatusLabel` | `assessment-status-badge.tsx` |
| `StatePill` | `state-pill.tsx` | Solid pill for the one headline state in a page header | `tone` limited to Green, Purple, Red or Gray (a named `StatePillTone` type excluding Amber), `label`, optional `icon` | `Badge` | Status badges beside page titles (`lead-header.tsx` and others, in their slices) |
| `StageIndicator` | `stage-indicator.tsx` | Pips plus the stage name | `stageName`, `stageIndex`, `stageCount`. Pips fill up to `stageIndex` of `stageCount` — the stage's position in its own pipeline's stage order (`PipelineStageSummary.position` and `PipelineSummary.stageCount`), not a fixed per-kind table. This works the same for a `Custom` stage as for any other. | Plain markup, `bg-primary` and `bg-muted` pips | Stage text in lead header, board cards and lists (page slices) |
| `ListBox` | `list-box.tsx` | GitHub-style bordered box: header row, divided rows, optional footer | Exports `ListBox` (container), `ListBoxHeader`, `ListBoxRow`, `ListBoxFooter` and `ListBoxTabs`. `ListBoxHeader` is a union on `variant`: `Title` (title, optional count, optional actions slot) or `Custom` (children). `ListBoxTabs` takes items `{ label, count?, href, isActive, icon }` for the storyboard's "14 Active / Closed" links. `ListBoxRow` takes children and optional `isInteractive` for hover. | Plain markup with `border-border`, `rounded-md`, and a header of `bg-muted/50 dark:bg-card` | `Card` + `CardContent` + `divide-y` lists across org and candidate panels |
| `EmptyState` | `empty-state.tsx` | Icon, title, one sentence, optional action | `icon`, `title`, `description`, optional `action` node; `placement` is `InBox` (no border, sits inside `ListBox`) or `Standalone` (dashed border) | Plain markup, `Button` in the action slot | Muted "No … yet" paragraphs (`calls-panel.tsx`, `briefs-panel.tsx` and others) |
| `SkeletonRows` | `skeleton-rows.tsx` | Loading placeholder shaped like `ListBox` rows | `rowCount`, `hasAvatar`, `hasTrailingLabel`, `hasHeader` | `Skeleton`, with `motion-reduce:animate-none` | The three-card `src/app/dashboard/(shell)/loading.tsx` and future `loading.tsx` files |
| `AlertBanner` | `alert-banner.tsx` | Inline banner for deadlines, failures, confirmations | `tone` of Amber, Red, Green or Gray; `icon`; `children` message; optional `action`. Red uses `role="alert"`, others `role="status"`. | `Alert`, `AlertDescription` | `Alert variant="destructive"` blocks (`github-link-card.tsx`, `lead-header.tsx`, settings) in their slices |
| `Timeline` | `timeline.tsx` | Issue-style vertical rail | Exports `Timeline` (the rail), `TimelineEvent` and `TimelineComment`. `TimelineEvent` takes `icon`, `tone` for the dot, `children` sentence and `occurredAt`. `TimelineComment` takes `author` (name, image), `meta` text, `children` body and optional `actions`. A composer is a `TimelineComment` whose body is a form. | Plain markup, `UserAvatar` | `lead-timeline.tsx` list markup; milestone lists (page slices) |
| `MetadataSidebar` | `metadata-sidebar.tsx` | Right column of facts on detail pages | Exports `MetadataSidebar` and `MetadataSection` (`title`, optional `action` such as a "Manage" link, `children`). `MetadataRow` covers key/value lines. | `Separator` | Header metadata lines on lead and assessment detail pages (page slices) |
| `FilterBar` | `filter-bar.tsx` | Qualifier search box, filter menu, view toggle | Controlled: `query`, `onQueryChange`, `placeholder`, `qualifierKeys` (for example `stage`, `lang`), optional `filterMenu` slot, optional `trailing` slot for the view toggle. Qualifier syntax is `key=value` (for example `stage=assessment lang=go`), matching the search flags. Parsing lives in `src/lib/helpers/common/parse-filter-query.ts`, which returns the named `ParsedFilterQuery` type from `src/lib/types/filter-query.ts`. | `Input`, `DropdownMenu`, `ToggleGroup` (new) | Nothing today; the pipeline list view uses it first |
| `PageHeader` | `page-header.tsx` | Title row with state, meta line and actions, bottom border | `title`; optional `leading` (avatar or workspace mark), `state` (a `StatePill` or an `AssessmentStatusLabel` — `StatePill` has no amber, so assessment pages pass `AssessmentStatusLabel` here instead of forcing an amber state into a pill), `meta` and `actions`. Actions wrap under the title below `sm`. | Plain markup | Per-panel `<h1 className="text-2xl …">` headers |
| `BreadcrumbTrail` | `breadcrumb-trail.tsx` | Presentational breadcrumbs | `items: BreadcrumbItem[]` (`label`, `href` or null for the current page). Middle items collapse to an ellipsis below `md` when there are more than three. Labels truncate. | `Breadcrumb*` (new) | Nothing (no breadcrumbs today); used by the shell header and workbench header |
| `TerminalLogBox` | `terminal-log-box.tsx` | Log-shaped content in a box, the only terminal styling outside the workbench | Exports `TerminalLogBox` (`title`, optional `isLive` dot, optional `headerAside`, `children`) and `TerminalLogLine` (`timestamp` node, `kind` label, `kindTone` of Green, Blue, Yellow, Magenta or Muted, `children`). The body is a mono `ol` on `bg-muted/50` that scrolls horizontally. `TerminalCaret` is optional at the end. | `ListBox`, existing `terminal-caret.tsx` | Nothing yet; hosts the prompt log on the candidate assessment page and the org events log (page slices) |
| `MetricTile` (existing) | `metric-tile.tsx` + new `metric-tile-grid.tsx` | Headline number cells in a divided box | `MetricTile` keeps `label`, `value` and `detail`, but renders a bordered cell instead of a `Card`. `MetricTileGrid` takes `columns` (2 or 3) and wraps tiles in a `ListBox` body with `divide-x` / `divide-y`. | Plain markup | `Card` tiles. `assessment-metric-tiles.tsx` swaps its grid `div` for `MetricTileGrid`; `workbench-metrics-panel.tsx` follows. |
| `UserAvatar` | `user-avatar.tsx` | GitHub avatar from `user.image` with an initials fallback | `name`, `image: string \| null`, `size` (`Xs`, `Sm`, `Md`, `Lg`, `Xl`, enum in `src/lib/enums/avatar.ts`). Initials come from `src/lib/helpers/common/to-initials.ts`; the fallback is `bg-muted text-muted-foreground`. | `Avatar`, `AvatarImage`, `AvatarFallback` (new) | Nothing (no avatars today) |
| `WorkspaceMark` | `workspace-mark.tsx` | Workspace initial square | `name`, `size` | Plain markup on `bg-accent text-accent-foreground` | Nothing |
| `BrandMark` | `brand-mark.tsx` | recruit-me "r/" mark plus optional wordmark | `hasWordmark` | Plain markup on `bg-foreground text-background` | `GithubLogo` used as the brand in both sidebars (the landing half of UI-006 is the landing slice's) |
| `Button` (existing) | `src/shadcn-components/button.tsx` | Storyboard button set | Add one `danger` variant: outline border with `text-status-red`, and `hover:bg-status-red-muted`. The storyboard's default bordered button is the existing `outline`; primary is `default`; ghost is `ghost`. | cva | Solid `destructive` buttons for non-confirm actions (page slices) |

Unit tests (Vitest, `tests/unit/common/`): `parse-filter-query.test.ts` (qualifiers with comma lists, free text, unknown keys left in text, repeated keys merged) and `to-initials.test.ts` (one word, many words, empty or whitespace names, non-Latin names).

**Canonical names.** Other docs reference these kit exports by these exact names, not a synonym: the banner component is `AlertBanner` (never "flash" or "destructive alert"); the bordered and red button variants are `outline` and `danger` (never "secondary" or "danger-text"). The assessment stepper stays page-local — it is not a kit component and is not promoted here until a second page needs it.

**Ownership boundary.** `ui-kit` owns the assessment tone map — `ASSESSMENT_STATUS_TONES` and the labels it reads from `ASSESSMENT_STATUS_LABELS` — and four shared assessment/workbench files: `assessment-status-badge.tsx` (renamed `assessment-status-label.tsx`), `metric-tile.tsx`, `assessment-metric-tiles.tsx` and `workbench-metrics-panel.tsx`. Every other shared `assessment-*`, `workbench-*` and `agent-*` component used by both the candidate and company assessment pages is restyled later, by `ui-assessment-evidence` (05); the candidate assessment slice depends on it and does not touch these four files.

### Later

- Hue-per-person avatar fallbacks like the storyboard's: the palette would need a family of tokens outside the semantic set. Fallbacks stay neutral.
- Extend invitation expiry action: the storyboard's kit panel shows it, but invitation expiry isn't loaded by any company-side page yet, so there's no data for the action to extend.

### Bugs closed

None directly. The tokens and kit enable UI-001 and UI-004.

---

## Dev kit preview page (`ui-kit`)

### Route and production guard

- Route `/dev/kit`: `src/app/dev/kit/page.tsx` (a thin server page) renders `KitPreview` from `src/app/dev/kit/components/kit-preview.tsx`. Interactive sections are client components in the same `components/` folder. Fixtures are file-local constants with illustrative names.
- Guard: `src/app/dev/layout.tsx` calls `notFound()` when `process.env.NODE_ENV === "production"`, and its `metadata` sets `robots: { index: false }`. Next inlines `NODE_ENV` at build time, so a production build (including `bun run check`'s `next build` and any preview deployment) serves the root 404. This follows the existing direct read in `src/app/org/[orgSlug]/actions.ts`. `NODE_ENV` is set by Next rather than by deploy config, so `src/env.ts` and `.env.example` do not change.
- `src/middleware.ts` does not need a change. It only gates `/dashboard` and `/org` on a session cookie, so `/dev/kit` needs no sign-in in development. The page reads no data and calls no actions, so being signed out costs nothing.
- `/dev` does not collide with workspace slugs, which live under `/org`.

### What it renders

In `#kit` order, each section headed with the component's file path:

1. A theme selector (System, Light, Dark) using `useTheme`.
2. The colour rule, with a swatch row for every `--status-*` token.
3. Status labels by domain, generated by iterating each enum with its `*_TONES` and `*_LABELS` constants. Assessment appears once per audience, with an overdue example.
4. State pills in all four tones.
5. `StageIndicator` at a few positions (first, middle, last of a short pipeline) and for a custom stage name.
6. Buttons in every variant and size, including `danger` and disabled.
7. `ListBox` with a title header and count, `ListBoxTabs`, five rows and a footer.
8. `EmptyState` in both placements.
9. `SkeletonRows` with and without avatar.
10. `AlertBanner` in all four tones, one with an action.
11. `Timeline` with events in each tone, a comment and a composer.
12. `MetadataSidebar` beside the timeline.
13. `FilterBar` with live parsed-qualifier output and a List/Board toggle.
14. `PageHeader` with leading avatar, state pill, meta and two actions.
15. `BreadcrumbTrail` with one, three and five items.
16. `TerminalLogBox` with a live dot and a long line.
17. `MetricTileGrid` with a null metric.
18. `UserAvatar` at every size, with a working image, a broken image URL and no image.
19. `WorkspaceMark` and `BrandMark`.

The shell's switcher and account menu are not previewed here, because they call `signOut` and `updateSearchVisibility`. They are verified in place (shell QA).

### Calls

| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `notFound()` in production | Redirect (404) | `src/app/dev/layout.tsx` (new) | Added; routing only, no data |
| `next-themes` `useTheme` | Client library | kit preview theme selector | Added (existing library) |

### QA

Setup: the user runs `bun dev`. For step 13 the user also runs `bun run build` then `bun run start`. Any account, or signed out.

1. [ ] Open `/dev/kit` signed out → the page renders with no redirect to login.
2. [ ] Switch System, Light and Dark → every section recolours; System follows the OS.
3. [ ] Status label grid → every value of `AssessmentStatus`, `LeadStatus`, `PipelineStatus`, `CallStatus`, `ClaimVerdict`, `GithubSyncStatus`, `ResumeParseStatus`, `AssessmentBriefStatus`, `PullRequestState`, `PullRequestCiVerdict`, `CheckRunConclusion`, `GithubInstallationStatus` and `ResumeSuggestionSeverity` appears with the tone from the Status labels table.
4. [ ] Devtools contrast checker on one label per tone, and on the purple and red pills → ≥ 4.5:1 in both themes.
5. [ ] `StageIndicator` → pips fill to each example's `stageIndex` of `stageCount` (for example 1 of 4, 3 of 4); a custom stage name renders correctly at its position.
6. [ ] Buttons → hover, focus and disabled states; `danger` turns tinted on hover; `cursor-pointer` on all.
7. [ ] `ListBox` → rows highlight on hover; `ListBoxTabs` links are focusable and show the active tab; the footer sits flush.
8. [ ] `EmptyState` action button → focusable, keyboard-activatable.
9. [ ] `SkeletonRows` → shimmer runs; with OS reduced motion on, it stops.
10. [ ] `AlertBanner` → red is announced as an alert, others as status (screen reader or accessibility tree).
11. [ ] `FilterBar` → typing `stage=call,offer lang=go queue` shows `stage=[call, offer]`, `lang=[go]`, text `queue`; the filter menu inserts a qualifier; the view toggle flips `aria-pressed`; clearing empties the parse.
12. [ ] Narrow the window to 375px → `PageHeader` actions wrap; the breadcrumb collapses middle items; `TerminalLogBox` scrolls horizontally inside its box; the page body never scrolls sideways.
13. [ ] Production build: `/dev/kit` and `/dev` return 404.
14. [ ] Regression, `AssessmentStatusLabel`: `/org/[orgSlug]/assessments`, an org assessment detail page, a lead with an assessment, `/dashboard/assessments` and a candidate assessment detail page → each shows the status (Provisioning for accepted), the business side shows "Awaiting review" for submitted, and an overdue assessment shows the amber Overdue label.
15. [ ] Regression, `MetricTile`: org assessment detail, candidate assessment detail (in progress, submitted, completed) and the workbench metrics panel → the same six numbers, dashes for null, now in a divided box.
16. [ ] Both themes checked; keyboard focus visible on every control; no console errors (no `img` hydration warnings from `UserAvatar`).

---

## Shared sidebar shell (`ui-shell`)

### Today

`src/app/dashboard/(shell)/layout.tsx` and `src/app/org/[orgSlug]/layout.tsx` each render `SidebarProvider > <Side>Sidebar > SidebarInset`, with an identical sticky `h-14` header holding only `SidebarTrigger`. `AppShell` (`src/shared-components/app-shell.tsx`) now owns padding and width once: a `px-4 py-6 sm:px-6` content wrapper around a single `mx-auto w-full max-w-[120rem]` cap that only bites on ultra-wide monitors. Panels never set their own page-level max-width; forms cap their own field groups (typically `max-w-2xl`), and long prose caps with `max-w-prose`.

`DashboardSidebar` (`src/app/dashboard/components/dashboard-sidebar.tsx`) has:

- a `GithubLogo` wordmark linking to `/dashboard`
- five nav items (Profile exact-matched, the rest prefix-matched)
- a "Workspaces" group of joined workspaces, pending invitations ("Join {name}") and "Create a workspace"
- a footer with `SidebarVisibilityToggle`, `ThemeToggle` and `SignOutButton`

`OrgSidebar` (`src/app/org/[orgSlug]/components/org-sidebar.tsx`) has:

- the same wordmark, linking to the org root
- `OrgSwitcher`, a `Select` that does `router.push`
- six nav items, plus Settings for owners and admins
- a footer with "Your candidate profile", `ThemeToggle` and `SignOutButton`

Both sidebars use the default `offcanvas` collapse, so theme and sign-out vanish when collapsed (UI-001).

### Calls

| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireUser()` | RSC read (redirects to `/login` with callback) | `src/server/auth.ts`, in `dashboard/layout.tsx` and `(shell)/layout.tsx` | Kept. `name`, `email` and `image` now also go to the account menu. |
| `findProfileSearchability({ userId })` | RSC read | `src/server/services/candidate-profile/find-profile-searchability.ts`, candidate shell layout | Kept; moved to the account menu checkbox |
| `listUserOrganizations({ userId })` | RSC read | `src/server/services/organizations/list-user-organizations.ts`, both layouts | Kept; moved into the workspace switcher (oldest membership first, unchanged) |
| `listPendingInvitationsForEmail({ email })` | RSC read | `src/server/services/organizations/list-pending-invitations-for-email.ts`, candidate shell layout | Kept; the sidebar "Workspaces" group |
| `requireWorkspace(orgSlug)` | RSC read (`notFound()` for non-members and missing orgs) | `src/server/organizations.ts`, org layout | Kept; supplies the active workspace and role |
| `requireUser()` (memoized) | RSC read | `src/server/auth.ts`, already called inside `requireWorkspace` | Kept; the org layout now also reads it directly for the account menu. Same cached call, no new query. |
| `updateSearchVisibility` | Server action | `src/app/dashboard/actions.ts`, from `sidebar-visibility-toggle.tsx` | Moved into the account menu; optimistic flip and rollback on `!result.ok` kept |
| `signOut()` then `router.replace(AppRoute.Login)` + `router.refresh()` | Better Auth client + redirect | `src/lib/auth-client`, from `sign-out-button.tsx` | Moved into the account menu; pending "Signing out…" state kept |
| `setTheme` | Client library (`next-themes`) | `theme-toggle.tsx` in both sidebar footers | Moved into the account menu as System, Light and Dark |
| `router.push(buildOrgRoute(...))` / `router.push(AppRoute.OrgNew)` | Client navigation | `org-switcher.tsx` | Replaced by `Link` items in the switcher (same destinations) |
| Nav, workspace, invitation, "Create a workspace" and "Your candidate profile" links | Client navigation | both sidebars | Kept; regrouped as below |
| Sidebar open state cookie `sidebar_state` | Cookie | `src/shadcn-components/sidebar.tsx` (written on toggle) | Kept; layouts now also read it via `cookies()` for `defaultOpen` |
| Cookie gate plus `REQUEST_PATHNAME_HEADER` | Middleware | `src/middleware.ts` | Unchanged |

### Target

The `aside.side-nav` and `header.m-head` markup in `storyboard.html#overview` and `#profile`, and the "Sidebar menus" panel in `#kit`.

**Components.**

| Component | File | Notes |
|---|---|---|
| `AppShell` | `src/shared-components/app-shell.tsx` | Server-compatible composition: `SidebarProvider` (`defaultOpen` from the cookie), `AppSidebar`, then `SidebarInset` holding `AppShellHeader` and a `flex-1 px-6 py-6` content wrapper. Props are a union on `context: AppShellContext` (`src/lib/enums/app-shell.ts`). `Candidate` carries `account`, `workspaces`, `pendingInvitations`, `isSearchable` and `defaultOpen`. `Workspace` carries `account`, `workspaces`, `activeWorkspace` (`WorkspaceContext`) and `defaultOpen`. |
| `AppSidebar` | `src/shared-components/app-sidebar.tsx` | `"use client"`. `Sidebar collapsible="icon"`, holding `WorkspaceSwitcher` in the header, the nav groups, the candidate-only "Workspaces" group, `AccountMenu` in the footer, and `SidebarRail`. Nav items render `SidebarMenuButton asChild isActive tooltip={label}` around `Link`; clicking one calls `setOpenMobile(false)`. The active item uses `bg-background` with an inset `ring-border` and a `before:bg-primary` left bar. |
| `WorkspaceSwitcher` | `src/shared-components/workspace-switcher.tsx` | `"use client"`. A `DropdownMenu` whose trigger is a `SidebarMenuButton size="lg"`. On the workspace side the trigger shows `WorkspaceMark`, name and slug (mono). On the candidate side it shows `BrandMark` and "Candidate profile". The menu has a "Switch to" label; "Your candidate profile" (checked on the candidate side); the workspaces in service order (the active one checked); a separator; and "Create a workspace". Every item is `DropdownMenuItem asChild` around `Link`. When collapsed, only the mark shows and the menu opens to the right. |
| `AccountMenu` | `src/shared-components/account-menu.tsx` | `"use client"`. The trigger shows `UserAvatar`, name and email. The menu has "Signed in as {email}"; a `DropdownMenuRadioGroup` for System, Light and Dark (the selection renders only after mount, like `ThemeToggle`'s guard); on the candidate side only, a `DropdownMenuCheckboxItem` "Visible in company search" that updates optimistically and rolls back; and "Sign out", which calls `preventDefault` on select so the menu stays open showing "Signing out…". Props are a union on `context`. |
| `AppShellHeader` | `src/shared-components/app-shell-header.tsx` | `"use client"`. Sticky, `h-13`, `border-b border-border bg-background`, holding `SidebarTrigger`, a vertical `Separator` and `BreadcrumbTrail`. It reads the page trail from the store, or derives one. |
| Breadcrumb store | `src/stores/breadcrumb-store.ts` | Zustand, flat: `trail: BreadcrumbItem[] \| null` and `setTrail`. Written only from effects, so the server always renders the derived trail. |
| `BreadcrumbTrailSetter` | `src/shared-components/breadcrumb-trail-setter.tsx` | `"use client"`, renders `null`. Sets `trail` from its `items` prop on mount and update, and clears it on unmount (syncs the page with the shell). |
| Nav config | `src/lib/constants/app-shell.ts` (`CANDIDATE_NAV_GROUPS`), `src/lib/helpers/app-shell/build-workspace-nav-groups.ts` | Plain data (`AppNavGroup`, `AppNavItem` in `src/lib/types/app-shell.ts`) with an `AppNavIcon` enum mapped to Phosphor icons inside `AppSidebar`. Icons are functions and cannot cross the server/client boundary, so the layouts pass data. |
| Active matching | `src/lib/helpers/app-shell/is-nav-item-active.ts` | An item's `match` is a union on `AppNavMatch`: `Exact` or `Prefix` with a `prefixes` list. It matches when the pathname equals a prefix or starts with it plus `/`. |
| Breadcrumb derivation | `src/lib/helpers/app-shell/resolve-breadcrumb-trail.ts` | Input object: `pathname`, `navGroups`, optional `root` crumb. Returns root plus the matched nav item (a link unless the pathname equals its href). |
| Account type | `src/lib/types/app-shell.ts` | `AppShellAccount`: `name`, `email`, `image: string \| null`. |

**What moves where.**

| From | Today | To |
|---|---|---|
| Both layouts | `SidebarProvider` / `SidebarInset` / sticky header / content wrapper JSX | `AppShell` |
| `dashboard-sidebar.tsx` | `GithubLogo` wordmark | `BrandMark` in the switcher trigger |
| `dashboard-sidebar.tsx` | `NAV_ITEMS`, `isRouteActive` | `CANDIDATE_NAV_GROUPS`, `is-nav-item-active.ts` |
| `dashboard-sidebar.tsx` | Joined workspaces in `WorkspacesGroup` | `WorkspaceSwitcher` |
| `dashboard-sidebar.tsx` | Pending invitations, "Create a workspace" | `AppSidebar` candidate "Workspaces" group ("Create a workspace" also in the switcher) |
| `sidebar-visibility-toggle.tsx` | Footer switch | `AccountMenu` checkbox item |
| `org-sidebar.tsx` | `buildNavItems`, `isNavItemActive` | `build-workspace-nav-groups.ts`, `is-nav-item-active.ts` |
| `org-switcher.tsx` | `Select` plus `CREATE_WORKSPACE_VALUE` sentinel | `WorkspaceSwitcher` links (no sentinel) |
| `org-sidebar.tsx` | Footer "Your candidate profile" | `WorkspaceSwitcher` first item |
| Both footers | `ThemeToggle`, `SignOutButton` | `AccountMenu` |

Deleted in this slice once unused: `dashboard-sidebar.tsx`, `sidebar-visibility-toggle.tsx`, `org-sidebar.tsx`, `org-switcher.tsx` and `src/shared-components/sign-out-button.tsx`. `theme-toggle.tsx` stays because `landing-nav.tsx` uses it.

**Nav items.**

| Side | Group | Label | Href | Match | Visibility |
|---|---|---|---|---|---|
| Candidate | — | Overview | `/dashboard` | Exact | All |
| | — | GitHub | `/dashboard/github` | Prefix | All |
| | — | Resume | `/dashboard/resume` | Prefix (covers `/revise`) | All |
| | — | Assessments | `/dashboard/assessments` | Prefix (covers detail) | All |
| | — | Calls | `/dashboard/calls` | Prefix | All |
| | Workspaces | Join {organizationName} | `buildOrgInvitationRoute` | — | One per pending invitation |
| | Workspaces | Create a workspace | `/org/new` | — | All |
| Workspace | — | Search | `…/search` | Prefix | All members |
| | — | Pipelines | `…/pipelines` | Prefix on `pipelines` and `leads` | All members |
| | — | Briefs | `…/briefs` | Prefix | All members |
| | — | Assessments | `…/assessments` | Prefix (covers `/events`) | All members |
| | — | Calls | `…/calls` | Prefix | All members |
| | Workspace | Members | `…/members` | Prefix | All members |
| | Workspace | Settings | `…/settings` | Prefix | `ORGANIZATION_MANAGER_ROLES` only (owner, admin) |

The overview slice prepends Overview (`/org/[orgSlug]`, Exact) to the workspace list. Matching `leads` under Pipelines is new: today no item is active on a lead page.

**Breadcrumbs without new data.** `AppShellHeader` renders `resolveBreadcrumbTrail` unless the store has a trail.

- On the workspace side the root crumb is the workspace slug, linking to the org root; on the candidate side there is no root.
- The derived trail is root plus section, for example "northwind / Pipelines" or "Assessments".
- A page that already loads an entity name renders `<BreadcrumbTrailSetter items={…} />` from its existing server panel. Examples: the lead page's pipeline and candidate names, a brief title, an assessment's brief title. The setter's items replace everything after the root.
- Page slices add the setters; this slice ships only the mechanism and derived trails.
- Trade-off: on a hard load the trailing entity crumb appears after hydration. Client navigations swap it in the same commit, because React runs the old page's cleanup before the new page's effect.

**Collapse behaviour.**

- `collapsible="icon"`: the trigger button, Ctrl/Cmd+B (built into `SidebarProvider`) and the rail all collapse the sidebar to a 3rem icon rail.
- Group labels hide; nav and invitation items show tooltips; the switcher shows its mark; the account menu shows the avatar. Theme and sign-out stay reachable (UI-001).
- Both layouts read the `sidebar_state` cookie with `(await cookies()).get(...)` and pass `defaultOpen`, so a collapsed sidebar does not flash open on reload. The cookie name goes in `src/lib/constants/app-shell.ts` as `SIDEBAR_STATE_COOKIE`, with a comment that it must match the shadcn file. Both layouts are already dynamic.
- Below 768px (`use-mobile.ts`) the sidebar is shadcn's sheet, opened from the header trigger; following a nav, workspace or invitation link closes it.

### Changes

- **UI work:** as above. Sidebar tokens in `globals.css`: `--sidebar` becomes `oklch(0.985 0 0)` in `:root` and `var(--card)` in `.dark`; `--sidebar-accent` becomes `var(--muted)`; `--sidebar-accent-foreground` becomes `var(--foreground)`. Unit tests: `tests/unit/app-shell/is-nav-item-active.test.ts`, `build-workspace-nav-groups.test.ts` (member vs owner/admin, order, `leads` under Pipelines) and `resolve-breadcrumb-trail.test.ts`.
- **Later:**
  - Pending invitations in the company-side switcher: the org layout does not load them, and adding a read to an existing layout is outside the scope rule.
  - Workspace logos in the switcher: `organization.logo` exists, but `WorkspaceSummary` does not return it.
  - Member count or plan under the workspace name: not in `WorkspaceSummary`.
  - "Last used workspace" ordering: nothing stores it; the list stays oldest membership first.
  - Nav counts, ⌘K and notifications are already in the storyboard's Later notes.

### Bugs closed

UI-001.

### QA

Setup: account A has a GitHub-linked account (so `user.image` is set), membership in workspace W1 as owner and W2 as member (W1 joined first), a pending email invitation to W3, search visibility off, and at least one assessment, a resume with a revision, and a lead in W1. Account B is email-only, with no workspaces.

1. [ ] A opens `/dashboard` → the sidebar shows Overview (active), GitHub, Resume, Assessments and Calls, then a "Workspaces" group with "Join W3" and "Create a workspace".
2. [ ] Click each candidate nav item → it navigates and becomes active. Open an assessment detail → Assessments stays active. Open `/dashboard/resume/revise` → Resume stays active.
3. [ ] Open the switcher on the candidate side → "Your candidate profile" is checked, then W1 and W2 in that order, then "Create a workspace". Each item navigates to its destination.
4. [ ] Click "Join W3" → lands on `/org/invitations/[id]`. Accept, return to `/dashboard` → "Join W3" is gone and W3 is in the switcher.
5. [ ] Click "Create a workspace" in the group and in the switcher → both reach `/org/new`.
6. [ ] Account menu → shows A's GitHub avatar, name and email. As B → initials. With A's image URL blocked in devtools → initials, no broken image.
7. [ ] Tick "Visible in company search" → the check appears immediately; reload → still ticked. Go offline in devtools and untick → it rolls back to ticked.
8. [ ] Theme radio → System, Light and Dark each apply and survive a reload; the selected radio matches after the reload.
9. [ ] Sign out → the item shows "Signing out…" and is disabled, the app lands on `/login`, and browser Back does not show the dashboard.
10. [ ] Open `/org/W1/pipelines` → the switcher trigger shows the W1 mark, name and slug; W1 is checked. Choosing W2 goes to `/org/W2` (which redirects to its pipelines). "Your candidate profile" goes to `/dashboard`.
11. [ ] As owner of W1 → Members and Settings appear under "Workspace". In W2 (member) → Settings is absent. Visiting `/org/W2/settings` directly still redirects to the workspace root.
12. [ ] Open a lead in W1 → Pipelines is active. Open a brief → Briefs. Open an assessment's events page → Assessments.
13. [ ] Visit `/org/not-a-workspace/pipelines`, and B visiting `/org/W1/pipelines` → 404, as today.
14. [ ] Signed out, open `/dashboard/calls` → redirected to `/login` with the callback kept; after sign-in, lands on `/dashboard/calls`.
15. [ ] Breadcrumbs → `/dashboard/calls` shows "Calls" as the current crumb (not a link, `aria-current="page"`). `/org/W1/briefs/[id]` shows "W1-slug / Briefs", both links, until that page's slice adds a setter.
16. [ ] Collapse with the trigger, then with Ctrl/Cmd+B, then with the rail → icon rail. Tooltips appear on hover and on keyboard focus. The switcher and account menu open and work while collapsed. Reload → still collapsed with no flash.
17. [ ] At 375px width → the trigger opens the sheet; tapping a nav item navigates and closes it; the account menu works inside the sheet.
18. [ ] Keyboard only → Tab reaches the trigger, switcher, nav items, group links and account menu. Menus open with Enter or Space, arrow keys move, and Escape closes and returns focus to the trigger.
19. [ ] Throttle the network and open `/dashboard` → the existing loading skeleton renders inside the shell's content area.
20. [ ] Open `/dashboard/assessments/[id]/workbench` → no sidebar. Open `/org/new`, `/org/join/[token]` and `/org/invitations/[id]` → no sidebar, unchanged.
21. [ ] As B → the switcher shows "Your candidate profile" and "Create a workspace" only; no "Join" items.
22. [ ] With a 60-character workspace name and eight workspaces → the trigger truncates and the menu scrolls.
23. [ ] Both themes checked; keyboard focus visible on every control; no console errors (watch for hydration warnings from the theme radio and avatar).

---

## Workbench header (`ui-workbench-header`)

### Today

`src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/layout.tsx` gates on `requireUser` and `loadWorkbench` (owner, workbench environment, in progress; otherwise redirect to the detail page). It renders `WorkbenchTelemetryProvider` around a full-viewport column of `WorkbenchHeader`, the panes and a `Toaster`.

`WorkbenchHeader` (`components/workbench-header.tsx`) is a 40px (`h-10`) bar with `border-border/60`. Its contents are:

- a ghost "← Assessment" link to the detail page
- the brief title
- centred Worktrees and Diff pane toggles (`aria-pressed`, `useWorkbenchStore.setPaneOpen`)
- a large-screen hint while the repository is `Provisioned`
- `ConnectionPill` (a dot and a mono label from the store's `sandboxStatus`)
- an outline "Create pull request" link to `{htmlUrl}/compare` in a new tab

### Calls

| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireUser()` | RSC read | `src/server/auth.ts` | Kept |
| `loadWorkbench({ userId, assessmentId })` | RSC read | `src/server/services/workbench/load-workbench.ts` | Kept |
| Redirect to `${AppRoute.Assessments}/${assessmentId}` | Redirect | workbench `layout.tsx` | Kept |
| Browser telemetry via `navigator.sendBeacon` | API route | `/api/workbench/telemetry` from `workbench-telemetry.tsx` | Kept |
| `useWorkbenchStore` (`connection`, `paneLayout`, `setPaneOpen`) | Client store (fed by the workbench WebSocket) | `src/stores/workbench-store.ts` | Kept |
| "Create pull request" | External link | `workbench-header.tsx` | Kept |
| Back to the assessment detail page | Client navigation | `workbench-header.tsx` | Kept, as a breadcrumb link |

### Target

The shell header's look, not its size.

**Ownership.** `ui-workbench-header` owns `workbench-header.tsx` exclusively. Any later candidate workbench slice depends on this slice and does not touch the header file or re-close UI-004.

### Changes

- **UI work:**
  - The bar keeps `h-10` and moves to the shell header's surface: `border-b border-border bg-background`.
  - The back link and title become a `BreadcrumbTrail` preceded by `BrandMark` (no wordmark). The trail is "Assessments" (`/dashboard/assessments`) / "{briefTitle}" (the detail page) / "Workbench" (current). The brief title truncates first as width shrinks.
  - The pane toggles become a `ToggleGroup type="multiple"` using the kit's segmented styling. Each item keeps `aria-pressed` and calls `setPaneOpen`.
  - `ConnectionPill` keeps its labels and mono text. The dot uses the Status labels tones: `bg-status-green` for Ready, `bg-status-red` for Failed, `bg-muted-foreground` otherwise, with `motion-safe:animate-pulse` while Connecting or Starting.
  - "Create pull request" stays an `outline` button.
- **Must not change:**
  - the 40px height, and the comment explaining it
  - the layout's access gate and redirect
  - the one-click route back to the detail page
  - the pane toggle behaviour and store wiring
  - the `Provisioned` hint and its `lg` breakpoint
  - the `{htmlUrl}/compare` target with `target="_blank" rel="noreferrer"`, and hiding it when `repository` is null
  - `WorkbenchTelemetryProvider` and `Toaster` placement
  - No sidebar, account menu or theme control is added: the workbench stays full screen.
- **Later:** none.

### Bugs closed

UI-004.

### QA

Setup: a candidate with a workbench-environment assessment in progress whose repository invitation has not yet been accepted on GitHub. Accept it partway through.

1. [ ] Open the workbench → the header is 40px tall (devtools) and the panes below have the same height as before.
2. [ ] Click "Assessments" in the trail → `/dashboard/assessments`. Go back and click the brief title → the assessment detail page.
3. [ ] Toggle Worktrees and Diff → the panes open and close and each toggle's pressed state matches. Resize a pane, then reload → the pane sizes saved by `workbench-shell.tsx` come back as they do today.
4. [ ] Before accepting the GitHub invitation, at 1024px or wider → "Accept the invitation on GitHub to start working." shows. Below 1024px it is hidden. After accepting and reloading, it is gone.
5. [ ] Watch the connection pill during load → Connecting, then Starting (pulsing gray), then Ready (green). Kill the sandbox or force a failure → Failed (red).
6. [ ] Click "Create pull request" → `{repository}/compare` opens in a new tab.
7. [ ] Visit the workbench URL for a submitted assessment, a local-environment assessment and someone else's → each redirects to the detail page.
8. [ ] Network tab → `/api/workbench/telemetry` beacons still fire; a toast (for example from a worktree action) still appears.
9. [ ] At 800px width → the brief title truncates and no header control wraps to a second line.
10. [ ] Both themes checked; keyboard focus visible on every control; no console errors.
