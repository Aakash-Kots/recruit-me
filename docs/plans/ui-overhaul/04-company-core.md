# 04 — Company core: overview, search, pipelines, leads

This doc covers the company pages people use every day: the workspace overview, search, the pipelines list, one pipeline (List and Board), its closed leads and settings, and the lead page. It translates storyboard frames `storyboard.html#overview`, `#search`, `#pipeline` and `#lead`. The pipelines list, closed leads and pipeline settings have no frame and use kit patterns. Research came from `trace/03-company-core.md`, and every fact this plan depends on was checked in the source.

Every slice here assumes the kit (`ui-kit`) and the shared sidebar shell (`ui-shell`) have landed. Page bodies are built from kit pieces: bordered list boxes, status labels, the stage indicator, empty and loading states.

## Slices

| # | Branch | Scope | Depends on |
|---|---|---|---|
| 1 | `ui-org-pipelines` | `/pipelines` list, `/pipelines/[pipelineId]/closed`, `/pipelines/[pipelineId]/settings` restyled into kit boxes. Small fixes on the closed page. | `ui-kit`, `ui-shell` |
| 2 | `ui-pipeline-views` | `/pipelines/[pipelineId]`: shared client lead state, a new List view, the existing board restyled as the Board view, browser-side filters and sort, `?view=` param. | `ui-kit`, `ui-shell` |
| 3 | `ui-lead-page` | `/leads/[leadId]`: issue layout, merged timeline, metadata sidebar, header actions. Closes UI-013. | `ui-kit`, `ui-shell`, `ui-pipeline-views` (both slices give `move-lead-menu.tsx` a `trigger` prop) |
| 4 | `ui-org-overview` | `/org/[orgSlug]` stops redirecting and becomes the overview page; adds the "Overview" nav item to `build-workspace-nav-groups.ts`. | `ui-kit`, `ui-shell`, `ui-org-pipelines` (reuses the restyled `CreatePipelineForm`) |
| 5 | `ui-org-search` | `/search` results as boxes (proposal), or the restyled terminal. **Blocked** on the search decision below. | `ui-kit`, `ui-shell` |

## Decisions needed

- **Search layout.** Should results become the storyboard's boxes, or stay a restyled terminal? **Proposed: boxes** (the storyboard version), keeping the prompt, every command and the URL-driven runs. The alternative is described in the search section. Slice 5 does not start until this is decided.
- **Default pipeline view.** **Proposed: List.** The choice lives in the URL as `?view=list|board`. No param means List, and so does an unknown value.

