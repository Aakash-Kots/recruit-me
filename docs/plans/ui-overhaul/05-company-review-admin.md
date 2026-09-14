# Company review and admin pages

This doc covers the workspace pages where a company writes briefs, reviews assessments, reads the workbench event log, lists calls, and manages members and settings. None of these pages has its own storyboard frame, so each is translated with the patterns in `storyboard.html#kit`, and the assessment detail page borrows the issue-style layout from `storyboard.html#lead`. Research comes from `trace/04-company-review-admin.md`, checked against the source.

Every page here sits inside the shared sidebar shell and gets a breadcrumb header from it. Where a page has a "Back to …" link today, the breadcrumb replaces it.

## Slices

| # | Branch | Scope | Depends on |
|---|---|---|---|
| 1 | `ui-assessment-evidence` | Restyle the shared `assessment-*`, `workbench-*` and `agent-*` components rendered by both assessment pages, minus the four `ui-kit` owns and `assessment-milestones` (company-only): `assessment-repository-link`, `assessment-size-distribution`, `workbench-coverage-note`, `workbench-reasoning-graph`, `workbench-prompt-timeline` (as a log), `workbench-terminal-command-log` (as a log), `workbench-transcript-viewer` (framing only), `agent-message-list` and `agent-tool-card` (rendered inside the transcript viewer on both pages). Props and data stay the same. Regression QA covers `/dashboard/assessments/[assessmentId]` and the lead page's assessment card: the prompt timeline after submission, the transcript viewer, the terminal command log, and each one's empty state. | `ui-kit`, `ui-shell` |
| 2 | `ui-briefs` | `/briefs` list box, `/briefs/[briefId]` editor with preview, `loading.tsx` for both | `ui-kit`, `ui-shell` |
| 3 | `ui-assessment-review` | `/assessments` list box, `/assessments/[assessmentId]` issue-style detail page, `loading.tsx` for both | 1 |
| 4 | `ui-assessment-events` | `/assessments/[assessmentId]/events` as a terminal log with filter bar and pagination | `ui-kit`, `ui-shell` |
| 5 | `ui-calls-list` | `/calls` list box with status labels | `ui-kit`, `ui-shell` |
| 6 | `ui-members` | `/members`: member list, invitations and join links as three list boxes | `ui-kit`, `ui-shell` |
| 7 | `ui-settings` | `/settings`: General, Meeting links and GitHub boxes | `ui-kit`, `ui-shell` |

## Decisions needed

- **Ownership of the shared assessment component restyle.** `ui-assessment-evidence` (slice 1) owns every shared `assessment-*`, `workbench-*` and `agent-*` file both `assessment-detail-panel.tsx` (company) and `assessment-progress.tsx` (candidate) render, except the four files `ui-kit` owns (`assessment-status-label`, `metric-tile`, `assessment-metric-tiles`, `workbench-metrics-panel`). Verified against `src/shared-components/`, that's nine files: `assessment-repository-link.tsx`, `assessment-size-distribution.tsx`, `workbench-coverage-note.tsx`, `workbench-reasoning-graph.tsx`, `workbench-prompt-timeline.tsx`, `workbench-terminal-command-log.tsx`, `workbench-transcript-viewer.tsx`, `agent-message-list.tsx` and `agent-tool-card.tsx` (the last two render inside the transcript viewer on both pages). `assessment-milestones.tsx` is company-only — `assessment-progress.tsx` never imports it — so it stays out of slice 1 and is restyled directly in the assessment review page below. The candidate assessment slice depends on `ui-assessment-evidence` and only composes these components.
- **Brief preview: saved version or as you type.** Today the preview renders the saved body on the server, on purpose (see the comment in `brief-preview.tsx`). `MarkdownContent` also works in the browser, so a preview that updates as you type would be UI-only work. *Proposal:* keep the saved-version preview. Add a "Showing the last saved version" caption and an "Unsaved changes" hint next to Save brief.
- **Brief rows for members.** Any member can see `/briefs`, and every row links to the editor. The editor calls `requireWorkspaceRole(…, ORGANIZATION_MANAGER_ROLES)`, so a member who clicks a row is silently sent back to the workspace root. *Proposal:* members get plain rows (no link) and a one-line note: "Only owners and admins can edit briefs." Alternative: a read-only view built from `loadBrief` plus `BriefPreview` for members. That needs no backend work, but it is a new surface.
- **Assessment detail: one long page or tabs.** *Proposal:* one page with a metadata sidebar that includes "On this page" jump links. Tabs would hide review sections that a reviewer has to see together.
- **Events page copy.** The page calls itself "a temporary view until session metrics arrive", but workbench metrics now ship on the detail page. *Proposal:* keep the page and its link, and change the line to "Raw session events, newest first."

---

## `/org/[orgSlug]/briefs` — Briefs

### Today
A server panel loads the workspace's briefs and shows them as cards in three headed groups (Active, Draft, Archived), each hidden when empty. Owners and admins see a "New brief" button. It opens a dialog that asks only for a title, creates a draft with the default rubric, and then goes to the editor. With no briefs, an empty-state card explains what a brief is.
Key files: `src/app/org/[orgSlug]/briefs/page.tsx`, `briefs/components/briefs-panel.tsx`, `briefs/components/create-brief-form.tsx`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireWorkspace` (404 for non-members) | RSC read | `src/server/organizations.ts` | kept |
| `listBriefs` | RSC read | `src/server/services/assessment-briefs/list-briefs.ts` | kept |
| `createWorkspaceBrief` → `createBrief` | server action | `src/app/org/[orgSlug]/actions.ts` | kept (managers only) |
| `router.push` to the new brief's editor | redirect | `create-brief-form.tsx` | kept |

### Target
Kit patterns: page header, list box with header row, status labels, empty state, skeleton rows.
- **Page header:** "Briefs" on the left. On the right, a primary "New brief" button for owners and admins that opens the existing dialog. Crumbs: `workspace / Briefs`.
- **One list box.** The header row holds a client-side filter with counts: All · Active · Draft · Archived. The default is All, sorted Active, then Draft, then Archived.
- **Row:** title (a link for managers), a status label (Active green, Draft gray, Archived gray), and a muted meta line built from fields the read already returns: `~6h · 7 days · 5 criteria · Browser workbench · v3 · updated Sep 12`. Stack tags show as tag labels. When a template repository is set, it shows as a mono line with a repo icon.
- **Empty state** inside the box: the ClipboardText icon, today's copy, and "New brief" for managers. Each filter also has its own empty line ("No archived briefs").
- **`loading.tsx`:** the box with three skeleton rows.

### Changes
- **UI work:** Replace the card grid in `briefs-panel.tsx` with list-box rows. The filter is a small client component over the loaded array. `version`, `environment`, `updatedAt` and `templateRepositoryFullName` are already on `AssessmentBriefSummary` and are now rendered. Restyle the dialog with kit inputs. Member rows follow the decision above.
- **Later:** none.

### Bugs closed
None logged. Fixes the member dead-end described in Decisions (not yet in the bug log).

### QA
Setup: a workspace with at least one Active, one Draft and one Archived brief (one with stack tags and a template repository); an owner, an admin and a member account; a second workspace with no briefs.
1. [ ] As the owner, open `/briefs` → header, filter counts and rows match the data; rows sort Active, Draft, Archived.
2. [ ] Click each filter → only matching rows show; counts don't change; a filter with no rows shows its empty line.
3. [ ] Row meta shows hours, days, criterion count (with "1 rubric criterion" singular), environment, version and updated date; tags and template repo render when set.
4. [ ] Click a row as the owner → opens `/briefs/[briefId]`.
5. [ ] Click "New brief" → dialog opens with the title field focused. "Create brief" stays disabled while the title is blank.
6. [ ] Type a title and submit → button reads "Creating…" → you land in the editor of a new Draft brief with the default rubric; back on the list, it appears under Draft.
7. [ ] Force a create failure (for example a title over the limit sent from devtools) → a red alert shows in the dialog and the dialog stays open.
8. [ ] Close the dialog with Escape or the close button → nothing is created.
9. [ ] As an admin → same as the owner.
10. [ ] As a member → no "New brief" button; rows follow the decision (plain rows with the note); no row leads to a redirect.
11. [ ] Open the empty workspace → empty state with copy; "New brief" is in it for managers only.
12. [ ] Throttle the network and navigate here → skeleton rows show, then the list.
13. [ ] Visit a workspace slug you don't belong to → 404.
14. [ ] Both themes checked; keyboard focus visible on every control; no console errors.

---

## `/org/[orgSlug]/briefs/[briefId]` — Brief editor

### Today
Managers only; everyone else is redirected to the workspace root. The header shows the title, a status badge, the version and status buttons: "Make active" (primary, when the brief is not active), "Back to draft" (when active) and "Archive" (unless archived). The left column holds the brief form and the rubric editor. The right column holds a sticky preview of the saved brief plus the visibility disclosure. The form's Save and the rubric's Save each refresh the page. The template repository is checked against GitHub on blur.
Key files: `briefs/[briefId]/components/brief-editor-panel.tsx`, `brief-editor.tsx`, `brief-status-control.tsx`, `rubric-editor.tsx`, `brief-preview.tsx`, `stack-tag-field.tsx`, `template-repository-field.tsx`; shared `assessment-visibility-disclosure.tsx`, `markdown-content.tsx`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireWorkspaceRole(slug, ORGANIZATION_MANAGER_ROLES)` | RSC read | `src/server/organizations.ts` | kept |
| Non-manager sent to `/org/[orgSlug]` | redirect | `src/server/organizations.ts` | kept |
| `loadBrief` (`BriefNotFoundError` → `notFound()`) | RSC read | `src/server/services/assessment-briefs/load-brief.ts` | kept |
| `saveWorkspaceBrief` → `updateBrief` | server action | `actions.ts` | kept |
| `saveWorkspaceBriefRubric` → `updateRubric` | server action | `actions.ts` | kept |
| `setWorkspaceBriefStatus` → `setBriefStatus` | server action | `actions.ts` | kept |
| `checkBriefTemplateRepository` → `validateTemplateRepository` (on blur) | server action | `actions.ts` | kept, still on blur |

### Target
Kit patterns: page header with state pill, settings-form boxes, banner, list rows for rubric criteria, sticky side column. This is a form page, not an issue page, so the side column is the preview rather than a metadata list.
- **Crumbs:** `workspace / Briefs / <title>`. The "Back to briefs" link is removed.
- **Page header:** title, a state pill (Active green, Draft gray, Archived gray) and a mono `v3`. On the right are the status buttons with the same visibility rules as today; Archive is `danger`. Status errors show as a red alert under the header.
- **Two columns on `lg`, stacked below that.**
  - **Left, box "Brief":** fields in today's order: Title; Brief (the two editor notes as helper text, mono textarea); Expected hours and Days to submit side by side; "Where candidates work" as two bordered radio options; Stack (tag input with removable tags); Template repository (helper text plus an inline status line: muted "Checking with GitHub…", a green check with `owner/name · template · private · main`, or a red inline alert). The "This brief has been issued, saving creates version N+1" note is an info banner above the footer. The footer row holds the error alert, an "Unsaved changes" hint and "Save brief".
  - **Left, list box "Rubric":** the header has the title, the "weights are relative" helper and "Add criterion" (disabled at the max). Each row holds the criterion title input, weight input, share %, move up, move down, delete, and the description textarea underneath. The footer has the error alert and "Save rubric", disabled until every row has a title, a description and a weight above 0.
  - **Right, sticky:** box "What the candidate will see", with the caption "Showing the last saved version", the workspace name, title, hours and days line, stack tags, rendered body or "Nothing written yet." and the AI-tools note. Below it is the visibility disclosure restyled as a box.

### Changes
- **UI work:** Re-lay out `brief-editor-panel.tsx` with kit boxes. Split the form and rubric footers into box footer rows. In `BriefEditor`, compare field state to `detail` on the client to show the "Unsaved changes" hint. Keep the rubric editor's `key={detail.brief.version}` remount and its resync from the saved rows. Keep the Enter-adds-tag behaviour. No change to when the template check fires.
- **Later:** none.

### Bugs closed
None.

### QA
Setup: an owner and an admin in a workspace with a connected GitHub App that can see one template repository and one non-template repository; a member account; briefs in Draft, Active (never issued) and Active (issued at least once) states.
1. [ ] As a member, open an editor URL → redirected to `/org/[orgSlug]`.
2. [ ] Open a random brief id as the owner → 404.
3. [ ] Draft brief: header shows the gray pill, `v1`, "Make active" and "Archive"; no "Back to draft".
4. [ ] Draft with an empty body → "Make active" → button disables while busy → red alert "Write the brief before making it active".
5. [ ] Draft with a body and criteria → "Make active" → pill turns green; buttons become "Back to draft" and "Archive".
6. [ ] Active → "Back to draft" → pill returns to gray.
7. [ ] "Archive" → pill shows Archived; "Archive" disappears; "Make active" is still offered.
8. [ ] Edit title, body, hours, days, environment → "Unsaved changes" shows → "Save brief" reads "Saving…" with every field disabled → page refreshes, hint clears, preview shows the new body and title.
9. [ ] Clear the title → "Save brief" disabled.
10. [ ] Set hours or days outside min/max and save → server error shows in the red alert; typed values stay.
11. [ ] Issued brief: the info banner states the next version. Save → header shows `v(n+1)`, rubric rows remount with fresh ids.
12. [ ] Stack: type a tag and press Enter → tag added, input cleared, form not submitted. A duplicate or blank tag does nothing. At the max tag count the input disables. Remove a tag with its X → gone. Save persists tags.
13. [ ] Template repository: type a valid template and tab away → "Checking with GitHub…" then the green facts line; the field rewrites to GitHub's casing.
14. [ ] Blur again without changing it → no second request (network tab).
15. [ ] Type a non-template repository, or one the App can't see, and blur → red inline alert.
16. [ ] Clear the field and blur → status line and alert clear; saving stores no template.
17. [ ] Keystrokes alone never fire a check (network tab).
18. [ ] Rubric: "Add criterion" adds a blank row, "Save rubric" disables until title, description and weight > 0 are filled; share % recalculates as weights change.
19. [ ] Move a row up and down → order changes; first row's up and last row's down are disabled.
20. [ ] Delete a row → gone; share % recalculates.
21. [ ] At the max criteria count → "Add criterion" disabled.
22. [ ] "Save rubric" → "Saving…" → rows resync from the response; reload shows the same order and weights.
23. [ ] Delete every row → "Save rubric" disabled.
24. [ ] Preview sticks while scrolling the left column on a wide screen; stacks below the form on narrow screens.
25. [ ] Preview shows "Nothing written yet." for an empty body and the Browser workbench vs own-machine disclosure matches the saved environment.
26. [ ] Markdown with `<script>` in the body renders as text in the preview.
27. [ ] As an admin → every step above behaves the same.
28. [ ] Throttle the network → `loading.tsx` skeleton shows before the editor.
29. [ ] Both themes checked; keyboard focus visible on every control, including tag remove buttons, radio options and rubric row buttons; no console errors.