The stage indicator is settled: pips by position, not by stage kind (see the Pipeline section). The closed-page breadcrumb is settled: it reads "Pipeline", with no `listPipelines` call (see that section's Later list). The search score stays two decimals on the face and four in the breakdown (see the Search section).

---

## `/org/[orgSlug]` — Overview

### Today
The page only redirects: `page.tsx` calls `redirect(buildOrgRoute({ slug, section: OrgSection.Pipelines }))`. The layout's `requireWorkspace` gate runs first, so an unknown slug or a non-member gets a 404.

Key files: `src/app/org/[orgSlug]/page.tsx`, `src/app/org/[orgSlug]/layout.tsx`, `src/server/organizations.ts`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| Redirect to `/pipelines` | redirect | `src/app/org/[orgSlug]/page.tsx` | removed |
| `requireWorkspace` | RSC read | `src/server/organizations.ts` | kept (layout), and called again by the new panel |
| `listPipelines` | RSC read | `src/server/services/pipelines/list-pipelines.ts` | moved: composed onto this page |
| `listOrganizationAssessments` | RSC read | `src/server/services/assessments/list-organization-assessments.ts` | moved: composed onto this page |
| `listOrganizationCalls` | RSC read | `src/server/services/calls/list-organization-calls.ts` | moved: composed onto this page |
| `listOrganizationMembers` | RSC read | `src/server/services/organizations/list-organization-members.ts` | moved: composed onto this page |
| `createWorkspacePipeline` (via `CreatePipelineForm`) | server action | `src/app/org/[orgSlug]/actions.ts` | moved: the same dialog, reused from `/pipelines` |
| Call `meetingUrl` "Join" | external link | `WorkspaceCallRow.call.meetingUrl` | moved: shown on upcoming calls, as on `/calls` |

**Return shapes checked:**
- `listPipelines` returns `PipelineSummary`: `id`, `name`, `description`, `status`, `stageCount`, `activeLeadCount`, `createdAt`, newest first.
- `listOrganizationAssessments` returns `AssessmentSummary`: `id`, `status`, `briefTitle`, `candidateName`, `dueAt`, `isOverdue`, `milestones.submittedAt`, `updatedAt`. It has **no `leadId`**.
- `listOrganizationCalls` returns `WorkspaceCallRow`: `call` (a `CallView` with `leadId`, `kind`, `status`, `scheduledAt`, `durationMinutes`, `meetingUrl`), `candidateName`, `pipelineName`, oldest first. A call that is past but still scheduled is `status === Scheduled` with a past time, so it can be found.
- `listOrganizationMembers` returns `WorkspaceMemberRow`: `name`, `email`, `image`, `role`, `joinedAt`.

Everything the brief names can be built from these.

### Target
`storyboard.html#overview`.
- **Page header:** org initial, `organizationName`, then `organizationSlug · N members` (N is the member list's length). On the right: "Invite member" (managers only) and "New pipeline" (primary).
- **Main column, "Open pipelines" box.** Open pipelines only, newest first. Each row shows the name (linked to the board), the description, "N active leads · N stages" and "Created <date>". "View all" links to `/pipelines`.
- **Main column, "Needs your attention" box,** with a count. It merges two lists that are filtered in the UI:
  - **Submitted assessments.** `status === AssessmentStatus.Submitted`. The row reads "<candidate> submitted <brief title>", carries an amber "Awaiting review" label and is dated `milestones.submittedAt` (falling back to `updatedAt`). It links to the assessment page, where review happens.
  - **Calls with no outcome.** `status === CallStatus.Scheduled`, and the end time (`scheduledAt` + `durationMinutes`) is before `now`. The row reads "<kind> call with <candidate> has passed with no outcome recorded", carries an amber "No outcome" label, is dated at the scheduled time and links to the lead page, where "Close it out" lives.
  - Both lists are sorted oldest first, because the item that has waited longest comes first.
  - The cut-off is the call's end time rather than its start, so a call that is still running is not flagged. `now` is taken once when the server renders.
- **Aside, "Upcoming calls" box.** Scheduled calls whose end time is still ahead, soonest first, capped at a new UI constant `ORG_OVERVIEW_UPCOMING_CALL_LIMIT` in `src/lib/constants/organizations.ts`. Each row shows a date tile, "<kind> · <candidate>", then "<local time> · <pipeline>", and a Join link. The row links to the lead. "All calls" links to `/calls`.
- **Aside, "Members" list.** Avatar (`image`, falling back to initials), name and role label. "Manage" links to `/members`.
- **Empty states:**
  - No open pipelines: kit empty state with "New pipeline".
  - Nothing needs attention: "Nothing needs you right now."
  - No upcoming calls: "No calls booked. Schedule one from a lead."
- A `loading.tsx` renders the kit skeleton boxes.

### Changes
- **UI work:**
  - `page.tsx` becomes a thin shell that renders a new server component, `components/org-overview-panel.tsx`. That component calls `requireWorkspace`, then the four reads in one `Promise.all`, and passes plain data to named sub-components: `OverviewHeader`, `OpenPipelinesBox`, `AttentionBox`, `UpcomingCallsBox`, `MembersList`. The "Pipelines is the work" comment goes with the redirect.
  - "Invite member" is a link to `/members`, where `InvitePanel` already lives. It shows only when `ORGANIZATION_MANAGER_ROLES.includes(workspace.role)`, matching the page and `inviteMember`'s role check.
  - "New pipeline" renders the existing `CreatePipelineForm`, which is open to every member.
  - **Nav item.** This slice prepends "Overview" (`/org/[orgSlug]`, exact match) to the workspace nav group in `build-workspace-nav-groups.ts` (the shell's nav-group builder, from `ui-shell`) and updates its unit test. `ui-shell`'s match logic (`is-nav-item-active.ts`) already supports exact matching — it is how the candidate side's own "Overview" (`/dashboard`) stays inactive on nested pages — so this Overview item is correctly inactive on `/pipelines`, `/search` and lead pages with no further change needed.
- **What happens to today's redirect and its inbound links.** Every link to the workspace root currently goes through the redirect to pipelines. None of them depends on landing on pipelines. They all mean "enter the workspace", and after this slice they land on the overview, which links to pipelines:
  - the shell's `WorkspaceSwitcher` (from `ui-shell`, replacing today's `org-sidebar.tsx` brand link and `org-switcher.tsx`, both deleted by that slice)
  - the workspace links in the shell's candidate-side "Workspaces" nav group (from `ui-shell`, replacing today's `dashboard-sidebar.tsx`, also deleted by that slice)
  - `src/app/org/components/workspace-entry-redirect.tsx` (`/org` sends you to your first workspace)
  - `create-workspace-form.tsx`, `join-workspace-form.tsx`, `join-link-panel.tsx`, `invitation-response-form.tsx`, `invitation-panel.tsx`
  - `requireWorkspaceRole` in `src/server/organizations.ts`. It sends a member without the role (for example from `/briefs/[briefId]`) to the root, and its comment already says "sent to the overview".

  No link needs changing. `workspace-settings-form.tsx` only displays the root URL.
- **Later:**
  - Linking an attention row for a submitted assessment to the *lead* (as the storyboard does) needs `leadId` on `AssessmentSummary`.
  - Candidate avatars on attention and call rows: `AssessmentSummary` and `WorkspaceCallRow` carry no image, so these rows use initials.
  - Invitations expiring soon: no org-wide read returns them with the other attention items. `listPendingInvitations` is manager-only and separate.
  - The storyboard's cut items stay cut (tab counts, per-stage bars, activity feed).

### Bugs closed
none

### QA
Setup: one workspace with an owner or admin account (a manager) and a member account. Data: two open pipelines and one closed; one assessment in `Submitted` and one in `InProgress`; calls that are scheduled in the past (already ended), scheduled and in progress now, scheduled for tomorrow, completed, and cancelled. Also a second, freshly created workspace with no data.

1. [ ] Open `/org/<slug>` → the overview renders with no redirect. The breadcrumb reads "Overview", and the sidebar shows Overview as active.
2. [ ] Click Pipelines, Search, and a lead → Overview is no longer marked active on any of them.
3. [ ] Header → shows the workspace name and slug, and the member count equals the number of rows on `/members`.
4. [ ] As a manager, click "Invite member" → `/members` opens with the invite panel. As a member → the button is not rendered.
5. [ ] As a member, click "New pipeline" → the dialog opens. The submit button is disabled while the name is empty. Submit → it shows "Creating…" and then lands on the new pipeline's board. Back on the overview, the pipeline is listed first.
6. [ ] New pipeline when the action fails → an `AlertBanner` appears in the dialog, and the dialog stays open.
7. [ ] Open pipelines box → only open pipelines, newest first. Lead and stage counts match each board's header. Created dates are correct. A name opens its board, and "View all" opens `/pipelines`.
8. [ ] Close every pipeline in settings → the box shows its empty state with a "New pipeline" action.
9. [ ] The submitted assessment → appears in "Needs your attention" with its brief title, an amber "Awaiting review" label and the submitted date. Clicking opens `/assessments/[assessmentId]`.
10. [ ] The in-progress assessment → does not appear.
11. [ ] The ended scheduled call → appears with an amber "No outcome" label and links to its lead. Close it out there, return → the row is gone.
12. [ ] The in-progress, future, completed and cancelled calls → none of them is in "Needs your attention".
13. [ ] Attention rows → sorted oldest first, and the header count equals the number of rows. With nothing to show, the empty copy appears.
14. [ ] Upcoming calls → the in-progress call and tomorrow's call are listed soonest first, capped at the limit. Change the OS time zone and reload → times follow the browser's zone. Join opens the meeting URL in a new tab. A row opens its lead. "All calls" opens `/calls`.
15. [ ] Members list → shows the avatar image for users with `image` and initials otherwise, the correct role labels, and "Manage" opens `/members`.
16. [ ] Entry points → `/org`, the workspace switcher, the dashboard sidebar's workspace link, creating a workspace, joining by link and accepting an invitation all land on the overview.
17. [ ] As a member, open a brief editor URL (manager-only) → redirected to the overview.
18. [ ] An unknown slug, and a real slug as a non-member → both 404.
19. [ ] The fresh workspace → every box shows its empty state, with no errors.
20. [ ] Throttle the network and navigate here → the skeleton boxes show until content arrives.
21. [ ] Both themes checked; keyboard focus visible on every control; no console errors.

---

## `/org/[orgSlug]/search` — Search

### Today
`page.tsx` passes `?q=` and `?drop=` to `SearchTerminalShell`, a server component. The shell does four things:
- calls `requireWorkspace`
- loads open pipelines for shortlisting (closed ones are excluded, not disabled)
- validates the query with `searchQuerySchema` (a server-side spend control)
- builds `streamUrl` with `buildSearchUrl`

The client `SearchTerminal` keeps one chronological buffer through `reduceSearchTerminal` and streams with `useEventStream`. It uses `fetch`, not `EventSource`, so nothing reconnects on its own and triggers another paid run. The stream restarts only when the `streamUrl` string changes. Queries, `drop` commands and token removal are all navigations (`router.push` or `Link`), so every run is shareable and reloadable.

Key files: `search/components/search-terminal-shell.tsx`, `search-terminal.tsx`, `terminal-buffer.tsx`, `terminal-line.tsx`, `terminal-intent-line.tsx`, `terminal-prompt.tsx`, `candidate-card*.tsx`, `shortlist-control.tsx`, `search-status-line.tsx`, `src/hooks/use-event-stream.ts`, `src/lib/helpers/search/parse-search-terminal-command.ts`, `reduce-search-terminal.ts`, `build-intent-tokens.ts`, `build-search-url.ts`, `src/app/api/search/stream/route.ts`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireWorkspace` | RSC read | `src/server/organizations.ts` | kept |
| `listPipelines` (filtered to `PipelineStatus.Open`) | RSC read | `src/server/services/pipelines/list-pipelines.ts` | kept |
| `GET /api/search/stream` | SSE | `src/app/api/search/stream/route.ts` via `useEventStream` | kept, contract unchanged |
| `shortlistCandidate` → `createLead` (`LeadSource.Search`) | server action | `src/app/org/[orgSlug]/actions.ts` | kept |
| Repository, commit and cited-evidence URLs | external link | `SearchTerminalResult.repositories[].url`, `citedEvidence[].url` | kept |

**Stream contract today (unchanged by either option):**
- **Request:** `GET /api/search/stream?q=<query>&drop=<facet>:<value>…&org=<id>`, sent with `Accept: text/event-stream`. The organisation parameter's key is `org` (`SEARCH_ORGANIZATION_PARAM` in `src/lib/constants/search-terminal.ts`), not `organizationId`.
- **Refusals before the stream opens:**
  - 401 with no session
  - 400 "Invalid query" when `q` fails `searchQuerySchema`
  - 400 "Missing workspace" with no `org`
  - 404 when the viewer is not a member

  The client turns any non-2xx status into "The stream could not be opened (<status>)."
- **Frames:** each is an SSE `event: <name>` whose `data` matches `searchStreamMessageSchema`, in this order:
  1. `status {stage: understand}`. The rate limit (`SEARCH_RATE_LIMIT` per `SEARCH_RATE_LIMIT_WINDOW_SECONDS`, per workspace, with an in-memory fallback) is checked before this frame. When it is exceeded, the stream sends `failed` instead.
  2. `intent {intent, isCached}`. `intent` includes `semanticQuery`, `languages`, `locations`, `minYearsExperience`, `claimsToVerify` and `softSignals`, with drops already applied.
  3. `status {stage: recall}`
  4. `status {stage: rerank}`
  5. An optional `warn {text}`, the reranker-degraded sentence.
  6. `status {stage: score}`
  7. Then one of two endings:
     - `empty {vectorHitCount, fullTextHitCount}`
     - one `result {result, ordinal, leads}` per person, sent back to back. `result` carries `candidateProfileId`, `userId`, `name`, `headline`, `location`, `yearsExperience`, `finalScore`, `scoreBreakdown {relevance, evidence, recency, depth, contradictionPenalty}`, `claimVerdicts`, `citedEvidence`, `matchedChunks` and `repositories`. `leads` is the viewer's `CandidateLeadSummary[]` for that person.
- **Failure:** any exception becomes `failed {stage, message}`. The message is typed-error copy, the timeout copy, or "Search failed. Try again."
- **Lifecycle:** the response helper adds heartbeats and `done` or `error` lifecycle frames. A body that ends with no lifecycle frame is treated as completed. A client abort ends the run silently.

Everything the proposal shows is already in these frames. That includes the "Looking for" and "Verifying" hints (`softSignals`, `claimsToVerify`), the `isApplied` state of tokens, the score breakdown, verdicts, citations and lead badges. **No contract change is needed.**

### Target
`storyboard.html#search` (proposal).
- **Query bar.** The existing `<input>`, still a real input, with a Search button. Enter or the button submits the draft through `parseSearchTerminalCommand`, so commands keep working in the box. The character counter appears near the cap, as today. While a run streams, the placeholder reads "running…".
- **Intent row ("Understood as").**
  - One token per `buildIntentTokens` entry. **Token labels keep the real command syntax** (`--lang=go`, `--loc=europe`, `--years=5`), so reading a token teaches the `drop` command.
  - Each token's remove link is its existing `removeHref`.
  - Tokens that are not applied (location and years) use the "off" style, carry a tooltip saying they are parsed but not applied yet, and keep today's one-line note.
  - The row ends with "understood as: <semanticQuery>" and "· cached" when the parse came from the cache.
- **Hints row.** "Looking for" joins `intent.softSignals`, and "Verifying" joins `intent.claimsToVerify`. Each part is hidden when its array is empty.
- **Run line.**
  - While streaming: a four-step stage indicator (understand, recall, rerank, score) with the current stage active and earlier stages checked, beside the existing `SearchStatusLine` sentence. It shows no counts and no timings.
  - While streaming, from rerank on and until the first result or empty frame: the three skeleton rows, as today.
  - After the run settles: "N results · only candidates who opted into search".
- **Warning.** A `warn` frame renders as a kit amber banner above the results, with the server's sentence.
- **Results.** One box row per result, in `ordinal` order:
  - Ordinal, and an avatar (initials; see Later).
  - Name, with "(you)" on the viewer's own row. Then location · years, and the headline.
  - Verdict chips: today's distinct subject-and-verdict rows, each still the neutral `CandidateVerdictBadge` (`src/app/org/[orgSlug]/search/components/candidate-verdict-badge.tsx`) — gray, filled only when a verdict was checkable, no icons, no green/red — capped at `SEARCH_CANDIDATE_CARD_VERDICT_LIMIT`, with the "N more claims — type `open N`" line. When there are no verdicts, today's sentence.
  - The score (two decimals) over a stacked bar of the positive breakdown terms. The contradiction penalty is a red segment. A legend sits under the list.
  - Actions: existing-lead badges linking to each lead (pipeline · stage, or the status label for a closed lead), the "Add to pipeline" menu (today's `ShortlistControl`), and "Show evidence" / "Hide evidence" (`aria-expanded`, `aria-controls`). The toggle is the same `ToggleEvidence` dispatch that `open N` and `close N` use.
- **Expanded evidence** sits inline under its row:
  - the score breakdown at four decimals ("The parts sum to the total")
  - all claims with rationale and citations, each verdict still the same neutral `CandidateVerdictBadge` as the face (`CandidateDetailVerdicts`, unchanged)
  - cited evidence links
  - "Why this match" chunks
  - repositories

  Nothing the card face shows today is lost; matched chunks and repositories move behind the toggle.
- **Run summary.** "Found N people", plus the once-per-run "Couldn't check" footnote whenever any verdict is `Unsupported`.
- **Earlier runs in the session** stay in the reducer and on the page. Each collapses to its prompt line and result count, with a disclosure that expands its rows again without re-running anything. `clear` removes them. `open N` and `close N` still address only the newest run.
- **Command output** (`help`, and errors like "there is no result 9 to open.") renders as a small monospace log under the query bar, because it really is a log. The server-rendered over-length error also appears there, with the rejected query left in the input.
- **Aside, "Type a command" box**, with the real syntax: `open 2`, `close 1`, `drop loc=europe`, `clear`, `help`.
- **Boot state** (no `?q`): the kit empty state with the example queries. Clicking one fills and focuses the input without running it.
- **Empty frame:** the kit empty state with today's two messages ("No chunks matched…" or "N chunks matched, but no profile survived hydration…"). When the chunks matched, it also shows the `toEmptyHint` suggestion rendered as its `drop` command.
- **Failure:** a red `AlertBanner` with the message, whether it came from a `failed` frame, a stream that could not open, or a lost connection. For lifecycle failures the copy ends with "Press enter to re-run".
- A hidden live region still announces "Search complete. Found N people." Cards fade in unless the user prefers reduced motion.

**Alternative (restyled terminal).** Keep `TerminalBuffer`'s single chronological buffer and `CandidateCard` as they are. Apply the new tokens and radius, `AlertBanner` for warnings and errors, and the kit status labels for lead badges. Verdicts keep today's `CandidateVerdictBadge` as is — neutral already, nothing to restyle. Add the "Looking for" and "Verifying" line under "understood as". No layout change.

### Changes
- **UI work (proposal):**
  - **Unchanged:** `SearchTerminalShell`, `useEventStream`, `reduceSearchTerminal`, `parseSearchTerminalCommand`, `buildIntentTokens`, `buildSearchUrl`, the `streamUrl`-keyed restart guard in `search-terminal.tsx`, and `ShortlistControl`'s pending (not optimistic) behaviour.
  - **Replaced:** the render layer. `TerminalBuffer` becomes a results view that groups the reducer's `lines` by run (prompt, intent, warn, results, empty, error), and `CandidateCard` becomes a row component with its evidence section.
  - **New sub-components:** `SearchQueryBar`, `SearchIntentRow` (tokens plus hints), `SearchRunLine`, `SearchResultRow`, `SearchResultEvidence`, `SearchScoreBar`, `SearchCommandLog`, `SearchCommandsBox`.
  - The stage indicator reads `activeStage` from reducer state. It is shown only while `status === Streaming`, matching today's rule that the status line leaves once the run settles.
- **UI-018, to verify in QA:** after a failure, the copy says "Press enter to re-run". Submitting the same query pushes an identical URL, so `streamUrl` does not change, and neither the restart guard nor `useEventStream`'s effect re-runs. From the code, this does nothing; it is logged as UI-018 (open, unverified). QA confirms or refutes it. Fixing it is UI work, for example a client-side run nonce the restart guard compares, with no contract change. It stays out of this slice unless triaged in.
- **Later:**
  - Candidate avatars in results: the `result` frame carries `userId` but no image, and adding one is a contract change.
  - The storyboard's existing Later items stand: stage counts and timing, résumé-line citations, recent searches, load-more.

### Bugs closed
none

### QA
Setup: a workspace member. Several searchable candidate profiles are indexed, one of them the tester's own. Data: at least two open pipelines and one closed; one candidate already a lead in an open pipeline, and one who was a lead but is now rejected. Also a way to make the reranker unreachable locally, and a way to exceed the search rate limit (run more than `SEARCH_RATE_LIMIT` searches inside the window). Steps marked **[P]** apply only to the boxes proposal. Every other step is a regression check that must pass under either option.

1. [ ] `/search` with no `?q` → the boot state shows the example queries. Click one → the input fills and gets focus, and no network request is made.
2. [ ] Type a query and press Enter → the URL gains `?q=`. The status sentence moves through "Starting the search…", then "Reading your query…", "Looking through indexed profiles…", "Sorting the closest matches…" and "Checking each person's claims…". Skeleton rows appear only from the rerank stage and disappear when results land.
3. [ ] **[P]** While streaming → the stage indicator marks each stage as it arrives and is gone once the run settles. The Search button submits exactly as Enter does.
4. [ ] Intent → the `--lang=` tokens are shown as applied; `--loc=` and `--years=` tokens are shown as not applied, with the "parsed but not applied" note. "understood as: …" shows the semantic query. Run the same query again → "· cached" appears.
5. [ ] **[P]** A query with preferences and claims → the "Looking for" and "Verifying" hints show the intent's `softSignals` and `claimsToVerify`. A query with neither → the hints row is absent.
6. [ ] Results → ordinals run 1…N. "Found N people" matches the number of rows. Each row shows a two-decimal score, a facts line and at most 3 distinct verdict chips, with "N more claims — type open N" when there are more.
7. [ ] Any result with an `Unsupported` verdict → exactly one "Couldn't check" footnote for the run.
8. [ ] Evidence toggle → expands all claims, cited evidence links (they open in a new tab), the score breakdown at four decimals that sums to the total, why-this-match chunks and repositories. `aria-expanded` flips. Click again → collapses.
9. [ ] Type `open 2` → result 2 expands. `open 2` again → no change. `close 2` → collapses. `open 99` → "there is no result 99 to open.". `open two` → runs as a new search. The input clears after each command.
10. [ ] Type `help` → prints the command list. `clear` → empties everything, including earlier runs.
11. [ ] Type `drop lang=go` → the URL gains `drop=language:go`, a new run starts, and the token is gone. `drop --lang=go` behaves the same. `drop language=go` runs as a search.
12. [ ] Click a token's remove link → same result as the matching `drop`. Copy the URL into a new tab → the same run reproduces, with the drop applied.
13. [ ] Submit a new query after drops → the `drop` params are cleared from the URL.
14. [ ] Browser Back to the previous search URL → that search runs again.
15. [ ] Paste a URL whose `q` exceeds `SEARCH_QUERY_MAX_CHARACTERS` → the over-length error line appears, the input holds the query for editing, and no stream request is made.
16. [ ] Type up to the cap → the counter appears near the limit, and input stops at the maximum length.
17. [ ] Shortlist → the menu lists only open pipelines that do not already hold this person. Choose one → "Adding…" with the button disabled, then a badge "<pipeline> · <first stage>" appears in place and links to the new lead. The menu no longer offers that pipeline. When no pipelines remain, the menu is hidden.
18. [ ] Shortlist into a pipeline that was closed in another tab after the page loaded → an inline error appears and no badge is added.
19. [ ] On load → the existing active lead shows "<pipeline> · <stage>", and the rejected lead shows "<pipeline> · Rejected". Both badges open the lead page.
20. [ ] The tester's own profile → shows "(you)" and still offers shortlisting.
21. [ ] A query that matches nothing → "No chunks matched…" with no hint. A query whose chunks match but whose profiles do not hydrate → the chunk-count message plus a `drop …` hint.
22. [ ] Reranker unreachable → the "ranking service is unavailable" warning shows above the results, and results still render.
23. [ ] Exceed the rate limit → the "You've run a lot of searches…" error appears and no results render.
24. [ ] Sign out in another tab, then run a search → "The stream could not be opened (401)."
25. [ ] Cut the network mid-run → "The connection was lost. Press enter to re-run." Type the same query and press Enter → record whether it re-runs (confirms or refutes UI-018).
26. [ ] Navigate away mid-run → the stream request is cancelled in the network panel, and no error line is added.
27. [ ] Submit a second query while the first is streaming → the first request aborts and the second run starts. **[P]** The first run collapses into the earlier-runs list with its count and expands without a network request. `open 1` addresses the newest run.
28. [ ] Screen reader → "Search complete. Found N people." is announced once, and the status sentence is announced as it changes.
29. [ ] Reduced motion on → rows render without the fade.
30. [ ] **[P]** The "Type a command" box → shows `drop loc=europe` syntax, and typing each listed example does what it says.
31. [ ] Both themes checked; keyboard focus visible on every control (input, tokens, toggles, menu items, badges); no console errors.

---

## `/org/[orgSlug]/pipelines` — Pipelines list

### Today
`PipelinesPanel` is a server component. It calls `requireWorkspace` and `listPipelines`, then renders "Open" and "Closed" grids of cards (name, description, stage and active-lead counts). A group with no pipelines is hidden. When there are no pipelines at all, a single empty card shows. "New pipeline" opens `CreatePipelineForm`, which calls `createWorkspacePipeline` and pushes to the new board.

Key files: `pipelines/page.tsx`, `pipelines/components/pipelines-panel.tsx`, `pipelines/components/create-pipeline-form.tsx`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireWorkspace` | RSC read | `src/server/organizations.ts` | kept |
| `listPipelines` | RSC read | `src/server/services/pipelines/list-pipelines.ts` | kept |
| `createWorkspacePipeline` → `createPipeline` | server action | `src/app/org/[orgSlug]/actions.ts` | kept |

### Target
Kit patterns (no frame): a page header plus one bordered list box, laid out like GitHub's issue list.
- **Header:** "Pipelines" and the primary "New pipeline" button (the same dialog, restyled).
- **Box header:** an Open/Closed toggle with counts ("3 Open", "1 Closed"), held in `?status=open|closed`. No param, or an unknown value, means Open.
- **Rows:** name (linked to the board), description, "N active leads · N stages", "Created <date>", and the pipeline status label (green Open, purple Closed).
- **Empty states:**
  - No pipelines at all: kit empty state, "No pipelines yet", with today's copy and a "New pipeline" action.
  - The selected tab is empty: "No closed pipelines" or "No open pipelines".

### Changes
- **UI work:**
  - `PipelinesPanel` reads `status` from the search params (passed down by `page.tsx`) and filters the one list it already loads. The counts come from that same list.
  - `PipelineCard` and `PipelineGroup` are replaced by a `PipelineRow` inside a kit box.
  - `CreatePipelineForm` keeps its behaviour and gets kit styling. The overview reuses it.
  - The toggle's `?status=` values are the existing `PipelineStatus` enum values.
- **Later:** owner and last-activity columns (not in `PipelineSummary`).

### Bugs closed
none

### QA
Setup: a workspace member. Data: two open pipelines and one closed; separately, a workspace with no pipelines.

1. [ ] `/pipelines` → the Open tab is selected, showing "2 Open" and "1 Closed", with rows newest first.
2. [ ] Click "1 Closed" → the URL gains `?status=closed` and only the closed pipeline shows, with a purple Closed label. Reload → stays on Closed.
3. [ ] Visit `?status=bogus` → the Open tab shows.
4. [ ] Each row → its counts match the board header, the created date is right, and clicking opens the board.
5. [ ] "New pipeline" → the dialog opens. Submit is disabled while the name is empty, and the description is optional. Submit → "Creating…", then the new board opens. Back on the list, it appears first with 5 stages.
6. [ ] New pipeline when the action fails → an `AlertBanner` shows and the dialog stays open.
7. [ ] The workspace with no pipelines → "No pipelines yet" with a working "New pipeline" action.
8. [ ] Close every pipeline, then open the Open tab → "No open pipelines".
9. [ ] Both themes checked; keyboard focus visible on every control; no console errors.

---

## `/org/[orgSlug]/pipelines/[pipelineId]` — Pipeline (List and Board)

### Today
`PipelineBoardPanel` is a server component. It calls `requireWorkspace` and `loadPipelineBoard`, and maps `PipelineNotFoundError` to `notFound()`. It renders the name, the active-lead count, and buttons for Closed and Settings.

`PipelineBoard` is a client component holding `stages` in state. It renders horizontally scrolling `StageColumn`s of `LeadCard`s (name, headline, top languages, days in stage). Each card has a `MoveLeadMenu` dropdown with a stage radio group, then "Mark hired", "Mark rejected" and "Mark withdrawn". **There is no drag-and-drop:** the menu is a deliberate keyboard-friendly choice (see the comment in `move-lead-menu.tsx`). Moves are optimistic, placing the card at the end of the target column and rolling back on failure with an inline alert. A status change removes the card optimistically. While a lead is busy, its card is dimmed and its menu disabled. Each column's leads are sorted longest-waiting first by the service.

Key files: `pipelines/[pipelineId]/components/pipeline-board-panel.tsx`, `pipeline-board.tsx`, `stage-column.tsx`, `lead-card.tsx`, `src/app/org/[orgSlug]/components/move-lead-menu.tsx`, `src/server/services/pipelines/load-pipeline-board.ts`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireWorkspace` | RSC read | `src/server/organizations.ts` | kept |
| `loadPipelineBoard` | RSC read | `src/server/services/pipelines/load-pipeline-board.ts` | kept; feeds both views |
| `notFound()` on `PipelineNotFoundError` | redirect | `pipeline-board-panel.tsx` | kept |
| `moveWorkspaceLead` → `moveLead` | server action | `src/app/org/[orgSlug]/actions.ts` | kept, both views |
| `setWorkspaceLeadStatus` → `setLeadStatus` | server action | `src/app/org/[orgSlug]/actions.ts` | kept, both views |

### Target
`storyboard.html#pipeline`.
- **Page header:**
  - The pipeline name, with its status label (green Open, purple Closed).
  - A subtitle: description · created <date> · N active leads · N stages.
  - "Pipeline settings" (outline) links to `/settings`. "Find candidates" (primary) links to `/search` and shows only while the pipeline is Open, since a closed pipeline cannot take new leads.
- **Filter bar:** the kit's `FilterBar` (`PipelineFilterBar`), parsed with `parse-filter-query.ts`.
  - A "Filters" menu and a filter box that accepts the qualifiers `stage=` and `lang=` (matching the search flags), each taking comma-separated values, e.g. `stage=assessment lang=go`. Bare words match the candidate's name or headline.
  - A List/Board segmented toggle.
  - The filters apply to both views. Sort applies only to List.
- **Box header:**
  - A toggle: "N Active" (current) and "Closed", which links to `/closed`.
  - Stage and Language menus that edit the same filter state as the box.
  - On List only, a "Sort" menu: days in stage (the default, longest first; it preserves the service's "who is stuck" order), name A–Z, or stage order.
- **List view:** one row per active lead:
  - Avatar (`candidate.image`, falling back to initials).
  - Name (linked to the lead), location · years.
  - Headline · languages.
  - The stage indicator.
  - "N days in stage".
  - The existing `MoveLeadMenu` at the end of the row, so List keeps every mutation.
- **Board view:** today's columns and cards with kit styling:
  - Each column header shows the stage name, the stage indicator and the count of visible cards.
  - Cards add the avatar.
  - Columns still scroll sideways and never wrap. There is no drag-and-drop; the card menu stays.
- **Empty states:**
  - No active leads: List shows the kit empty state, "No active leads", with a "Find candidates" action while the pipeline is Open. Board shows every column with "No leads".
  - Filters match nothing, in either view: "No leads match these filters" with "Clear filters".
- **Stage indicator:** position-based, not by stage kind. Props `stageName`, `stageIndex`, `stageCount`; pips fill up to the stage's position in the pipeline's own stage order, no `PIPELINE_STAGE_KIND_PROGRESS`. This is why the default ladder's two `Call` stages ("Intro call" and "Final call") get different fills instead of the same pips, and why a reordered pipeline still draws pips in order. Custom stages render the same way as any other.
- A `loading.tsx` renders the kit skeleton rows.

### Changes
- **UI work:**
  - **View state.** `page.tsx` reads `searchParams` and passes `view`, `stage`, `language`, `q` and `sort` down to `PipelineBoardPanel`.
    - A new TS enum `PipelineLeadsView { List = "list", Board = "board" }` and a sort enum `PipelineLeadSort` go in `src/lib/enums/pipelines.ts`. These are UI-only enums, not database enums, and are distinct from the route-segment `PipelineView`.
    - Toggling view, filters or sort calls `router.replace` with updated search params, so reloads and shared links keep them without adding history entries.
    - There is no persistence backend.
  - **Shared lead state.** `PipelineBoard` becomes `PipelineLeads`, a client component that owns `stages`, `busyLeadId`, `errorMessage`, `handleMove` and `handleSetStatus` (today's logic, unchanged apart from the days reset below). It renders a `PipelineFilterBar` (built from the kit's `FilterBar`, parsed with `parse-filter-query.ts`) and either `PipelineLeadList` or the board's `StageColumn`s. Both views read the same state, so switching views mid-mutation shows a consistent result.
  - **Filtering and sorting.**
    - `stage=` matches a stage's name or its `PIPELINE_STAGE_KIND_LABELS` label, case-insensitively.
    - `lang=` matches `BoardLead.languages`. These are the top `SEARCH_CANDIDATE_CARD_LANGUAGE_LIMIT` languages only, and the Language menu offers the union of those arrays.
    - List sort runs on a flattened copy. The state array is never mutated.
  - **Optimistic move:**
    - The lead moves to the target stage in state, and its `daysInStage` becomes 0, matching `lead-header.tsx`.
    - In List, the row's stage indicator and day count change in place and the row re-sorts under the active sort. If it no longer matches the stage filter, it leaves the list. In Board, the card moves to the end of the target column, as today.
    - In both views the row or card is dimmed with its menu disabled while the action runs.
    - On failure, state rolls back to the snapshot and an `AlertBanner` above the view shows the error. On success, `router.refresh()` runs.
  - **Optimistic status change** (hired, rejected, withdrawn): the lead is removed from state in both views, and the "N Active" count and column counts drop at once. On failure, it rolls back with the alert. On success, the view refreshes and the lead appears under Closed.
  - **Removed:** the old "All pipelines" back link and the "Closed" and "Settings" buttons, replaced by the breadcrumb, the Closed toggle and "Pipeline settings".
- **Later:**
  - A count on the "Closed" toggle needs `loadClosedLeads` on this page.
  - The storyboard's existing Later items stand: row source, owner, assessment status, score, last update, "opened by", and adding a lead here.

### Bugs closed
none

### QA
Setup: a workspace member. Data:
- an open pipeline on the default stages plus one added custom stage, with about eight active leads spread across stages, several days in stage, and mixed languages
- one lead with no headline
- one lead whose candidate has a GitHub image, and one without
- a closed pipeline
- a pipeline with no leads

1. [ ] Open the pipeline with no `?view` → List view; the toggle shows List as pressed.
2. [ ] Click Board → the URL gains `view=board` without a new history entry, and the columns render. Reload → still Board. Visit `?view=bogus` → List.
3. [ ] Header → name, a green Open label, description, created date, active and stage counts that match the data. "Pipeline settings" opens settings, and "Find candidates" opens `/search`.
4. [ ] The closed pipeline → a purple Closed label, and "Find candidates" is absent.
5. [ ] List rows → avatar image or initials, a name link to the lead, location · years, headline · languages (no headline shows no gap), the stage indicator and days in stage. The default sort is days in stage, longest first.
6. [ ] Stage indicator → pip count equals the stage count and filled pips match the stage's position. Both "Intro call" and "Final call" show different fills, and the custom stage renders with its name.
7. [ ] Sort by name → A–Z. Sort by stage order → stage order, then longest-waiting within each stage. Switch to Board → columns keep the service order, and the sort menu is hidden.
8. [ ] Type `stage=take-home` → only those leads. `stage=call` → leads in both call stages (kind match). `lang=go,rust` → leads with either language. A bare name fragment → matching names. The Stage and Language menus reflect and edit the same filters. Reload → the filters persist from the URL.
9. [ ] Filters that match nothing → "No leads match these filters" in both views. "Clear filters" resets them and the URL.
10. [ ] Board: a filter that matches leads in some stages but none in another → the empty column still renders with "No leads" while the other columns keep their matching cards.
11. [ ] List: move a lead via its row menu → the stage indicator updates and days show 0 immediately, while the menu is disabled and the row dimmed. After the refresh, the lead page timeline shows the move.
12. [ ] List: with a stage filter on, move a lead to a non-matching stage → the row leaves the filtered list.
13. [ ] Board: move a card via its menu → the card moves to the end of the target column immediately and the column counts update.
14. [ ] Either view: move a lead that was closed in another tab → it rolls back to its original place with an `AlertBanner` showing the service error.
15. [ ] Either view: "Mark rejected" → the lead disappears and "N Active" drops. Open Closed → it is listed as Rejected. Repeat with Hired and Withdrawn.
16. [ ] Status change failure → the lead reappears with the alert.
17. [ ] Switch List/Board while a move is in flight → both views show the same pending position, and the result reconciles.
18. [ ] Click "Closed" in the box header → `/closed`.
19. [ ] The pipeline with no leads → List shows "No active leads" with "Find candidates". Board shows every column with "No leads".
20. [ ] Board at a narrow width → columns scroll sideways and do not wrap. Every move and status change is reachable by keyboard alone through the menu.
21. [ ] An unknown pipeline id, and a pipeline id from another workspace → both 404.
22. [ ] Throttle the network → the skeleton shows while loading.
23. [ ] Both themes checked; keyboard focus visible on every control; no console errors.

---

## `/org/[orgSlug]/pipelines/[pipelineId]/closed` — Closed leads

### Today
`ClosedLeadsPanel` is a server component. It calls `requireWorkspace` and `loadClosedLeads` (most recently updated first), mapping `PipelineNotFoundError` to a 404. It filters by `?status=`, which must be a terminal status; an unknown value falls back to All. Status badge links act as real navigation filters. Each row shows the name (linked to the lead), "was in <stage or a removed stage> · <closed date>", a status badge and `ReopenLeadButton`. That button calls `setWorkspaceLeadStatus({ status: Active })`, hides itself on success and refreshes. **If the reopen fails, the button just reappears and no error is shown.** With a filter selected and no matches, the page still says "Nobody has been closed out of this pipeline yet."

Key files: `closed/page.tsx`, `closed/components/closed-leads-panel.tsx`, `closed/components/reopen-lead-button.tsx`, `src/server/services/leads/load-closed-leads.ts`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireWorkspace` | RSC read | `src/server/organizations.ts` | kept |
| `loadClosedLeads` | RSC read | `src/server/services/leads/load-closed-leads.ts` | kept |
| `notFound()` on `PipelineNotFoundError` | redirect | `closed-leads-panel.tsx` | kept |
| `setWorkspaceLeadStatus` (reopen) | server action | `src/app/org/[orgSlug]/actions.ts` | kept |

### Target
Kit patterns: the kit's closed-leads empty state is this page.
- **Breadcrumb:** workspace / Pipelines / Pipeline / Closed. `loadClosedLeads` returns only `ClosedLead[]`, with no pipeline name, and this page does not call `listPipelines` to get one (see Later). The crumb reads the literal word "Pipeline" in place of the name.
- **One box.** Its header holds segmented filter links: "All N", "Hired N", "Rejected N", "Withdrawn N", with counts computed from the loaded list and the selection still in `?status=`.
- **Rows:** avatar, name link, "was in <stage>" (or "a removed stage"), closed date, status label (purple Hired, red Rejected, gray Withdrawn), and a "Reopen" button.
- **Empty states:**
  - No closed leads: kit empty state, "No closed leads yet", with "Leads land here once they're hired, rejected, or withdraw." and a "View active leads" link to the board.
  - A filter with no matches: "No <status> leads in this pipeline."

### Changes
- **UI work:**
  - Restyle into a kit box, with filter counts derived from `leads`.
  - `ReopenLeadButton` keeps hide-on-pending. On failure it shows an inline error beside the row ("Could not reopen: <message>") instead of silently reappearing. Closes UI-016.
  - The empty copy now distinguishes an empty list from an empty filter. Closes UI-017.
  - The back link is replaced by the breadcrumb.
- **Later:**
  - The pipeline name in the breadcrumb, instead of the literal "Pipeline": `loadClosedLeads` returns only `ClosedLead[]`. Showing the name needs a `listPipelines` call added to this page, a read addition outside the scope rule.
  - An "N Active" count here needs the board read.

### Bugs closed
UI-016, UI-017.

### QA
Setup: a workspace member. Data: one pipeline with closed leads of every terminal status, including one whose stage has since been deleted; a second pipeline with none.

1. [ ] `/closed` → "All" selected. The counts per status match the rows, and rows are most recently updated first.
2. [ ] Click "Rejected" → the URL gains `?status=rejected` and only rejected leads show. Reload → the filter persists. Visit `?status=active` or `?status=bogus` → All.
3. [ ] Rows → a name link opens the lead. A lead whose `stageName` is null (if the data has one) shows "was in a removed stage". Closed dates are right, and the status label colours follow the colour rule.
4. [ ] Reopen → the button disappears at once, the row leaves the list after the refresh, and the lead is back on the board in its stage.
5. [ ] Force a reopen failure (for example, remove the tester from the workspace in another tab, then click Reopen) → the button returns with an inline error message.
6. [ ] A filter with no matches → "No <status> leads in this pipeline."
7. [ ] The pipeline with no closed leads → the "No closed leads yet" empty state. "View active leads" opens the board.
8. [ ] Breadcrumb → the pipeline crumb reads "Pipeline" and opens the board.
9. [ ] An unknown or other-workspace pipeline id → 404.
10. [ ] Both themes checked; keyboard focus visible on every control; no console errors.

---

## `/org/[orgSlug]/pipelines/[pipelineId]/settings` — Pipeline settings

### Today
`PipelineSettingsPanel` is a server component. It calls `requireWorkspace` and `loadPipelineSettings` (404 on `PipelineNotFoundError`), then renders two client forms:
- **`PipelineDetailsForm`:** name, description and an Open switch. It saves through `updateWorkspacePipeline`.
- **`StageEditor`:** a whole-list stage editor. Each row has a name, a kind select, move up, move down and delete. There is an "Add stage" button (disabled at `PIPELINE_STAGE_MAX_COUNT`) and a "Save stages" button that calls `saveWorkspacePipelineStages`.
  - Deleting a stage that still holds leads (of any status) adds a reassignment row. Save stays disabled until every such row has a target and every stage has a name.
  - Stages added in the same edit cannot be reassignment targets.

**Any member can use this page.** Neither the UI nor `updatePipeline` or `updatePipelineStages` checks roles. That is today's behaviour and is kept.

Key files: `settings/components/pipeline-settings-panel.tsx`, `pipeline-details-form.tsx`, `stage-editor.tsx`, `src/server/services/pipelines/load-pipeline-settings.ts`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireWorkspace` | RSC read | `src/server/organizations.ts` | kept |
| `loadPipelineSettings` | RSC read | `src/server/services/pipelines/load-pipeline-settings.ts` | kept |
| `notFound()` on `PipelineNotFoundError` | redirect | `pipeline-settings-panel.tsx` | kept |
| `updateWorkspacePipeline` → `updatePipeline` | server action | `src/app/org/[orgSlug]/actions.ts` | kept |
| `saveWorkspacePipelineStages` → `updatePipelineStages` | server action | `src/app/org/[orgSlug]/actions.ts` | kept |

### Target
Kit patterns, like a GitHub settings page.
- **Breadcrumb:** workspace / Pipelines / <name> / Settings.
- **"Details" box:** name, description, and a status row. The row keeps the switch, labelled "Open", with today's explanation, and shows the current status label next to it. The box footer holds "Save details".
- **"Stages" box:**
  - A bordered row list. Each row has its order number, the name input, the kind select, icon buttons for up, down and delete (with tooltips carrying today's aria-labels), and a muted "N leads" when the stage has any.
  - Reassignment rows render inside a kit amber banner at the top of the box: "Move <stage>'s N leads to [select]".
  - The box footer holds "Add stage" (outline) and "Save stages" (primary).
- Save errors render as `AlertBanner`s inside their box.

### Changes
- **UI work:** restyle both forms into kit boxes, add the per-row lead count (`PipelineSettingsStage.leadCount` is already loaded), and replace the back link with the breadcrumb. Validation, reassignment gating and action payloads are unchanged.
- **Later:** none.

### Bugs closed
none

### QA
Setup: a member account (not a manager). Data: a pipeline on the default stages, with leads in "Intro call" (one active, one rejected) and none in "Offer".

1. [ ] As a member, open settings → the page loads, and both forms are usable with no role gate.
2. [ ] Details: change the name and description, then "Save details" → "Saving…", then the breadcrumb and the board header show the new name. An empty name disables save.
3. [ ] Details: switch Open off and save → the status label shows Closed. Search's shortlist menu no longer lists this pipeline, and the board shows the Closed label. Switch it back on → the pipeline is offered again.
4. [ ] Details save failure → an `AlertBanner` inside the Details box.
5. [ ] Stages: rename a stage and save → the board column is renamed.
6. [ ] Change a stage's kind and save → the board column's kind badge changes.
7. [ ] Move a stage up or down → the rows reorder. Up is disabled on the first row and down on the last. Save → the board column order matches, and so does the stage indicator.
8. [ ] "Add stage" → a blank Custom row. Save is disabled until it is named. Save → the new column appears on the board. At the maximum count, "Add stage" is disabled.
9. [ ] Delete "Offer" (no leads) → it is removed without a reassignment row.
10. [ ] Delete "Intro call" → the amber banner asks where its 2 leads go, and Save stays disabled. The select lists only existing stages, excluding any row added in this edit. Choose a target and save → both leads (the rejected one included) are in the target stage.
11. [ ] Stage save failure → an `AlertBanner` in the Stages box, and the edits stay on screen.
12. [ ] "N leads" labels → match the data across all statuses.
13. [ ] An unknown or other-workspace pipeline id → 404.
14. [ ] Both themes checked; keyboard focus visible on every control (selects, icon buttons, switch); no console errors.

---

## `/org/[orgSlug]/leads/[leadId]` — Lead

### Today
`LeadDetailPanel` is a server component. It calls `requireWorkspace`, then `loadLeadDetail` (404 on `LeadNotFoundError`), then `listLeadAssessments` and, for managers only, `listBriefs` filtered to active. It renders:
- **`LeadHeader`** (client). A back link to the pipeline, then the name, status badge and "in <stage> · N days · <owner or Unassigned>". It has a `MoveLeadMenu` with optimistic move and status changes, rollback, and an alert. `lead.source` is loaded but never rendered (UI-013).
- **`LeadProfilePanel`.** A withdrawn-from-search banner, a facts line, "Verified claims" (all verdicts with detail), "Repositories" and "Cited evidence".
- **A "Schedule a call" card**: `CallForm` in create mode, always visible. It shows the local time-zone hint, the participant picker, and a saved-link select or a paste-a-link switch with a booking-link note.
- **An "Assessments" card.** For managers only, `IssueAssessmentForm`: a dialog with a brief select and an optional due date, or "Publish a brief…" when no brief is active. Then `AssessmentCard`s linking to assessment pages.
- **A "Timeline" card.** `LeadTimeline` shows `buildLeadTimeline` entries newest first: created, stage changed and status changed as text, and calls as `CallCard`s. A call card has Join (while upcoming), a status badge, the summary, and for scheduled calls "Close it out" (`CompleteCallForm`: outcome, summary, optional stage move), "Reschedule" (`CallForm` in edit mode) and "Call off" (confirmation dialog, then `closeLeadCall`).
- **A "Notes" card.** `LeadNotes` is fully optimistic: add with a temporary id swapped for the saved row, edit and delete of your own notes only (delete behind a dialog), and rollback with an alert on failure.

Key files: `leads/[leadId]/components/*.tsx`, `src/server/services/leads/load-lead-detail.ts`, `src/lib/helpers/leads/build-lead-timeline.ts`, `src/lib/types/leads.ts`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireWorkspace` | RSC read | `src/server/organizations.ts` | kept |
| `loadLeadDetail` | RSC read | `src/server/services/leads/load-lead-detail.ts` | kept |
| `notFound()` on `LeadNotFoundError` | redirect | `lead-detail-panel.tsx` | kept |
| `listLeadAssessments` | RSC read | `src/server/services/assessments/list-lead-assessments.ts` | kept; also feeds the timeline |
| `listBriefs` (managers only, filtered to `Active`) | RSC read | `src/server/services/assessment-briefs/list-briefs.ts` | kept |
| `moveWorkspaceLead` | server action | `src/app/org/[orgSlug]/actions.ts` | kept (header "Move stage") |
| `setWorkspaceLeadStatus` | server action | `src/app/org/[orgSlug]/actions.ts` | kept (header menu, "Reject", "Reopen") |
| `scheduleLeadCall` | server action | `src/app/org/[orgSlug]/actions.ts` | kept (moved into a dialog) |
| `rescheduleLeadCall` | server action | `src/app/org/[orgSlug]/actions.ts` | kept (call entry) |
| `completeLeadCall` | server action | `src/app/org/[orgSlug]/actions.ts` | kept (call entry) |
| `closeLeadCall` | server action | `src/app/org/[orgSlug]/actions.ts` | kept (call entry) |
| `issueLeadAssessment` | server action | `src/app/org/[orgSlug]/actions.ts` | kept (sidebar, managers only) |
| `addWorkspaceLeadNote` | server action | `src/app/org/[orgSlug]/actions.ts` | kept (timeline composer) |
| `editWorkspaceLeadNote` | server action | `src/app/org/[orgSlug]/actions.ts` | kept (timeline note) |
| `removeWorkspaceLeadNote` | server action | `src/app/org/[orgSlug]/actions.ts` | kept (timeline note) |
| Call "Join" `meetingUrl` | external link | `CallView.meetingUrl` | kept |
| Repository and cited-evidence URLs | external link | `LeadDetail.repositories`, `citedEvidence` | kept |

### Target
`storyboard.html#lead`.
- **Breadcrumb:** workspace / <pipeline name> (links to the board) / <candidate name>.
- **Header:**
  - Avatar (`candidate.image`, falling back to initials), name, and a facts line (`buildCandidateFacts`: headline · location · years).
  - Actions:
    - "Schedule call" opens `CallForm` in a dialog.
    - "Move stage" is today's `MoveLeadMenu` content as a labelled dropdown: stage radio group, then "Mark hired" and "Mark withdrawn" while Active, or "Reopen" while closed.
    - "Reject" is a danger button, shown only while Active. It calls the same status handler with `LeadStatus.Rejected`, so it is a shortcut to an item that stays in the menu.
  - Below the actions: a solid status pill (green Active, purple Hired, red Rejected, gray Withdrawn), then "In <pipeline> · <stage> for N days · added <createdAt>".
  - The optimistic alert renders under the header.
- **Main column:**
  1. **Profile box** (the issue body): the withdrawn-from-search banner when `!candidate.isSearchable`, all verdicts with detail (`CandidateDetailVerdicts`, unchanged — each verdict stays the neutral `CandidateVerdictBadge`: gray, filled only when checkable, no icons, no green/red), and cited evidence links. Empty sections are hidden, as today.
  2. **Merged timeline:** see below.
  3. **Composer** at the bottom: avatar, "Add a note", "Visible to <workspace> members only", a textarea capped at `LEAD_NOTE_MAX_CHARACTERS`, "Notes can be edited or deleted later", and an "Add note" button disabled while empty.
- **Sidebar**, one section each:
  - **Stage:** the stage indicator.
  - **Owner:** `ownerName` with an initials avatar, or "Unassigned".
  - **Source:** `LEAD_SOURCE_LABELS[lead.source]` with an icon (magnifying glass for Search, hand for Manual). Closes UI-013.
  - **Assessments:** each `listLeadAssessments` row as brief title (linking to the assessment page), status label (with the amber overdue treatment when `isOverdue`) and "Due <date>". "No assessments issued to this lead yet." when there are none. Managers also get the "Issue assessment" dialog trigger, or the "Publish a brief…" copy when no brief is active.
  - **Next call:** the earliest call entry with `isUpcoming`, shown as kind, local date and time, and length. "No upcoming call" when there is none.
  - **Verified claims:** distinct subject-and-verdict chips, the same neutral `CandidateVerdictBadge` and the same dedupe as the search face.
  - **Repositories:** `nameWithOwner` links.

**Timeline merge and sort (UI only).** A new client component, `LeadActivity`, built from the kit's `Timeline`, `TimelineEvent` and `TimelineComment`, takes four already-loaded sources and builds one list of display items.

| Source | Loaded by | Item | Sort time | Actor shown |
|---|---|---|---|---|
| Created, stage changed and status changed entries | `LeadDetail.timeline` (transition entries) | event line: "added to X", "moved from X to **Y**", "marked hired" or "reopened"; deleted stages read "a removed stage" | `occurredAt` (`movedAt`) | `actorName`, or "Someone no longer in the workspace" |
| Calls | `LeadDetail.timeline` (call entries) | call card, restyled `CallCard` with all its controls | `occurredAt` (the call's `scheduledAt`) | "scheduled by <scheduledByName>" |
| Notes | `LeadDetail.notes`, held in client state | comment box with author, date, "edited" when `updatedAt > createdAt`, and Edit and Delete for the author | `createdAt` | "You", `authorName`, or the removed-member fallback; avatar looked up by `authorUserId` in `LeadDetail.members` |
| Assessment milestones | `listLeadAssessments` → `milestones` | one event line per non-null milestone: invited to **<brief>** (plus "due <date>" if `dueAt`), accepted, started, submitted (with a "Review it" link to the assessment page), completed, and, when status is Declined, Expired or Cancelled, a line naming that outcome at `closedAt` | each milestone's timestamp | the candidate's name for accepted, started, submitted and declined; none for the rest |

- **Sort order:** ascending by sort time (oldest first, as on a GitHub issue). Ties break by a fixed source order (transition, assessment milestone, call, note) and then by id, so the order is stable across renders.
- **Upcoming calls:** they have future sort times, so they fall at the end of the list, directly above the composer, where the next conversation belongs. The sidebar's "Next call" repeats the earliest one.
- **Optimistic notes:** they live in the same client state as today's `LeadNotes` and are merged on every render. A note added now sorts to the bottom immediately, and its temporary id is swapped for the saved row.
- **Where the logic lives:** the merge and sort move into a helper, `src/lib/helpers/leads/merge-lead-activity.ts`, with a named item union type in `src/lib/types/leads.ts`. `buildLeadTimeline` on the server is unchanged.

### Changes
- **UI work:**
  - **Page layout.** `LeadDetailPanel` keeps its reads and lays out a header, a main column and a sidebar. `LeadHeader` gains the avatar, the facts line, the action group and the status pill.
    - "Move stage" becomes a labelled button trigger for `MoveLeadMenu`'s content. The icon-only `DotsThree` trigger stays for board cards and list rows. Give `MoveLeadMenu` a discriminated `trigger` prop (`Icon` or `Labelled`).
    - "Reject" and "Reopen" reuse `handleSetStatus`, which is optimistic with rollback.
  - **Scheduling in a dialog.** `CallForm` create mode moves into a shadcn `Dialog`. Create mode gains `onClose`, typed through the discriminated props, and closes the dialog on success instead of only clearing the time. Edit mode stays inline in the call card.
  - **Timeline.** `LeadTimeline` and `LeadNotes` are replaced by `LeadActivity`, built from the kit's `Timeline`/`TimelineEvent` (transitions and assessment milestones) and `TimelineComment` (notes and their composer). It holds the notes state and handlers from `LeadNotes` unchanged (add, edit, delete with its dialog, rollback) and renders `CallCard` for call items. `NoteRow` and `DeleteNoteDialog` move with it.
  - **Sidebar.** `LeadProfilePanel` splits into `LeadProfileBody` (main column) and `LeadMetaSidebar` sections, `LeadMetaSidebar` built from the kit's `MetadataSidebar`/`MetadataSection`. `AssessmentCard` becomes a compact sidebar row. `IssueAssessmentForm` moves into the Assessments section unchanged.
  - **Permissions,** as today:
    - Only managers see Issue assessment, and `issueAssessment` also enforces `ORGANIZATION_MANAGER_ROLES`.
    - Only a note's author sees Edit and Delete, and `updateLeadNote` and `deleteLeadNote` throw `LeadNoteNotAuthorError` for anyone else.
    - Moves, status changes and all call actions are open to every member.
- **Later:**
  - The date a call was *scheduled on* (booked): `CallView` has no `createdAt`, so a call can only be placed at its scheduled time, not at the time it was booked.
  - Who issued an assessment: `AssessmentSummary` has no issuer.
  - An owner avatar or assigning an owner: only `ownerName` is loaded, and there is no assign action.
  - The storyboard's existing Later items stand: PR, commit and CI events, a score with percentile, the GitHub link, the originating search.

### Bugs closed
UI-013

### QA
Setup:
- **Accounts:** a manager (owner or admin) and a member in the same workspace, plus a third member who leaves the workspace after writing a note.
- **The lead:** source Search, no owner, created, moved twice, and reopened once.
- **Its calls:** one upcoming, one scheduled in the past, one completed with a summary, one cancelled, one no-show.
- **Its notes:** notes by the manager, by the member, and by the departed member.
- **Its assessments:** one invited with a due date, one submitted, one declined, and one overdue.
- **Workspace:** at least one active brief, and saved call links including a booking-link kind. Separately, a workspace with no saved links and no active briefs.
- **Other data:** a candidate who withdrew from search, and one lead in a stage that was later deleted.

1. [ ] Header → avatar image or initials, name, facts line, a green Active pill, "In <pipeline> · <stage> for N days · added <date>". The breadcrumb pipeline crumb opens the board.
2. [ ] "Move stage" → the menu lists every stage with the current one selected, then Mark hired and Mark withdrawn. Pick another stage → the stage, sidebar indicator and "0 days" update immediately and the control disables while pending. After the refresh a "moved from … to …" line appears in the timeline.
3. [ ] Move when the lead was closed in another tab → rolls back with an `AlertBanner`.
4. [ ] "Reject" → the pill turns red Rejected immediately, Reject hides, and the menu shows only stages plus "Reopen". The timeline gains "marked rejected". The lead is gone from the board and listed under Closed.
5. [ ] "Reopen" → the pill returns to Active and Reject returns.
6. [ ] Mark hired and Mark withdrawn from the menu → purple and gray pills respectively, each with a timeline line.
7. [ ] Status change failure → the pill rolls back with the alert.
8. [ ] "Schedule call" → the dialog opens.
   - Fields: kind (default Intro), length (default duration), start with an "In <time zone>" hint, "Who is on it" reading "You", and the default saved link preselected.
   - Tick two members → the label reads "You and 2 others".
   - Choose the booking-link saved link → the booking note shows.
   - Toggle "Paste a one-off link" → a URL field.
   - Submit stays disabled until a time and a link are set.
   - Submit → the dialog closes, the call appears at its time in the timeline, "Next call" updates, and the candidate sees it on `/dashboard/calls`.
9. [ ] Schedule failure (for example, remove the tester from the workspace in another tab, then submit) → an alert inside the dialog, and the dialog stays open.
10. [ ] In the workspace with no saved links → the dialog shows only the paste field, with no toggle.
11. [ ] Upcoming call entry → kind, Scheduled label, local date and time · length · participants, a Join link (new tab), and "Close it out", "Reschedule" and "Call off".
12. [ ] A call with no participants → shows "Nobody from the workspace".
13. [ ] "Close it out" → an outcome select (Completed, No-show), a summary, and an "And move them to" switch that reveals a stage select. Save with a move → the call shows Completed with its summary, the lead's stage changes, and the controls are gone. "Cancel" closes the form without saving.
14. [ ] "Reschedule" → an inline edit form prefilled with kind, time, length, participants and the existing URL (paste mode). Save → the new time shows and the timeline re-sorts. Cancel → closes.
15. [ ] Reschedule or close-out failure → an `AlertBanner`.
16. [ ] "Call off" → the dialog says it stays on the timeline and nobody is told. "Keep it" → nothing changes. "Cancel the call" → the Cancelled label shows, the controls are gone, and "Next call" moves to the next upcoming call or "No upcoming call".
17. [ ] Call-off failure → an alert on the card.
18. [ ] The past scheduled call → no Join link, but all three actions are still present.
19. [ ] Completed, cancelled and no-show calls → labels coloured per the rule (purple, gray, red), with no actions.
20. [ ] As a manager, click "Issue assessment" in the sidebar → the dialog opens with a brief select and an optional due date. Submit is disabled with no brief. Submit → "Issuing…", then an Invited row in the sidebar and an "invited to <brief>" line in the timeline.
21. [ ] Issue failure → an alert in the dialog.
22. [ ] As a manager in the workspace with no active briefs → "Publish a brief to issue an assessment to this lead."
23. [ ] As a member → no Issue button and no brief copy, but the assessments list is visible.
24. [ ] Assessments → the submitted assessment's timeline shows invited, accepted, started and submitted lines, with "Review it" opening the assessment page. The declined one shows "declined". The overdue one has the amber overdue treatment in the sidebar. Sidebar rows link to the assessment pages and show due dates.
25. [ ] Timeline order → oldest first across transitions, milestones, calls and notes. Items sharing a timestamp keep a stable order across reloads. The upcoming call sits last, above the composer. The deleted-stage move reads "a removed stage".
26. [ ] Add a note → it appears at the bottom immediately as "You" and the composer clears. Reload → it persists with your name. The "Add note" button is disabled while the textarea is empty. Input stops at 4000 characters.
27. [ ] Add note failure (for example, remove the tester from the workspace in another tab) → the note disappears, the draft is restored, and an alert shows.
28. [ ] Edit your own note → an inline textarea. Save is disabled while empty. Save → the new body shows, marked "edited". Cancel → unchanged.
29. [ ] Edit failure → the body rolls back with an alert.
30. [ ] Delete your own note → the dialog opens. Cancel → kept. Delete → removed at once.
31. [ ] Delete failure → the note is restored with an alert.
32. [ ] As the member, view the manager's note → no Edit or Delete. The departed member's note reads "Someone no longer in the workspace" with no avatar image.
33. [ ] Sidebar → the stage indicator matches the stage, Owner reads "Unassigned", Source reads "Search", Verified claims shows distinct chips, gray with no icons and no green or red, and Repositories links open GitHub.
34. [ ] Profile body → all verdicts with detail and cited evidence links, each the same neutral verdict badge as the sidebar and search. For the withdrawn candidate, the "withdrawn from search" banner shows.
35. [ ] An unknown lead id, and a lead from another workspace → both 404.
36. [ ] Throttle the network → the skeleton shows while loading.
37. [ ] Both themes checked; keyboard focus visible on every control (menus, dialogs, call actions, note actions, composer); no console errors.