---

## `/org/[orgSlug]/assessments` — Assessments

### Today
A server panel lists every assessment in the workspace as cards in two groups. "Live" holds everything not in `ASSESSMENT_TERMINAL_STATUSES`; "Closed" holds Completed, Declined, Expired and Cancelled. Each card shows the candidate, the brief title, a status badge with an optional Overdue badge, and the due date. There are no mutations; assessments are issued from a lead's page, as the empty state says.
Key files: `assessments/page.tsx`, `assessments/components/assessments-panel.tsx`, shared `assessment-status-badge.tsx`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireWorkspace` | RSC read | `src/server/organizations.ts` | kept |
| `listOrganizationAssessments` | RSC read | `src/server/services/assessments/list-organization-assessments.ts` | kept |

### Target
Kit patterns: page header, list box with open/closed toggle, status labels, empty state, skeleton rows.
- **Page header:** "Assessments". No actions. Crumbs: `workspace / Assessments`.
- **One list box.** The header row is a client-side toggle, "N Live · N Closed", defaulting to Live.
- **Row:** initials avatar (`AssessmentSummary` carries no `image`); candidate name as a link; brief title muted underneath. On the right: `AssessmentStatusLabel` (from `ASSESSMENT_STATUS_LABELS` with 01's company override — Submitted reads "Awaiting review": Invited gray, Provisioning green, In progress green, Awaiting review amber, Completed purple, Declined red, Expired red, Cancelled gray), an amber "Overdue" label when flagged, and a muted date. For live rows the date is "Due Wed Sep 16"; for closed rows it is the latest reached milestone from `milestones` ("Completed Sep 14", "Closed Sep 10").
- **Sort:** in the Live view, Awaiting review rows come first, then the service order.
- **Empty states:** with no assessments at all, the box shows the PaperPlaneTilt empty state with today's copy. An empty toggle shows "No live assessments" or "No closed assessments yet".
- **`loading.tsx`:** box with skeleton rows.

### Changes
- **UI work:** Replace the card groups with a list box and a client toggle over the two already-split arrays. Render the closed-row milestone date from `AssessmentSummary.milestones`. Sort submitted rows first on the client.
- **Later:** none.

### Bugs closed
None.

### QA
Setup: a workspace with assessments in all eight statuses, one live assessment overdue; a member account; a workspace with no assessments.
1. [ ] Open `/assessments` → Live selected; counts match live and closed totals.
2. [ ] Live rows: Awaiting review rows first; each row shows the right label colour and copy; the overdue one also shows an amber Overdue label.
3. [ ] Live rows with a due date show "Due …"; rows without one show no date.
4. [ ] Toggle to Closed → only Completed, Declined, Expired, Cancelled rows, each with its latest milestone date.
5. [ ] Click a row → opens `/assessments/[assessmentId]`.
6. [ ] As a member → same list, same links.
7. [ ] Empty workspace → empty state copy mentions issuing from a lead.
8. [ ] A workspace with only closed assessments → Live shows "No live assessments"; Closed lists them.
9. [ ] Throttle the network → skeleton rows, then the list.
10. [ ] Both themes checked; keyboard focus visible on the toggle and every row link; no console errors.

---

## `/org/[orgSlug]/assessments/[assessmentId]` — Assessment review

### Today
One narrow column (`max-w-2xl`) stacks the sections in this order: header (candidate name, status badge, brief title and version, "View the lead", "Workbench events" for workbench assessments); a provisioning-failed alert; Timeline (milestones and due date); Repository (repo link and submitted PR button); Brief (markdown body); What they built (six metric tiles and PR size distribution); Pull requests (table with checks and GitHub review tallies); How they worked (V2 disclosures that are Available only: workbench metrics, coverage, reasoning graph, prompt timeline, agent transcripts, terminal commands); Review (score form and Complete form while Submitted, reviewer summary while Submitted or Completed); and a Cancel button for managers while not terminal. Scoring and completing are open to any member; cancelling is manager-only in both the UI and `cancelAssessment`.
Key files: `assessments/[assessmentId]/components/assessment-detail-panel.tsx`, `assessment-brief-panel.tsx`, `cancel-assessment-button.tsx`, `complete-assessment-form.tsx`, `human-review-form.tsx`, `human-review-summary.tsx`, `pull-request-table.tsx`, `pull-request-checks.tsx`; the shared components listed in slice 1, plus `assessment-milestones.tsx` (company-only, not in slice 1), `local-date-time.tsx`, `markdown-content.tsx`. The `pdf-*` components are not used on this page.

The PR list has no model review. The rows show GitHub review tallies (`reviewCount`, `changesRequestedCount`). The model review in `docs/plans/business-platform/08-pull-request-model-review.md` is not built, and no read returns it.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireWorkspace` | RSC read | `src/server/organizations.ts` | kept |
| `loadBusinessAssessment` (`AssessmentNotFoundError` → `notFound()`) | RSC read | `src/server/services/assessments/load-assessment.ts` | kept |
| `loadBusinessAssessmentDashboard` | RSC read | `src/server/services/assessment-activity/load-assessment-dashboard.ts` | kept |
| `listAssessmentPullRequestViews` | RSC read | `src/server/services/assessment-activity/list-pull-requests.ts` | kept |
| `loadAssessmentHumanReview` | RSC read | `src/server/services/assessments/load-human-review.ts` | kept |
| `loadBrief` (for the body) | RSC read | `src/server/services/assessment-briefs/load-brief.ts` | kept |
| `cancelWorkspaceAssessment` → `cancelAssessment` | server action | `actions.ts` | kept (managers, non-terminal) |
| `saveAssessmentHumanReview` → `saveHumanReview` | server action | `actions.ts` | kept (Submitted) |
| `completeWorkspaceAssessment` → `completeAssessment` | server action | `actions.ts` | kept (Submitted) |
| `loadBusinessAgentTranscriptPage` → `loadBusinessAgentTranscript` (per session, "load earlier") | server action | `actions.ts`, called from `workbench-transcript-viewer.tsx` | kept |
| `listWorkspaceWorkbenchTerminalCommands` → `listBusinessWorkbenchTerminalCommands` (paged) | server action | `actions.ts`, called from `workbench-terminal-command-log.tsx` | kept |
| Repository, submitted PR, each PR and each check run on GitHub | external link | `assessment-repository-link.tsx`, `assessment-detail-panel.tsx`, `pull-request-table.tsx`, `pull-request-checks.tsx` | kept, moved (see Target) |

### Target
Kit patterns: issue-style detail page from `storyboard.html#lead` (page header, timeline, metadata sidebar), list box, metric grid (`.metrics`), status labels, banner, and a terminal log box for prompts and terminal commands only. The agent transcript keeps the workbench chat look, because it is a replay of that chat, not a log.

**Crumbs:** `workspace / Assessments / <candidate>`.

**Page header:** initials avatar (`AssessmentBusinessDetail` carries no `image`) and the candidate name as h1, with `AssessmentStatusLabel` in `PageHeader`'s `state` slot (no amber `StatePill`) and an amber Overdue label next to it. Subline: `<brief title> · brief v3`. Right side: "Cancel assessment" (danger) for managers on non-terminal assessments, opening the existing confirm dialog. The header has no other actions; the links move to the sidebar.

**Banner:** when `provisioningError` is set, a red banner titled "Provisioning failed" with the message, under the header.

**Main column**, top to bottom. Section order matches today; each block renders under the same condition as today.
1. **Timeline:** each reached milestone (Invited, Accepted, Started, Submitted, Completed, Closed) as a timeline event row with an icon and date. Dot colours follow the status rule: Submitted amber, Completed purple, Closed gray, the rest neutral.
2. **Box "Brief":** header has the brief title and a mono "rubric v3". The body is `MarkdownContent`, collapsed to a fixed height with a "Show full brief" toggle.
3. **Box "What they built"** (repository present): the six numbers in a 3×2 in-box metric grid (dashes stay dashes), then the size distribution as four bar rows in a second box section, with "No pull requests yet" when there are none.
4. **List box "Pull requests"** (repository present): header "Pull requests" with a count. One row per PR:
   - Left: a state label (Open green, Merged purple, Closed red) and a gray Draft label when drafted; the title linked out to GitHub with a new-tab icon; mono `#12`.
   - Meta line (mono, muted): `+120 −34 · 6 files · 4 commits · opened Sep 10 · merged Sep 11` (or "not merged").
   - Right: a CI verdict label (Passing green, Failing red, Running gray, No CI gray) and a review cell showing the review count, or a red "n changes requested" label.
   - Under the row, a "Checks (n)" disclosure lists each check run: its name linked to GitHub when `htmlUrl` exists, then the conclusion.
   - Empty row: "No pull requests yet".
5. **"How they worked"** (V2 and Available only), a section title followed by:
   - **Box "Workbench signals":** header has a gray "Advisory" label. The twelve numbers sit in an in-box metric grid (4 columns wide, 3 medium, 2 narrow). The footer row holds the coverage note and the advisory line.
   - **Box "Reasoning"** (when `reasoning` is not null): header "As of <local time> · n snapshots", with a green "In progress" label when not final. Body: narrative; nodes as a timeline (step icon in the dot, title, uppercase kind, local time, confidence label, "branched to / fixed / …" relation lines, and a "Show detail" disclosure with the summary and evidence chips); open threads; advisory footer. Session-event chips keep jumping to `#prompt-<eventId>`.
   - **Terminal log box "Prompts":** header "Prompts" with a count. One log line per prompt: local time, "+4m since last prompt", "312 chars", and the score chip (a "4 / 5" chip opens the dimensions popover; "Not yet scored" or "Could not be scored" as gray chips). "Show prompt" expands the exact text, never through Markdown. The rationale sits muted under the line. Each item keeps `id="prompt-<sessionEventId>"`. Empty: "No prompts were sent."
   - **Box "Agent transcripts":** the header holds the session `Select` (title · worktree · turns). The body is the read-only `AgentMessageList` at a fixed height, with "Load earlier messages" at the top and "Jump to latest". Empty: "No agent sessions were opened."
   - **Terminal log box "Terminal commands":** before loading, the body holds a "Show commands" button. Once loaded, the header shows "n commands · page x of y" with Newer and Older buttons. One line per command: local time, worktree, `$ command` (with `…` when truncated), exit code (non-zero in the destructive token), duration. Loading keeps the box height with skeleton lines. A failure shows a red line and "Try again". Empty: "No terminal commands were run."
6. **Review** (Submitted or Completed), anchored `#review`:
   - **Box "Review":** header "Weighted mean" with the number (or "—") on the right. Each reviewer is a comment-style block with initials avatar, name, and either the weighted score or a gray "Partial" label. Inside are criterion rows: title, score or "—", and the comment underneath. Empty: "Nobody has scored yet".
   - **Composer box "Your scores"** (Submitted only): one block per criterion with title, share %, description, a 1–5 score `Select` ("Not scored" placeholder) and a notes textarea. Footer: "Save scores". Empty: "This brief has no rubric criteria to score".
   - **Box "Complete"** (Submitted only): "And move them to" switch; the stage `Select` appears when on; the helper "One reviewer has to score every criterion…" while incomplete; primary "Complete assessment". This is the page's one primary button.

**Metadata sidebar** (right on `lg`, above the main column on narrow screens), sections:
- **Status:** status label, Overdue label, "Due <date>" when set.
- **Candidate:** name and a "View lead" link.
- **Brief:** title, "brief v3", environment ("Browser workbench" or "Their own machine").
- **Repository** (when present): mono repo link with the GitHub icon, plus a "Submitted pull request #n" button when set.
- **Review** (Submitted or Completed): weighted mean or "—", reviewer count, and a "Score it" link to `#review` while Submitted.
- **Workbench** (workbench environment): a "Workbench events" link with the Pulse icon.
- **On this page:** jump links to the sections that rendered.

### Changes
- **UI work:** Rebuild `assessment-detail-panel.tsx` as a header, a `grid-aside` main column and a sidebar composed of named sub-components. Move the repository link, submitted PR button, lead link and events link into the sidebar. Rebuild `pull-request-table.tsx` and `pull-request-checks.tsx` as list rows with a checks disclosure. Restyle the review components as comment and composer boxes. Collapse the brief body. Restyle `assessment-milestones.tsx` directly for the timeline, since it's company-only and outside slice 1. Add a `loading.tsx` (header plus skeleton boxes). Everything in slice 1 is consumed as restyled, and props and actions are unchanged.
- **Later:**
  - PR model review beside the human scores: the model review pipeline in `business-platform/08` is not built.
  - Reviewer avatars on review blocks: `AssessmentHumanReviewSummary` has no image.
  - Filtering terminal commands or prompts by worktree or exit code across pages: the command read only takes a page number.

### Bugs closed
None.

### QA
Setup: one workspace with an owner, an admin and two members (A, B). Assessments needed:
(a) Invited, no repository;
(b) In progress, local environment, repository with an open PR, a merged PR with passing checks, a draft PR, a PR whose checks are still running, a PR with no CI configured, and a PR with failing checks and "changes requested";
(c) Submitted, workbench environment, V2 disclosure with prompts (scored, pending, failed), at least two agent sessions (one long enough to page), more than one page of terminal commands, and a reasoning graph that isn't final;
(d) Completed with two reviewer sheets, one partial;
(e) one with `provisioningError`;
(f) overdue in-progress;
(g) V1 disclosure submitted.
1. [ ] Open a random assessment id → 404. Open an assessment from another workspace → 404.
2. [ ] (a) Header shows the Invited label; timeline shows Invited only; no Repository sidebar section, no What they built, no Pull requests, no How they worked, no Review; sidebar shows due date if set.
3. [ ] (e) Red "Provisioning failed" banner with the message.
4. [ ] (f) Amber Overdue label in the header and sidebar.
5. [ ] (b) Sidebar repository link opens GitHub in a new tab; no submitted PR button while not submitted.
6. [ ] (b) Metric grid shows six values; PR size bars sum to the PR count.
7. [ ] (b) PR rows: Open green, Merged purple, Draft gray label; title and `#n` link to GitHub in a new tab; meta line counts match GitHub.
8. [ ] (b) CI labels: Passing green, Failing red, Running gray, No CI gray; the checks disclosure lists each run and its conclusion; run names with a URL open GitHub; runs without a URL are plain text.
9. [ ] (b) The PR with changes requested shows the red label; others show the review count.
10. [ ] (b) A local-environment assessment shows no "Workbench events" link and no How they worked section.
11. [ ] Brief box: long body collapsed, "Show full brief" expands and collapses; "rubric v" matches the issued version.
12. [ ] (c) Sidebar shows the "Workbench events" link → opens `/events`.
13. [ ] (c) Workbench signals: twelve cells; nulls show "—"; coverage note shows a percentage or the "No commits yet" line.
14. [ ] (c) Reasoning: "In progress" label; nodes in start-time order; "Show detail" toggles summary and evidence; a session-event chip scrolls to its prompt line; open threads listed; advisory line present.
15. [ ] (c) Prompts log: scored chip opens the dimensions popover (keyboard Enter too); pending and failed prompts show gray chips; "Show prompt" reveals exact text including backticks; rationale shown when present.
16. [ ] (c) Transcripts: nothing loads until a session is picked (network tab). Pick a session → loading state → messages. "Load earlier messages" pages older rows in above and stops when complete. Switch sessions mid-load → the earlier response doesn't overwrite the new session. Simulate a failed page → "Couldn't load earlier messages — try again" retries.
17. [ ] (c) Terminal commands: nothing loads until "Show commands". Page 1 shows count and "page 1 of n"; Newer is disabled on page 1; Older steps forward; Older is disabled on the last page; the box height holds while loading. Simulate failure → red line and "Try again" reloads.
18. [ ] (c) Review: "Nobody has scored yet"; "Your scores" form lists every criterion with share %; "Complete assessment" disabled with the helper line.
19. [ ] (c) As member A, score some criteria and "Save scores" → "Saving…", fields disabled → refresh; Review shows A with "Partial"; mean stays "—"; Complete still disabled.
20. [ ] (c) As A, score every criterion with comments and save → A shows a weighted score; mean updates; the helper disappears; Complete is enabled. Reload → A's form is seeded with A's scores.
21. [ ] (c) As member B → B's form starts empty (not A's scores); B saving adds a second block; the mean averages complete sheets only.
22. [ ] (c) Save scores failure (stop the network) → red alert; the entered values remain.
23. [ ] (c) Complete with the switch off → "Completing…" → status becomes Completed (purple); the form and Complete box disappear; the Review summary stays; the lead's stage is unchanged.
24. [ ] (c') On a second submitted assessment, turn the switch on, pick a stage, complete → Completed, and the lead page shows the lead in the chosen stage.
25. [ ] Complete when another user already completed it (two tabs) → red alert with the service message; the page recovers on refresh.
26. [ ] (d) Completed: no score form, no Complete box; summary shows both sheets, the partial one with "Partial"; sidebar Review has no "Score it" link.
27. [ ] (g) V1 submitted: no How they worked section; Review still renders.
28. [ ] Cancel as the owner on (b) → dialog "Cancel this assessment?" → "Keep it open" closes with no change → reopen → "Cancel assessment" reads "Cancelling…" → status becomes Cancelled (gray), and the Cancel button is gone.
29. [ ] Cancel failure (stop the network) → red alert inside the dialog; the dialog stays open.
30. [ ] As an admin → Cancel is offered on non-terminal assessments. As a member → no Cancel button anywhere.
31. [ ] Terminal statuses (Completed, Declined, Expired, Cancelled) → no Cancel button even for the owner.
32. [ ] "View lead" goes to the lead page; the breadcrumb "Assessments" goes back to the list.
33. [ ] "On this page" links jump to each rendered section and skip the ones not rendered.
34. [ ] Narrow viewport: the sidebar stacks above the main column; the PR rows and log lines scroll horizontally inside their boxes, never the page.
35. [ ] Times in prompts, reasoning and commands show UTC on first paint, then the browser's zone.
36. [ ] Throttle the network → `loading.tsx` skeleton shows.
37. [ ] Both themes checked; keyboard focus visible on every control (disclosures, chips, Select, Switch, pagination, dialog buttons); no console errors.

---

## `/org/[orgSlug]/assessments/[assessmentId]/events` — Workbench events

### Today
A read-only diagnostic page. The header shows the candidate and brief. A card holds filter badges "By source" (all events, server, daemon, browser, with counts) and "By kind" (one badge per kind with a count); each badge is a link that rebuilds the query string and resets the page. A table lists one page of raw events: sequence, occurred time (UTC until hydration, then local), source badge, kind, worktree, payload as key/value pairs, and lag. Newer and Older link buttons sit above and below. Filter and page come from search params, and bad values fall back to no filter and page 1.
Key files: `events/page.tsx`, `events/components/session-events-panel.tsx`, `events/components/session-event-table.tsx`; `sessionEventLogSearchParamsSchema` in `src/lib/schemas.ts`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `sessionEventLogSearchParamsSchema.parse(searchParams)` | RSC read | `events/page.tsx` | kept |
| `requireWorkspace` | RSC read | `src/server/organizations.ts` | kept |
| `loadBusinessAssessment` (`AssessmentNotFoundError` → `notFound()`) | RSC read | `src/server/services/assessments/load-assessment.ts` | kept |
| `listBusinessSessionEvents({ filter, page })` | RSC read | `src/server/services/workbench/list-business-session-events.ts` | kept |

### Target
Kit patterns: page header, filter bar with segmented control, terminal log box. This page is literally a log, so the whole event list is terminal-styled.
- **Crumbs:** `workspace / Assessments / <candidate> / Events`. The "Back to assessment" link is removed.
- **Page header:** "Workbench events", subline `<candidate> · <brief title>`, and the copy line from Decisions.
- **Filter bar:** row 1 is a segmented set of links, `All 1,204 · server 88 · daemon 940 · browser 176`. Row 2 is a wrap of kind chips with counts, or "No events yet" when there are none. The active link uses the pressed style. Links keep the query-string rules from `buildEventLogHref`: a source replaces a kind and vice versa, and every filter link lands on page 1.
- **Terminal log box:**
  - Header row: "Page 2 of 9 · 412 events" with Newer and Older as link buttons, disabled at either end.
  - Body: one block per event. The first line has `#1204`, the precise time, the source colour-coded (server stands out; daemon and browser in quieter terminal tokens), the kind, the worktree or `—`, and `lag 120ms`. Payload entries follow as indented `key  value` lines that wrap long values.
  - Footer row: repeats the pagination when the page has events.
  - The body scrolls horizontally inside the box.
- **Empty:** "No events yet" as a muted line in the log body.

### Changes
- **UI work:** Replace the filter card with the filter bar and the table with log blocks in `session-event-table.tsx`, keeping `useLocalTimeZone` and `<time dateTime>`. Pagination moves into the box header and footer. Copy change per Decisions. Filters and pagination stay plain `Link`s driven by search params, with no client state.
- **Later:** free-text search, worktree filter and a combined source-plus-kind filter: `listBusinessSessionEvents` takes only `{ source, kind }` and one filter replaces the other.

### Bugs closed
None.

### QA
Setup: workbench assessment (c) from the detail page with events from all three sources across several kinds and more than two pages; a workbench assessment with no events; a member account.
1. [ ] Open from the detail sidebar link → page 1, "All" active, counts match the total.
2. [ ] Click a source → URL gets `?source=…` and no `page`; only that source's events; kind chips all inactive.
3. [ ] Click a kind → URL gets `?kind=…`, source param removed; only that kind; its chip active.
4. [ ] Click "All" → URL has no query; all events.
5. [ ] Older → `?page=2` (filter kept); Newer back to page 1 drops the `page` param; Newer disabled on page 1, Older disabled on the last page; top and bottom bars agree.
6. [ ] Sequence numbers stay stable across pages for the same filter.
7. [ ] Hand-edit `?page=999` → last page shown (clamped); `?source=bogus&page=abc` → unfiltered page 1, no error.
8. [ ] Browser back and forward move through filter and page states.
9. [ ] Times render UTC on first paint, then local; `dateTime` holds the ISO instant.
10. [ ] Payload keys and values wrap without widening the page; lag shows as a duration.
11. [ ] Empty assessment → "No events yet" in the kind row and the log; the bottom pagination is hidden.
12. [ ] Random assessment id → 404; another workspace's assessment → 404.
13. [ ] As a member → page readable, same filters.
14. [ ] Breadcrumb links go to the assessment and the list.
15. [ ] Both themes checked; keyboard focus visible on every filter link and pagination button; no console errors.

---

## `/org/[orgSlug]/calls` — Calls

### Today
A server panel lists every call in the workspace in two cards: "Open" (status Scheduled) and "Closed out" (everything else, reversed so the latest is first), each with its own empty copy. A row shows "<kind> with <candidate>" linking to the lead, the pipeline, local date and time, duration, a "Join" external link while scheduled, and a status badge. Scheduling, rescheduling, completing and cancelling all live on the lead page.
Key files: `calls/page.tsx`, `calls/components/calls-panel.tsx`, shared `local-date-time.tsx`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireWorkspace` | RSC read | `src/server/organizations.ts` | kept |
| `listOrganizationCalls` | RSC read | `src/server/services/calls/list-organization-calls.ts` | kept |
| "Join" → `call.meetingUrl` | external link | `calls-panel.tsx` | kept |

### Target
Kit patterns: page header, list box with open/closed toggle, status labels (call row in the kit), empty state.
- **Page header:** "Calls". Crumbs: `workspace / Calls`.
- **One list box.** Header toggle: "N Open · N Closed out", client-side, defaulting to Open.
- **Row:** a video icon; "Technical call with Maya Okafor" linking to the lead; meta line (mono, muted) with pipeline · local date and time · "45 minutes" · participant names · "scheduled by <name>" when present. On the right: "Join" as a small button with a new-tab icon (Scheduled only) and a status label: Scheduled green; a Scheduled call whose end time (`scheduledAt` + `durationMinutes`) has passed shows amber "No outcome" (same rule as the overview's "Needs your attention"); Completed purple; No-show red; Cancelled gray. Closed rows with a `summary` show it as a two-line muted clamp.
- **Empty per toggle:** today's copy ("No calls are booked. Schedule one from a lead." / "Nothing has been closed out yet.").
- **`loading.tsx`:** skeleton rows.

### Changes
- **UI work:** List box and client toggle over the two arrays already split in `calls-panel.tsx`. Render `participants`, `scheduledByName` and `summary`, which `CallView` already carries. Compute "No outcome" at render from the call's end time (`scheduledAt` + `durationMinutes`), not from `scheduledAt` alone. Order unchanged.
- **Later:** completing or cancelling a call from this list: completion's move-lead step needs pipeline stages that `listOrganizationCalls` doesn't return, and both are lead-page flows today.

### Bugs closed
None.

### QA
Setup: calls in Scheduled (future), Scheduled whose end time has passed, Scheduled still within its duration (start time passed, end time not yet), Completed with a summary, Cancelled and No-show, across two pipelines; one call whose scheduler has left the workspace; a member account.
1. [ ] Open `/calls` → Open selected; counts correct.
2. [ ] Future scheduled call → green Scheduled label and a Join button that opens the meeting URL in a new tab.
3. [ ] Scheduled call whose end time (`scheduledAt` + `durationMinutes`) has passed → amber "No outcome" and Join still offered; a scheduled call still within its duration (start passed, end not yet) stays green Scheduled.
4. [ ] Row title links to the lead page.
5. [ ] Meta line shows pipeline, local time (UTC first paint, then local), duration pluralised, participants and "scheduled by"; the departed scheduler's call omits "scheduled by".
6. [ ] Closed out → rows latest first; Completed purple with summary, No-show red, Cancelled gray; no Join buttons.
7. [ ] Empty Open and empty Closed each show their copy.
8. [ ] As a member → same page.
9. [ ] Throttle the network → skeleton rows.
10. [ ] Both themes checked; keyboard focus visible on the toggle, row links and Join; no console errors.

---

## `/org/[orgSlug]/members` — Members

### Today
Any member sees the member list. Owners and admins also get "Invite by email" (email and role, pending invitations with Copy link and Cancel) and "Join links" (role and expiry, active links with Copy link and Revoke). For non-managers the pending-invitation and join-link reads are skipped, not hidden after fetching. Role changes and removals are optimistic and roll back on failure. Leaving sends you to `/org`. No email is sent for invitations; the inviter copies the link.
Key files: `members/page.tsx`, `src/app/org/[orgSlug]/components/members-panel.tsx`, `member-list.tsx`, `invite-panel.tsx`, `join-links-manager.tsx`, shared `copy-link-button.tsx`; `src/lib/helpers/organizations/to-grantable-roles.ts`.

**What each role can do** (client rules in `canManageMember` and `toGrantableRoles`; server rules in `update-member-role.ts`, `remove-member.ts`, `inviteMember`):

| Action | Owner | Admin | Member |
|---|---|---|---|
| See member list | yes | yes | yes |
| Change an admin's or member's role | yes, to Owner, Admin or Member | yes, to Admin or Member | no control |
| Change an owner's role | yes, unless they are the last owner | no control | no control |
| Remove an admin or member | yes | yes | no control |
| Remove an owner | yes, unless they are the last owner | no control | no control |
| Change own role | no control | no control | no control |
| Leave | yes, unless the last owner | yes | yes |
| Invite, and which roles | Owner, Admin, Member | Admin, Member | section hidden |
| Cancel an invitation, copy its link | yes | yes | section hidden |
| Create (Admin or Member link), copy, revoke join links | yes | yes | section hidden |

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireWorkspace` | RSC read | `src/server/organizations.ts` | kept |
| `listOrganizationMembers` | RSC read | `src/server/services/organizations/list-organization-members.ts` | kept |
| `listPendingInvitations` (managers only) | RSC read | `src/server/services/organizations/list-pending-invitations.ts` | kept |
| `listJoinLinks` (managers only, active links) | RSC read | `src/server/services/organizations/list-join-links.ts` | kept |
| `changeMemberRole` → `updateMemberRole` | server action | `actions.ts` | kept |
| `removeWorkspaceMember` → `removeMember` | server action | `actions.ts` | kept |
| `leaveWorkspace` → `removeMember` | server action | `actions.ts` | kept |
| `router.replace("/org")` after leaving | redirect | `member-list.tsx` | kept |
| `inviteMember` → `auth.api.createInvitation` + `listPendingInvitations` | server action | `actions.ts` | kept |
| `cancelInvitation` → `auth.api.cancelInvitation` | server action | `actions.ts` | kept |
| `createWorkspaceJoinLink` → `createJoinLink` | server action | `actions.ts` | kept |
| `revokeWorkspaceJoinLink` → `revokeJoinLink` | server action | `actions.ts` | kept |

### Target
Kit patterns: page header, three list boxes, form rows in box sections, confirm dialogs, avatars.
- **Page header:** "Members", with the subline "n members". Crumbs: `workspace / Members`.
- **List box "Members":** header "n members".
  - Row: avatar from `image` (already on `WorkspaceMemberRow`) with an initials fallback; name with muted "(you)"; mono `email · joined Sep 3`.
  - Right: role `Select` for manageable rows, otherwise a gray role label; then "Leave" (own row) or "Remove" (manageable rows) as `danger` buttons that open today's confirm dialogs.
  - The error alert sits at the top of the box body.
- **List box "Invite by email"** (managers): header with title and today's description.
  - First section: form row (Email, Role `Select` of grantable roles, "Invite") with the role description beneath.
  - Rows: mono email, role label, "invited by <inviterName> · expires <date>", "Copy link" and "Cancel".
  - Empty row: "No pending invitations".
- **List box "Join links"** (managers): header with title and description.
  - First section: form row (Joins as: Admin or Member; Expires in: 1, 7 or 30 days; "Create link").
  - Rows: "Joins as admin", "Used 3 times · created Sep 1 · expires Sep 8", "Copy link" and "Revoke" (confirm dialog).
  - Empty row: "No join links".
- The confirm buttons in the Remove, Leave and Revoke dialogs show a busy state until the action resolves.

### Changes
- **UI work:** Restyle the three cards as list boxes. Render `image`, `inviterName` and `createdAt`, all already returned. Add empty rows. Keep the optimistic update and rollback flows. Dialogs stay open with a busy confirm button until the action returns, then close; failures show the error in the box as today.
- **Later:** sending the invitation by email: invitations are copy-link only and no mail is wired to them.

### Bugs closed
None.

### QA
Setup: workspace with two owners (O1, O2), one admin (A), two members (M1, M2); a second workspace with a single owner (S); O1 also belongs to another workspace; valid email addresses to invite.
1. [ ] As M1: list shows everyone with avatars or initials, emails, joined dates; "(you)" on M1; role labels only, no Selects; only M1's row has "Leave"; no Invite or Join links boxes; no invitation or join-link requests in the network tab.
2. [ ] As M1, "Leave" → dialog "Leave this workspace?" → Cancel closes, nothing changes → Leave → busy → lands on `/org` and forwards to the next workspace or `/org/new`; the workspace is gone from the switcher.
3. [ ] As A: Selects on M1, M2 (options Admin and Member only); O1 and O2 show labels with no Select and no Remove; A's own row has a label and "Leave".
4. [ ] As A, change M1 to Admin → Select updates at once → persists after reload.
5. [ ] As A, simulate a failure (stop the network) on a role change → role rolls back, red alert shows.
6. [ ] As A, "Remove" M2 → dialog names M2 → Remove → row disappears → reload confirms. Failure → row returns and alert shows.
7. [ ] As O1: Selects on O2, A, M1, M2 with Owner, Admin, Member options; own row not editable.
8. [ ] As O1, demote O2 to Admin → succeeds (O1 is still an owner). Promote back to Owner → succeeds.
9. [ ] As S (single owner) in the second workspace, "Leave" → red alert about the last owner; S stays on the page with the row restored.
10. [ ] As O2, demote O1 to Admin → succeeds. Now O2 is the only owner: O2's own row has no Select, and "Leave" as O2 → red last-owner alert. Restore O1 to Owner afterwards.
11. [ ] Invite as A: role options Admin and Member; description updates with the role; submit → "Sending…" → row appears with email, role, "invited by A", expiry; email field clears.
12. [ ] Invite as O1: role options include Owner.
13. [ ] Invite an address that already has a pending invitation or is already a member → red alert with the translated message.
14. [ ] Invite with an invalid email → browser validation stops submit.
15. [ ] "Copy link" on an invitation → button shows "Copied" for about 2 seconds; clipboard holds the absolute `/org/invitations/<id>` URL.
16. [ ] "Cancel" an invitation → row disappears immediately → reload confirms. Failure → row returns and alert shows.
17. [ ] No pending invitations → "No pending invitations" row.
18. [ ] Join links: choose Admin and 1 day → "Create link" → "Creating…" → new row at the top with "Joins as admin", used 0 times, created today, expiry tomorrow.
19. [ ] "Copy link" on a join link → clipboard holds the absolute `/org/join/<token>` URL.
20. [ ] "Revoke" → dialog → "Keep it" closes, no change → "Revoke" → row removed → reload confirms; opening the link in another browser shows it as unusable. Failure → row returns and alert shows.
21. [ ] No join links → "No join links" row.
22. [ ] Visit as a non-member → 404.
23. [ ] Both themes checked; keyboard focus visible on every Select, button and dialog control; no console errors.

---

## `/org/[orgSlug]/settings` — Settings

### Today
Owners and admins only; members are redirected to the workspace root, and the sidebar hides the link for them. Three cards: General (rename the workspace; the URL is read-only); Meeting links (add a link with name, URL and service; per row Make default, inline Edit with Save or Cancel, and Delete with a confirm dialog; the default first, then alphabetical); and GitHub (install facts or "Not connected.", "Connect GitHub" or "Reconfigure on GitHub", which sends the whole page to GitHub, and "Disconnect" with a confirm dialog). A `?github=` outcome from the setup route shows as an alert whenever the param is present.
Key files: `settings/page.tsx`, `src/app/org/[orgSlug]/components/settings-panel.tsx`, `workspace-settings-form.tsx`, `call-link-editor.tsx`, `github-installation-panel.tsx`; the return route is `src/app/api/github/setup/route.ts`.

| Action | Owner | Admin | Member |
|---|---|---|---|
| Open settings, see the nav link | yes | yes | redirected; link hidden |
| Rename workspace | yes | yes | — |
| Add, edit, make default, delete meeting links | yes | yes | — |
| Connect, reconfigure, disconnect GitHub | yes | yes | — |

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireWorkspaceRole(slug, ORGANIZATION_MANAGER_ROLES)` | RSC read | `src/server/organizations.ts` | kept |
| Member sent to `/org/[orgSlug]` | redirect | `src/server/organizations.ts` | kept |
| `listCallLinks` | RSC read | `src/server/services/calls/list-call-links.ts` | kept |
| `findGithubInstallation` | RSC read | `src/server/services/github-app/find-installation.ts` | kept |
| `toGithubConnectOutcome(searchParams.github)` | RSC read | `settings/page.tsx` | kept |
| `updateWorkspace` → `updateOrganization` | server action | `actions.ts` | kept |
| `saveCallLink` → `upsertCallLink` | server action | `actions.ts` | kept |
| `makeCallLinkDefault` → `setDefaultCallLink` | server action | `actions.ts` | kept |
| `removeCallLink` → `deleteCallLink` | server action | `actions.ts` | kept |
| `beginGithubInstallation` (signs state, sets nonce cookie) | server action | `actions.ts` | kept |
| `window.location.assign(installUrl)` to GitHub | redirect | `github-installation-panel.tsx` | kept |
| GitHub returns to `/api/github/setup`, which redirects to settings with `?github=` | API route | `src/app/api/github/setup/route.ts` | kept |
| `disconnectGithub` → `disconnectGithubInstallation` | server action | `actions.ts` | kept |

### Target
Kit patterns: page header, settings-form boxes (header row with title and description, body, footer row with actions), list box for meeting links, banners, status labels. The one primary button is "Connect GitHub"; Save buttons use the bordered default.
- **Page header:** "Settings". Crumbs: `workspace / Settings`.
- **Box "General":** Name input; URL as a read-only mono input. Footer: error alert and "Save", disabled until the trimmed name differs from the saved one.
- **List box "Meeting links":**
  - Header with title and description.
  - First section: the add form (Name, Link, Service) with "Save link", disabled until name and link are filled.
  - Rows: label with a "Default" tag label, then mono `Zoom · https://…`. Actions: "Make default" (hidden on the default), "Edit", "Delete" (`danger`, confirm dialog).
  - Edit turns the row into the same three fields with Save and Cancel.
  - Empty row: "No meeting links saved".
  - The error alert sits under the add form.
- **Box "GitHub":**
  - Outcome banner at the top: Connected green, RequestPending amber, StateMissing and Failed red. It is dismissible, and on mount it clears `?github=` with `router.replace`, so a reload doesn't repeat it.
  - Body: "Not connected." or the installation facts: account login, status label (Connected green, Suspended on GitHub amber, Uninstalled on GitHub red), mono `Organization · installation 123`, and granted permissions as mono `contents: write` tags.
  - Footer: primary "Connect GitHub" or "Reconfigure on GitHub" with the external icon (busy until the browser leaves), and "Disconnect" as `danger` whenever an installation row exists, opening the confirm dialog.

### Changes
- **UI work:**
  - Restyle the three cards as kit boxes.
  - In `CallLinkRow`, keep the row in edit mode until `saveCallLink` succeeds. Today it closes before the result, and a failed edit loses the typed values.
  - Map outcome and installation status to banner and label colours per the status rule. RequestPending is amber, not destructive.
  - Clear the `github` param after showing the banner.
  - The confirm dialogs keep a busy state until their action resolves.
- **Later:** none.

### Bugs closed
UI-014 (meeting-link edit closes before save returns) and UI-015 (GitHub "approval pending" shown as an error). Also fixes the outcome banner repeating on reload.

### QA
Setup: an owner and an admin; a member; a GitHub App in test mode with an org you can install on (and one where install needs owner approval); two or more meeting links, one default.
1. [ ] As a member, the sidebar has no Settings link; visiting `/settings` redirects to `/org/[orgSlug]`.
2. [ ] As the owner, General shows the name and the read-only URL; "Save" disabled.
3. [ ] Change the name → "Save" enabled → "Saving…" → saved; button disables again; the switcher and breadcrumb show the new name after refresh.
4. [ ] Change the name to only surrounding spaces of the same name → "Save" stays disabled.
5. [ ] Clear the name and save → red alert; typed value stays.
6. [ ] Try to edit the URL field → read-only.
7. [ ] Meeting links: "Save link" disabled until name and link filled; save → row appears in order (default first, then A–Z); add form clears.
8. [ ] Save a link with an invalid URL → red alert; form keeps values.
9. [ ] "Make default" on another link → Default tag moves at once and the list reorders; reload confirms. Failure → previous default restored, alert shown.
10. [ ] "Edit" → fields prefilled; Save disabled if name or link blank; "Cancel" restores the row unchanged.
11. [ ] "Edit" → change the link → Save → row updates; reload confirms.
12. [ ] "Edit" → enter an invalid URL → Save → alert shows and the row stays in edit mode with the typed values (fixed behaviour).
13. [ ] "Delete" → dialog "Forget this link?" → "Keep it" closes, no change → "Delete" → row removed; reload confirms. Failure → row returns, alert shown.
14. [ ] No links → "No meeting links saved".
15. [ ] While any link action is busy, row buttons disable.
16. [ ] GitHub not connected: "Not connected." and "Connect GitHub"; no Disconnect.
17. [ ] "Connect GitHub" → busy → browser goes to GitHub's install page; complete the install → back on settings with a green banner; the URL no longer has `?github=`; reload shows no banner.
18. [ ] Connected: account login, green Connected label, account type and installation id, permissions listed; button reads "Reconfigure on GitHub".
19. [ ] Install on an account that needs owner approval → amber banner with the pending copy.
20. [ ] Visit `/settings?github=failed` and `?github=state_missing` → red banners with their copy; `?github=nonsense` → no banner.
21. [ ] Dismiss a banner → it hides.
22. [ ] Suspend the App on GitHub (webhook updates status) → amber "Suspended on GitHub" label; "Connect" reads "Connect GitHub"; Disconnect still offered.
23. [ ] "Disconnect" → dialog names the account → "Keep it" closes → "Disconnect" → busy → "Not connected." and the App is uninstalled on GitHub. Failure → red alert, facts unchanged.
24. [ ] `beginGithubInstallation` failure (stop the network) → red alert; button re-enabled.
25. [ ] As an admin → every step above behaves the same.
26. [ ] Both themes checked; keyboard focus visible on every input, Select, row action, banner dismiss and dialog button; no console errors.
