# 03 — Candidate pages

This doc moves every page under `/dashboard` onto the kit: the profile, GitHub, resume, resume revision, the assessments list and detail, the workbench chrome, and calls. It follows storyboard frames `#profile` and `#assessment`. Pages with no frame use the kit patterns. It draws on `trace/02-candidate.md`, and every claim here was checked against the source. It assumes the tokens, kit and shared sidebar shell slices have landed.

## Slices

| # | Branch | Scope | Depends on |
|---|---|---|---|
| 1 | `ui-candidate-lists` | `/dashboard/assessments` and `/dashboard/calls` as list boxes, consuming the kit's `ASSESSMENT_STATUS_TONES` for the candidate audience (01-foundation.md) — no local tone map. | `ui-kit`, `ui-shell` |
| 2 | `ui-candidate-profile` | `/dashboard`: avatar, identity column, profile strength showing search-visibility state and a "Turn on search visibility" button (ruling 1), stats, top repositories, assessments box. Also the new `(shell)/loading.tsx` skeleton. | `ui-candidate-lists` |
| 3 | `ui-candidate-github-resume` | `/dashboard/github` and `/dashboard/resume`. | `ui-kit`, `ui-shell`, `ui-auth-form` (02) |
| 4 | `ui-candidate-resume-revise` | `/dashboard/resume/revise`: every phase screen on kit boxes, a dismissible error alert, keyboard-reachable comment cards. | `ui-candidate-github-resume` |
| 5 | `ui-candidate-assessment` | `/dashboard/assessments/[assessmentId]`: issue-style layout, status stepper, due banner, copy-repository button. | `ui-candidate-lists`, `ui-assessment-evidence` (05) |
| 6 | `ui-workbench-chrome` | Status screens and rail/tab/pane surfaces on tokens. No behaviour change. | `ui-kit`, `ui-shell`, `ui-workbench-header` (01) |

## Decisions needed

Candidate status colours, the search-visibility control's location, assessment metric placement, and ownership of the shared assessment components are settled by the cross-doc rulings (see the foundation doc's Decisions and Status labels sections); they are not repeated here as open questions. The `/dashboard/assessments/[assessmentId]` section below builds its "Your activity" box and Repository metrics straight from `storyboard.html#assessment`.

- **What the due banner says about freezing.** No freeze-at-due-date job exists: `INNGEST_EVENT_ASSESSMENT_FREEZE` is sent only by `submit-assessment.ts` and `cancel-assessment.ts`. `isAssessmentOverdue` is display only, and nothing ever writes `AssessmentStatus.Expired`. *Proposal:* the banner shows the due time in the browser's zone and how long is left, and states the consequence that is real: "Submitting freezes the repository, so push your final work first." The overdue banner says the deadline has passed and makes no claim about a freeze. The deadline freeze goes under Later.
- **Experience, skills and education on the profile.** The `#profile` frame drops these three sections. They render today, and their data is already loaded for the strength box. *Proposal:* keep them as three boxes below Assessments in the right column. `/dashboard` is the only page that shows the parsed resume as data.
- **Avatar for accounts that did not sign up with GitHub.** See the `/dashboard` Today notes: `user.image` is empty for email-first accounts even after they link GitHub. *Proposal:* show initials for those accounts, as approved. Do not build `github.com/{login}.png` from the loaded login, because that is an unapproved external image source. Put "write the image on link" under Later.

---

## `/dashboard` — Profile

### Today
`ProfileView` stacks a header card (name, email, headline, location, years, inline edit) and a five-step "Profile strength" card that hides once complete. Below them, a masonry of Experience, Skills, GitHub and Education cards. The page is fully server-rendered. `ProfileHeader` is a client component, used only for its optimistic edit form.

**Avatar.** `ProfileView` already calls `requireUser()`. That returns the Better Auth session user, and `image` is a core user field on it (`user.image`, `src/server/db/schema.ts`). No cookie cache is configured, so the value is read fresh. The avatar needs no new query or service change. Better Auth fills `image` only when the account is **created** by GitHub sign-in: the GitHub provider maps `avatar_url` to `image`, and `createOAuthUser` writes it. `linkSocial` (the "Connect GitHub" button) takes the link branch of `callback.mjs`, which never updates the user. An existing email account signing in with GitHub is linked implicitly without an update too, because `overrideUserInfoOnSignIn` is not set. `candidateProfile.avatarUrl` exists in the schema but nothing writes or reads it.

Key files: `src/app/dashboard/components/profile-view.tsx`, `profile-header.tsx`, `profile-completeness.tsx`, `profile-github-summary.tsx`, `profile-experience.tsx`, `profile-skills.tsx`, `profile-education.tsx`, `src/lib/helpers/candidate-profile/compute-profile-completeness.ts`, `src/app/dashboard/(shell)/loading.tsx`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireUser` (name, email, `image`) | RSC read | `src/server/auth.ts` | kept; now also supplies the avatar |
| `findCandidateProfileDetails` | RSC read | `src/server/services/candidate-profile/find-candidate-profile-details.ts` | kept |
| `findGithubConnection` | RSC read | `src/server/services/github/find-github-connection.ts` | kept; `login` also feeds the handle line |
| `findGithubSummary` | RSC read | `src/server/services/github/find-github-summary.ts` | kept |
| `findProfileResumeSections` | RSC read | `src/server/services/candidate-profile/find-profile-resume-sections.ts` | kept |
| `findProfileSearchability` | RSC read | `src/server/services/candidate-profile/find-profile-searchability.ts` | kept; feeds the strength box's searchable row. The shell layout's separate call for the account menu (`ui-shell`, 01) is unaffected |
| `listCandidateAssessments` | RSC read | `src/server/services/assessments/list-candidate-assessments.ts` | added: existing service composed onto the page, as decided |
| `updateCandidateProfileDetails` | server action | `src/app/dashboard/actions.ts` | kept |
| `updateSearchVisibility` | server action | `src/app/dashboard/actions.ts` | kept; the strength box's "Turn on search visibility" button calls it with `true`, then `router.refresh()` (ruling 1). The bidirectional switch lives in the account menu (`ui-shell`, 01), not here |
| Repository URLs, `github.com/{login}` | external link | `GithubProfileRepository.url`, connection `login` | kept; the profile link is built from the loaded login |

### Target
`storyboard.html#profile`.
- **Left column (identity).** Kit avatar (xl): `user.image`, falling back to initials from `user.name` when the image is null or fails to load. Name, then the GitHub login (`connection.login`) when linked. Headline as the bio line, or the existing "Add a headline…" prompt. A block "Edit profile" button. A meta list with location, years of experience and `github.com/{login}`.
- **Profile strength box**, in the left column. Three checklist rows: GitHub connected ("{repositoryCount} repositories · {candidateCommitCount} commits" once synced), Resume parsed ("{n} roles, {n} skills"), Appear in company search (state text, plus a "Turn on search visibility" button when it is off; the switch itself lives in the account menu, ruling 1). The header shows "{done} of 3". When all three are done, the box collapses to a "Profile complete" header row that still expands to show each row.
- **Right column.** A stats box (repositories, your commits, top languages as tag labels). Then a "Top repositories" two-column grid of repository cards: name link, description, primary language, stars when above 0, "{n} of your commits". Then an Assessments box with "View all" and up to three open assessments: title link, workspace, status label, due date in the browser's zone. Then Experience, Skills and Education boxes (Decision 4).
- **No GitHub summary.** Stats and repositories are replaced by one kit empty state: "Connect GitHub to show the repositories and commits behind your claims", with a button to `/dashboard/github`.

### Changes
- **UI work:**
  - Add the shadcn `avatar` if the kit has not.
  - `ProfileHeader` becomes the identity column. Its edit form keeps its fields (`maxLength 120`, years 0–80), its optimistic close, and its rollback that reopens the editor with the error.
  - `computeProfileCompleteness` drops to three steps (GitHub, resume, searchable) and `tests/unit/candidate-profile/compute-profile-completeness.test.ts` changes to match. The helper is pure `src/lib` code with one caller, not a service.
  - The strength box's third row reads `isSearchable` and shows a "Turn on search visibility" button only when it is off; the button calls `updateSearchVisibility(true)` then `router.refresh()` (ruling 1), with an inline error on failure. No switch or optimistic rollback lives here — the bidirectional toggle and its rollback move into the account menu (`ui-shell`, 01), which also deletes `sidebar-visibility-toggle.tsx`.
  - The assessments box filters `listCandidateAssessments` output in the browser to non-terminal statuses (`ASSESSMENT_TERMINAL_STATUSES`) and takes the first three. The limit is a constant in `src/lib/constants/candidate-profile.ts`. When there are no open assessments but closed ones exist, the box shows "No open assessments" with View all. With no assessments at all, the box is hidden.
  - Language names render without GitHub's per-language colour swatch, because those colours are not tokens.
  - `(shell)/loading.tsx` becomes a two-column kit skeleton.
- **Later:**
  - Avatar for email-first accounts that link GitHub: Better Auth does not write `image` on link, so this needs an auth hook or config change.
  - Bio beyond the headline, extra links, choosing pinned repositories, a contribution graph, live demo links (already in the storyboard notes).

### Bugs closed
None logged. UI-001 and UI-003 belong to the shell and token slices.

### QA
Setup: three candidate accounts. (a) Created with GitHub sign-in, synced, resume parsed, searchable, one in-progress and one completed assessment. (b) Email/password with GitHub linked later, no resume, not searchable. (c) Email/password, nothing connected, no assessments.
1. [ ] (a) Open `/dashboard` → the GitHub avatar, name, login, headline, location and years show; the strength box reads 3 of 3, collapsed to "Profile complete".
2. [ ] (b) → initials avatar and the login shows; strength reads 1 of 3.
3. [ ] Break the avatar URL in DevTools → initials render and the layout does not jump.
4. [ ] (c) → initials, no login line, the headline prompt shows, strength reads 0 of 3, a "Connect GitHub" empty state appears instead of stats and repositories, and the Assessments box is hidden.
5. [ ] Click Edit profile, change all three fields, Save → the form closes at once with the new values; reload → the values persist.
6. [ ] Edit, go offline, Save → the values roll back and the editor reopens with the error alert; Cancel closes it without saving.
7. [ ] Clear every field and save → headline prompt shows, location and years are hidden.
8. [ ] (b) Click "Turn on search visibility" in the strength box → the row updates to show visible and the step turns complete; reload → it persists.
9. [ ] Click it while offline → an inline error shows and the row stays off; the button re-enables.
10. [ ] (a) Expand the collapsed strength box → the searchable row reads visible, with no button. Turn it off from the account menu, then reload `/dashboard` → the box reads 2 of 3 with the "Turn on search visibility" button back.
11. [ ] Stats show repository count, commit count and top languages; a repository with 0 stars shows no star count.
12. [ ] Click a repository name → GitHub opens in a new tab.
13. [ ] (a) Assessments box lists only the in-progress assessment with its label and local due date; its title opens the detail page; View all opens `/dashboard/assessments`.
14. [ ] Experience, Skills and Education boxes show their rows, or their existing empty copy on (c).
15. [ ] The switch itself lives only in the account menu, not the sidebar footer or the strength box (verified in `ui-shell`'s QA, 01); the strength box here shows state and the turn-on button only.
16. [ ] Throttle the network and navigate between candidate pages → the new skeleton shows.
17. [ ] Narrow the viewport to 375px → the columns stack, identity first.
18. [ ] Both themes checked; keyboard focus visible on every control; no console errors.

---

## `/dashboard/github` — GitHub

### Today
`GithubPanel` reads the connection and hands `GithubLinkCard` the OAuth `?error=` copy from `resolveOAuthErrorMessage`. The card shows a description, a destructive alert for a callback error, and an Account/Sync/Last-synced list when linked. A destructive alert appears when the last sync failed (`lastSyncError` is deliberately hidden). Last comes `GithubAuthButton` in Link mode: Connect or Reconnect.

Key files: `src/app/dashboard/(shell)/github/components/github-panel.tsx`, `github-link-card.tsx`, `src/shared-components/github-auth-button.tsx`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireUser` | RSC read | `src/server/auth.ts` | kept |
| `findGithubConnection` | RSC read | `src/server/services/github/find-github-connection.ts` | kept |
| `authClient.linkSocial` | Better Auth client | `src/shared-components/github-auth-button.tsx` | kept |
| GitHub OAuth round trip back to `/dashboard/github` (with `?error=` on failure) | redirect | Better Auth callback | kept |

### Target
Kit patterns, no frame.
- Page header "GitHub" with a one-line description, then one bordered box headed "Connection".
- **Linked.** Rows for Account (`@login` as an external link to `github.com/{login}`, or "Reading from GitHub…"), Sync (status label: Queued gray, Syncing now green with a live dot, Up to date green, Last sync failed red) and Last synced (browser-zone date via `LocalDateTime`). Reconnect sits in the header row as an outline button.
- **Not linked.** A kit empty state ("Connect GitHub to build evidence from what you shipped") with Connect GitHub as the primary button.
- Callback error and sync failure use the kit's `AlertBanner` (Red tone) above the rows. The button's own inline error stays under the button.

### Changes
- **UI work:** restyle `GithubLinkCard` into the box and empty state. The Last-synced date moves from the ISO slice to `LocalDateTime`. `GithubAuthButton` keeps its modes and spinner; its classes are restyled by `ui-auth-form` (02), which this slice depends on since `/login` and `/signup` share the same component — check its rendering on this page too.
- **Later:** none.

### Bugs closed
None.

### QA
Setup: an email/password candidate without GitHub, a GitHub account not linked to any other user, and a second recruit-me account already linked to that GitHub account.
1. [ ] Unlinked → empty state and Connect GitHub.
2. [ ] Click it → spinner, button disabled, redirect to GitHub.
3. [ ] Authorize → back on `/dashboard/github`, linked rows show; Sync reads Queued or Syncing now, then Up to date after the ingest finishes (reload).
4. [ ] Cancel on GitHub's consent screen → back with `?error=`, the mapped copy shows in the `AlertBanner`.
5. [ ] Visit `/dashboard/github?error=something_unknown` → the fallback copy shows.
6. [ ] Link a GitHub account already linked to the other recruit-me account → the "already linked" error copy shows.
7. [ ] Go offline, click Connect → the inline error shows under the button, and it re-enables.
8. [ ] Set the sync status to failed → the sync-failed alert shows and the button reads Reconnect; Reconnect round-trips.
9. [ ] A linked row with no login yet → "Reading from GitHub…".
10. [ ] Last synced shows the local date, with no hydration warning in the console.
11. [ ] The Account link opens GitHub in a new tab.
12. [ ] `/login` GitHub button still looks and works as before.
13. [ ] Both themes checked; keyboard focus visible on every control; no console errors.

---

## `/dashboard/resume` — Resume

### Today
`ResumePanel` loads the latest resume and the claim verdicts. `ResumeCard` shows file, status, parsed counts and upload date, a parse-failed alert and the "previous resume stays live" note. An upload button drives request-ticket → PUT to storage → confirm → `router.refresh`, with client checks for size and type. `ResumeRevisionCta` appears only once the resume is parsed. `ClaimVerdictsCard` shows a re-checking alert, progress counts, verdict badges, the "Couldn't check" note, verdict rows with citations, and a hidden-count note.

Key files: `src/app/dashboard/(shell)/resume/components/resume-panel.tsx`, `resume-card.tsx`, `resume-revision-cta.tsx`, `claim-verdicts-card.tsx`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireUser` | RSC read | `src/server/auth.ts` | kept |
| `findLatestResume` | RSC read | `src/server/services/resume/find-latest-resume.ts` | kept |
| `findClaimVerdicts` | RSC read | `src/server/services/verification/find-claim-verdicts.ts` | kept |
| `requestResumeUpload` (rate-limited: 5 per hour) | server action | `src/app/dashboard/actions.ts` | kept |
| PUT file to the signed storage URL | API route | Supabase Storage signed upload URL | kept |
| `confirmResumeUpload` | server action | `src/app/dashboard/actions.ts` | kept |
| `github.com/{nameWithOwner}` citations | external link | `claim-verdicts-card.tsx` | kept |

### Target
Kit patterns, no frame.
- Page header "Resume".
- **Resume box.** Header row: file name in mono and the parse status label (Queued gray, Reading document/Parsing green with a live dot, Ready green, Parse failed red), plus Upload/Replace resume as a header action (primary when there is no resume). Rows for parsed counts and upload date. The failure alert, the stale-resume note and upload errors sit inside the box. With no resume, the box body is a kit empty state with the upload button.
- **Improve box.** Shown only when Ready: a one-line pitch and "Analyse & improve" linking to `/dashboard/resume/revise`.
- **Claim verification box.** Header: title plus "{adjudicated} of {verifiable} checked". A summary row of verdict count labels: Corroborated green, Partially corroborated and Unsupported gray, Contradicted red. Then one list row per verdict: label, type · subject · confidence, statement, rationale, citation links, cited commit count, date. The re-checking alert goes at the top. The null state and "No verdicts yet" use the kit's empty-row copy, and the hidden-count note becomes the box footer.

### Changes
- **UI work:** restyle the three cards into boxes, keeping every state. Verdict colours keep the deliberate neutrality (see the comment in `claim-verdicts-card.tsx`): Partially corroborated, Unsupported and Not verifiable are all gray, never amber (candidate-facing Corroborated stays green and Contradicted stays red — ruling 2). Dates move to the browser zone. The hidden `<input type="file">` and its reset stay.
- **Later:** none.

### Bugs closed
None.

### QA
Setup: candidate (a) with no resume; candidate (b) with a parsed resume, verdicts, GitHub linked. Access to the DB to set a parse status to failed.
1. [ ] (a) → empty state with Upload resume (primary); Claim verification shows "checked once a resume has been parsed".
2. [ ] Pick a file over the size limit → the "under N MB" error; pick a `.txt` → "Upload a PDF or Word document."
3. [ ] Pick a valid PDF → button reads Uploading… and is disabled; on finish the page refreshes with status Queued, then Reading document/Parsing, then Ready (reload).
4. [ ] While the new upload parses on (b) → the "previous resume stays live" note shows.
5. [ ] Block the storage host in DevTools, upload → "The upload did not finish. Try again."
6. [ ] Upload six times within an hour → the sixth shows "Too many resume uploads; try again later".
7. [ ] Pick the same file twice in a row → the second pick still fires.
8. [ ] Set the parse status to failed → the failure alert shows, and no raw `parseError` text appears.
9. [ ] The Improve box is shown only at Ready; its button opens the revise page.
10. [ ] (b) right after a new parse, before claims extract → the re-checking alert shows above the kept verdicts.
11. [ ] Verdict summary counts match the rows; the Unsupported note shows when that count is above 0.
12. [ ] A citation link opens the repository on GitHub in a new tab.
13. [ ] With more verdicts than the cap → the "{n} further verdicts" footer shows.
14. [ ] Both themes checked; keyboard focus visible on every control (including the upload button); no console errors.

---

## `/dashboard/resume/revise` — Resume revision

### Today
`RevisePanel` loads the active resume, its sections, the persisted revision, the header and (for PDFs) a signed URL. It seeds the draft and starts in Reviewing when a saved analysis or draft exists, and in Viewing otherwise. With no active resume, it shows "Nothing to revise yet". `RevisionFlow` runs `reduceResumeRevision` through six phases, animated with `motion/react`, and shows one destructive alert for `errorMessage`.

Key files: `src/app/dashboard/(shell)/resume/revise/components/revise-panel.tsx`, `revision-flow.tsx`, `revision-document-frame.tsx`, `revision-analyse-overlay.tsx`, `revision-review-surface.tsx`, `revision-document*.tsx`, `revision-comment-{card,gutter,connector}.tsx`, `revision-structure-panel.tsx`, `revision-*-fields.tsx`, `revision-preview-frame.tsx`, `revision-applied-card.tsx`, `src/lib/helpers/resume-revision/reduce-resume-revision.ts`, `src/shared-components/pdf-document-view.tsx`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireUser` | RSC read | `src/server/auth.ts` | kept |
| `findActiveResume` | RSC read | `src/server/services/resume/find-active-resume.ts` | kept |
| `findResumeExperiences` / `Skills` / `Education` / `Projects` / `Certifications` / `Links` | RSC read | `src/server/services/resume/*` | kept |
| `findResumeRevision` | RSC read | `src/server/services/resume-revision/find-resume-revision.ts` | kept |
| `buildRevisionHeader` | RSC read | `src/server/services/resume-revision/build-revision-header.ts` | kept |
| `createSignedUrl` (PDF resumes) | RSC read | `src/server/storage` | kept |
| `analyseResumeRevision` (rate-limited: 5 per hour) | server action | `src/app/dashboard/actions.ts` | kept |
| `previewResumeRevision` | server action | `src/app/dashboard/actions.ts` | kept |
| `applyResumeRevision` (rate-limited: 3 per hour) | server action | `src/app/dashboard/actions.ts` | kept |
| `refreshResumeDocumentUrl` | server action | `revision-document-frame.tsx` | kept |
| `refreshRevisionPreviewUrl` | server action | `revision-preview-frame.tsx` | kept |
| Signed resume and preview PDFs fetched by pdf.js, worker from `/pdfjs/` | API route | Supabase Storage signed URLs | kept |

`saveResumeRevisionDraft` and `discardResumeRevisionAction` are exported but nothing in the UI calls them today. They stay uncalled.

### Target
Kit patterns, no frame. Page header with the breadcrumb "Resume / Improve". The alert sits above the screen, as today.

| Reducer phase | Screen | Kit components |
|---|---|---|
| no active resume | "Nothing to revise yet" | kit empty state, "Back to resume" outline button |
| `Viewing` | Your resume | box: header with title and two actions ("Analyse" primary, "Edit without analysing" outline); body holds the PDF viewer (max 70vh, scrolls inside) or the DOCX facsimile on `bg-muted` |
| `Analysing` | same box | overlay restyled on tokens, both actions disabled, primary reads "Analysing…" |
| `Reviewing` | review surface | two-column grid unchanged: document plus 280px comment gutter. Each comment card is a small box with a severity label. "Entries and dates" becomes a collapsible box. Sticky action bar: "Preview" primary, plus "Analyse my resume" outline when `analysis` is null |
| `Previewing` (no `previewUrl`) | Preview | box with a page-shaped skeleton and "Rendering your preview…" |
| `Previewing` (ready) | Preview | box with the PDF viewer; "Set as current" primary, "Back to editing" outline |
| `Applying` | same box | spinner on the primary ("Setting as current…"); both buttons disabled |
| `Applied` | Your resume is updated | kit success empty state (check icon), "Back to resume" primary |
| any `errorMessage` | alert above the screen | kit `AlertBanner` (Red tone) with a close button |

### Changes
- **UI work:**
  - Restyle every frame onto boxes and keep each screen key (`PHASE_SCREEN_KEYS`), so the motion transitions and reduced-motion handling are unchanged. The reducer, dispatch kinds and handlers are not edited.
  - The alert's close button dispatches the existing `DismissError` kind. That kind is handled in the reducer but has no dispatcher today.
  - `RevisionCommentCard`'s clickable `div` becomes keyboard reachable (`role="button"`, `tabIndex={0}`, Enter/Space focus it), with the focus ring from the kit. Its inner buttons keep `stopPropagation`.
  - Comment highlight rings keep `ring-primary/50`.
- **Later:** none.

### Bugs closed
None logged. The comment cards not being keyboard reachable is fixed in passing.

### QA
Setup: candidate (a) with no active resume; (b) with a parsed PDF resume and no revision; (c) with a parsed DOCX resume; (d) with a saved draft from an earlier preview. Keep a way to exceed the rate limits (repeat the action) and DevTools offline.
1. [ ] (a) → "Nothing to revise yet"; Back to resume opens `/dashboard/resume`.
2. [ ] (b) → Viewing: PDF pages render and scroll inside the box; (c) → DOCX facsimile with counts.
3. [ ] (b) leave the page open past the signed URL TTL, then scroll → pages keep loading (refresh action called once).
4. [ ] Click Analyse → overlay, both buttons disabled → Reviewing with comments in the gutter.
5. [ ] Go offline, Analyse → back on Viewing with the error alert; the close button clears it.
6. [ ] Analyse six times within an hour → "Too many analyses; try again later" on Viewing.
7. [ ] Edit without analysing → Reviewing with "Analyse my resume" shown; click it → the document screen with overlay, then Reviewing with comments.
8. [ ] Click a document line → inline editor; commit → text updates; Escape → cancels.
9. [ ] Click a comment card → the document scrolls to its highlight; click a highlight → the gutter scrolls to its card; hover either → both rings show.
10. [ ] Tab to a comment card, press Enter → same focus behaviour as a click.
11. [ ] Show more / Show less on a long comment.
12. [ ] Apply suggestion → text changes, button becomes Undo; Undo → text restores.
13. [ ] With a block open in the editor, a comment's button reads Insert and inserts into it.
14. [ ] A comment whose anchor is gone → "no longer in your resume", dimmed, no apply.
15. [ ] A comment anchored to a non-editable field → "Edit profile" opens `/dashboard`.
16. [ ] Expand "Entries and dates", add and remove an experience, project, education, certification and link → the document reflects each.
17. [ ] Preview → skeleton, then the rendered PDF.
18. [ ] Preview while offline → back on Reviewing, edits kept, error alert.
19. [ ] Back to editing → Reviewing with edits kept.
20. [ ] Set as current → spinner and both buttons disabled → Applied; Back to resume shows the new resume with the re-checking alert.
21. [ ] Apply offline → stays on the preview with the error; retry succeeds without re-rendering.
22. [ ] Apply four times within an hour → "Too many revisions applied; try again later" on the preview.
23. [ ] (d) reload → lands on Reviewing with the saved draft.
24. [ ] Leave the preview open past the TTL, scroll → the preview keeps loading.
25. [ ] With OS reduced motion on → phase changes are instant.
26. [ ] 375px viewport → the gutter stacks under the document and card clicks still scroll their counterpart.
27. [ ] Both themes checked, including PDF pages and highlight rings; keyboard focus visible on every control; no console errors.

---

## `/dashboard/assessments` — Assessments

### Today
`CandidateAssessmentsPanel` reads every assessment and splits it into Open and Closed groups using `ASSESSMENT_TERMINAL_STATUSES`. Each row is a linked card: title, status badge (plus Overdue), workspace, and due date via `formatCalendarDate` (a fixed formatter, server zone). There is an empty-state card when the candidate has none. By design, nothing from the workspace side is read.

Key files: `src/app/dashboard/(shell)/assessments/components/candidate-assessments-panel.tsx`, `src/shared-components/assessment-status-badge.tsx`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireUser` | RSC read | `src/server/auth.ts` | kept |
| `listCandidateAssessments` | RSC read | `src/server/services/assessments/list-candidate-assessments.ts` | kept |

### Target
Kit patterns, no frame.
- Page header "Assessments" with the existing one-line description.
- One bordered list box. Its header is the kit's open/closed toggle ("{n} Open", "{n} Closed"), driven by a `?state=closed` search param. Open is the default. Counts come from filtering the loaded rows.
- Rows: title link (the whole row is clickable), workspace in muted text, `AssessmentStatusLabel` for the candidate audience (01-foundation.md's `ASSESSMENT_STATUS_TONES`; Submitted is green, not purple) plus an amber Overdue label, and the due date in the browser's zone.
- No assessments → kit empty state (existing copy). An empty tab → "No open assessments" or "No closed assessments", with a link to the other tab.

### Changes
- **UI work:** list box, toggle via the page's `searchParams` passed to the panel, `AssessmentStatusLabel` for the candidate audience consumed straight from the kit (no local tone map here), due dates through a client date component so the day matches the viewer's zone.
- **Later:** none.

### Bugs closed
None logged. Due dates shown in the server's time zone are fixed in passing.

### QA
Setup: candidate with assessments in Invited, In progress (one overdue), Submitted, Completed, Declined and Cancelled; a second candidate with none.
1. [ ] Open the page → Open tab selected, showing Invited, In progress and Submitted with counts in the toggle.
2. [ ] Click Closed → URL gains `?state=closed`, and Completed, Declined and Cancelled show; back button returns to Open.
3. [ ] Each status label matches 01-foundation.md's candidate tones (Invited amber, Accepted and In progress green, Submitted green, Completed purple, Declined/Expired red, Cancelled gray); the overdue row shows the Overdue label.
4. [ ] A due date near midnight UTC shows the viewer's local day.
5. [ ] Click a row → the detail page opens.
6. [ ] Second candidate → the empty state; `?state=closed` → the same empty state.
7. [ ] A candidate with only closed assessments → Open tab shows "No open assessments" with a link to Closed.
8. [ ] Both themes checked; keyboard focus visible on every row and the toggle; no console errors.

---

## `/dashboard/assessments/[assessmentId]` — Assessment

### Today
`CandidateAssessmentPanel` loads the candidate's detail and returns `notFound()` for someone else's assessment or a missing one. Invited renders `AssessmentAcceptance`: brief, AI note, disclosure, workbench note, then the GitHub gate or checkbox-gated Accept with Decline. Every other status renders `AssessmentProgress`: header with badge and due date, a provisioning alert with Retry, Open workbench, repository link with an "accept the GitHub invite" note, a metrics mirror, the workbench section, the submit form, and the submitted pull request. After acceptance, the brief, expected hours and disclosure are no longer shown.

Key files: `src/app/dashboard/(shell)/assessments/[assessmentId]/components/candidate-assessment-panel.tsx`, `assessment-acceptance.tsx`, `assessment-progress.tsx`, `retry-provisioning-button.tsx`, `submit-assessment-form.tsx`; shared `assessment-status-badge.tsx`, `assessment-repository-link.tsx`, `assessment-metric-tiles.tsx`, `assessment-size-distribution.tsx`, `assessment-visibility-disclosure.tsx`, `markdown-content.tsx`, `workbench-{metrics-panel,coverage-note,reasoning-graph,prompt-timeline,transcript-viewer,terminal-command-log}.tsx`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireUser` | RSC read | `src/server/auth.ts` | kept |
| `loadCandidateAssessment` | RSC read | `src/server/services/assessments/load-assessment.ts` | kept |
| `notFound()` on `AssessmentNotFoundError` | redirect | `candidate-assessment-panel.tsx` | kept |
| `listAssessmentPullRequests` (In progress only; failure → `[]`) | RSC read | `src/server/services/assessments/list-assessment-pull-requests.ts` | kept |
| `loadCandidateAssessmentDashboard` (In progress, Submitted, Completed) | RSC read | `src/server/services/assessment-activity/load-assessment-dashboard.ts` | kept |
| `acceptAssessmentInvitation` | server action | `src/app/dashboard/actions.ts` | kept |
| `declineAssessmentInvitation` | server action | `src/app/dashboard/actions.ts` | kept |
| `retryAssessmentProvisioningWork` | server action | `src/app/dashboard/actions.ts` | kept |
| `submitAssessmentWork` | server action | `src/app/dashboard/actions.ts` | kept |
| `loadAssessmentAgentTranscriptPage` | server action | `workbench-transcript-viewer.tsx` | kept |
| `listAssessmentWorkbenchTerminalCommands` | server action | `workbench-terminal-command-log.tsx` | kept |
| Repository, pull request links | external link | `repository.htmlUrl` | kept |

### Target
`storyboard.html#assessment`. Breadcrumb "Assessments / {briefTitle}".
- **Page header.** Title, `AssessmentStatusLabel` for the candidate audience in `PageHeader`'s `state` slot — not a `StatePill`, since Invited and Overdue need amber and `StatePill` has none (ruling 5) — and a meta line with workspace, "expected {expectedHours} hours", and "{deadlineDays} days to submit" while Invited. Actions on the right depend on state (table below). One primary per view.
- **Banner row**, when it applies (table below).
- **Stepper box.** Five steps, Invited → Accepted → In progress → Submitted → Completed, driven by `status` alone, with no dates. Done steps get a green check; the current step gets a ring with "You are here". The one date shown is on Submitted, as "By {due date}" in the browser's zone. Terminal states replace the next step with an end node and drop the steps after it, so the stepper reads as finished rather than stalled:
  - **Declined:** Invited ✓ → Declined (red ✕).
  - **Expired:** Invited ✓ → Accepted ✓ → Expired (red ✕), in the In progress slot. Expired is reachable only from In progress.
  - **Cancelled:** a gray end node placed after the last step the loaded data proves. After Submitted if `submissionPullRequestNumber` is set; after Accepted if `repository` exists; otherwise after Invited.
  - **Completed:** all five done; the Completed node is purple.
  - **Overdue** (In progress): the current node rings amber and its caption reads "Overdue".
  - Below `sm`, the stepper turns vertical.
- **Main column.** Brief box (`MarkdownContent`; hidden when the body is blank), in every state. The AI-tools note becomes the brief box footer. Below it, once `dashboard` is loaded, a page-local "Your activity" box matching `storyboard.html#assessment`: two rows of a `MetricTileGrid columns={3}` reading straight from `dashboard.metrics` — pull requests (`pullRequestCount`), merged (`mergedPullRequestCount`), commits (`commitCount`), reviews received (`reviewCount`), CI pass rate (`ciPassRate`), and days from accept to first PR (`daysFromAcceptToFirstPullRequest`) — with a header note that workbench prompts appear here after you submit. This is a new page-local box, not the shared `AssessmentMetricTiles`/`AssessmentSizeDistribution` pairing, which stays in use only on the company page (`ui-assessment-evidence`, 05). Below it, the state's other working boxes, as listed in the table.
- **Sidebar.**
  - About box: workspace, expected hours, environment ("Browser workbench" or "Your machine").
  - Repository box, once `repository` exists: full name in mono, copy button, "Open on GitHub" link, a gray "Frozen" label when `repository.status` is Frozen, and three numbers from `dashboard.metrics` when loaded — commits, pull requests, CI pass rate — matching the storyboard's Repository box.
  - Submitted work box: "Pull request #N" link, when set.
  - Visibility box: `AssessmentVisibilityDisclosure`, always open (no collapse), matching the storyboard. While Invited it stays in the main column, open, because accepting acknowledges it.

| State (from loaded data) | Status label | Header actions | Banner | Main column after the brief |
|---|---|---|---|---|
| Invited, `hasLinkedGithub` | Invited | none | none | workbench note (if Workbench); Visibility box; Respond box with checkbox (shadcn `checkbox`), "Accept invitation" primary (disabled until checked or while submitting), "Decline" danger; error alert |
| Invited, no GitHub | Invited | none | none | workbench note; Visibility box; Respond box with the "Link a GitHub account" info alert, "Link GitHub" primary → `/dashboard/github`, "Decline" danger |
| Accepted, `repository` null (provisioning) | Provisioning | none | neutral "Setting up your repository…" with "Retry provisioning" outline button and its inline error | none |
| In progress, repository `Provisioned` | In progress | as next row | amber "Accept the invitation on GitHub to start working" with a link to the repository | as next row |
| In progress | In progress | Workbench env: "Open workbench" primary, "Submit assessment" outline. Local env: "Submit assessment" primary | amber due banner: "Due {weekday date, time} your time · {n} days left", plus the submit consequence (see Decisions needed); hidden when `dueAt` is null | "Your activity" box; "How you worked" box: V2 `PendingSubmission` → "shown here after you submit", hidden for `NoActivity` and V1; "Submit your work" box (`id="submit"`) with the pull request select and "Submit work", or the "open a pull request, then refresh" note |
| In progress, overdue | In progress + Overdue | same | amber overdue banner: "Past due since {local time}. Submit as soon as you can." | same |
| Submitted | Submitted | none | none | "Your activity" box; "How you worked": V2 `Available` → metrics panel, coverage note, reasoning graph (when present), prompts as a log, transcripts, terminal commands |
| Completed | Completed | none | none | same as Submitted |
| Declined | Declined | none | none; muted line "You declined this invitation." | none |
| Expired | Expired | none | red-bordered note: "This assessment expired on {local due date}." | none; the Repository box stays if a repository exists |
| Cancelled | Cancelled | none | gray note: "{workspace} cancelled this assessment." | none; Repository and Submitted work boxes stay if present |

**Prompts as a log.** `WorkbenchPromptTimeline`, restyled as a log by `ui-assessment-evidence` (05) — this slice depends on that restyle rather than owning it — keeps its items and behaviour (the Show prompt collapsible, the score chip popover): a mono timestamp column, a "prompt" tag, and the time since the last prompt. Transcripts and the command table stay ordinary boxes.

### Changes
- **UI work:**
  - One layout component with the header, banner, stepper, main column and sidebar replaces the two screens. `AssessmentAcceptance` becomes the Respond box and keeps its state and handlers (accept/decline → `router.refresh`). `AssessmentProgress` is split into named sub-components per box.
  - The stepper is a page-local component, not part of the shared kit (ruling 11). It is a pure function of `status`, `isOverdue`, `repository` and `submissionPullRequestNumber`, with a unit test covering every terminal case.
  - The page header's `state` slot renders `AssessmentStatusLabel` for the candidate audience, since `StatePill` has no amber variant for Invited or Overdue (ruling 5).
  - A new page-local "Your activity" box (not the shared `AssessmentMetricTiles`) renders the six `dashboard.metrics` fields listed above in two `MetricTileGrid columns={3}` rows, matching `storyboard.html#assessment`.
  - "Submit assessment" in the header is a link to `#submit` that focuses the select.
  - The copy button uses `navigator.clipboard.writeText(repository.fullName)` and shows "Copied" inline for two seconds, since no `Toaster` is mounted in the shell.
  - The due banner and dates are a client component on `useLocalTimeZone`, like `LocalDateTime`. The "days left" count is computed in the browser.
  - The brief and disclosure now render in every state from the already-loaded `briefBody` and `disclosure`.
  - The "Accept the invitation on GitHub" note is gated to Accepted and In progress. Today it also shows on a cancelled or expired assessment whose repository is still `Provisioned`.
  - The "Your activity" box's header note reads "Workbench prompts appear here after you submit" while the candidate read still returns `PendingSubmission`, since prompts are only returned once the work is submitted.
- **Later:**
  - The deadline freeze and automatic expiry: no job exists (see Decisions needed).
  - Pipeline name, start date, milestone dates on the stepper, "Add to calendar", a single push/PR/CI activity log (already in the storyboard notes).

### Bugs closed
None logged. The stale GitHub-invite note on terminal assessments is fixed in passing.

### QA
Setup: candidate A with GitHub linked; candidate B without GitHub. Assessments seeded or set by hand for A:
- Invited, Workbench env, and Invited, Local env.
- Accepted with no repository (provisioning failed).
- In progress with the repository `Provisioned` (GitHub invite not yet accepted).
- In progress, Workbench, collaborator accepted, two pull requests, due in 3 days.
- In progress with `dueAt` in the past.
- In progress with no pull requests.
- Submitted under disclosure V2 with workbench activity; Submitted under V1.
- Completed; Declined; Expired.
- Cancelled at Invited, at In progress (repository exists) and at Submitted.

For B: one Invited assessment. Also one assessment belonging to a different candidate.

1. [ ] Open the other candidate's assessment id, and a random id → identical 404.
2. [ ] B Invited → brief, AI note, workbench note (Workbench env), open disclosure, "Link a GitHub account" alert; Link GitHub opens `/dashboard/github`.
3. [ ] B clicks Decline → button disables, the page refreshes to Declined; stepper shows Invited ✓ → Declined ✕.
4. [ ] A Invited (Workbench) → Accept disabled until the checkbox is ticked.
5. [ ] Tick and Accept → "Accepting…", both buttons disabled, the page refreshes to Provisioning or In progress; the brief and disclosure (now in the sidebar, collapsed) are still there.
6. [ ] Accept while offline → error alert in the Respond box; buttons re-enable.
7. [ ] Invited, Local env → no workbench note.
8. [ ] Accepted, no repository → Provisioning status label, neutral banner, stepper at Accepted.
9. [ ] Click Retry provisioning → "Retrying…", then refresh; offline → inline error under the button.
10. [ ] In progress, `Provisioned` → amber "accept the invitation on GitHub" banner with a repository link; Open workbench still shown for Workbench env.
11. [ ] In progress, Workbench → Open workbench (primary) opens the workbench.
12. [ ] "Submit assessment" scrolls to the submit box and focuses the select.
13. [ ] Due banner shows weekday, date, time and days left in the browser zone; change the OS time zone and reload → the time follows.
14. [ ] Copy button → clipboard holds the full name and "Copied" shows; Open on GitHub opens a new tab.
15. [ ] "Your activity" shows six numbers (pull requests, merged, commits, reviews received, CI pass rate, days from accept to first PR) from `dashboard.metrics`; the sidebar Repository box's three numbers (commits, pull requests, CI pass rate) match the same source; CI shows "—" with no rated pull requests.
16. [ ] "How you worked" reads "shown here after you submit" (V2).
17. [ ] Pick a pull request, Submit work → "Submitting…", the page refreshes to Submitted; stepper at Submitted.
18. [ ] Submit while offline → error alert; button re-enables.
19. [ ] In progress with no pull requests → "Open a pull request… refresh" in the submit box.
20. [ ] Make the GitHub pull request read fail (revoke the app token or rate-limit it) → the page still renders with the empty-list note.
21. [ ] Local env, In progress → "Submit assessment" is the primary and Open workbench is absent.
22. [ ] Overdue → Overdue label, amber stepper node, overdue banner, no freeze claim.
23. [ ] Submitted V2 → repository shows Frozen, the Submitted work link opens the pull request, "How you worked" shows metrics, coverage, reasoning graph, and prompts as a log.
24. [ ] In the prompt log, Show prompt expands; the score chip opens the dimensions popover.
25. [ ] An unscored prompt (still adjudicating) shows its chip with no score and no popover trigger; a failed prompt shows its failed chip state.
26. [ ] Pick a transcript session → messages load; Load earlier pages back; offline → failed state.
27. [ ] A session with no transcript messages shows the empty-transcript state, distinct from the loading and failed states.
28. [ ] Show commands → the table loads; Newer/Older page; offline → "Could not load" with Try again.
29. [ ] An assessment with no recorded terminal commands shows the empty command-log state, not "Could not load".
30. [ ] Submitted V1 → no "How you worked" box.
31. [ ] Completed → all five steps done, Completed purple, same boxes as Submitted.
32. [ ] Expired → red status label, stepper ends at Expired, expiry note in local time, no metrics, no GitHub-invite note.
33. [ ] Cancelled at each stage → gray end node after Invited / Accepted / Submitted respectively; the note shows; Repository and Submitted work boxes show only when present.
34. [ ] Shared-component regression (metrics tiles, status label, prompt log) on the company assessment page is covered by `ui-assessment-evidence`'s QA in 05-company-review-admin.md, not here.
35. [ ] 375px viewport → sidebar stacks under the main column; stepper is vertical.
36. [ ] Both themes checked; keyboard focus visible on every control (checkbox, collapsibles, copy, select, score chip); no console errors.

---

## `/dashboard/assessments/[assessmentId]/workbench` — Workbench

### Today
The layout gates on `requireUser` and `loadWorkbench`. It redirects to the detail page unless the assessment is the candidate's, uses the Workbench environment and is In progress. It then mounts `WorkbenchTelemetryProvider`, a 40px `WorkbenchHeader` (back link, title, Worktrees/Diff toggles, GitHub-invite note, sandbox status pill, Create pull request) and a `Toaster`.

`WorkbenchShell` opens the sandbox and polls while it is Creating, and shows status screens for error, Creating, Paused and Closed/Failed. When Running, it lays out resizable panes: worktree rail, then bootstrap progress, Claude connect panel or tab strip (agent chat, file editor), then the diff panel and terminal drawer. `useWorkbenchSocket` opens one WebSocket to the sandbox daemon and multiplexes its channels. Reconnects back off and refresh the token after the first attempt; close code 4403 stops retrying.

Key files: `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/layout.tsx`, `page.tsx`, `components/*`, `src/hooks/use-workbench-socket.ts`, `use-agent-sessions.ts`, `use-worktree-commands.ts`, `use-workbench-fs.ts`, `use-workbench-terminal-session.ts`, `src/stores/workbench-store.ts`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireUser` | RSC read | `src/server/auth.ts` | kept |
| `loadWorkbench` (layout and page) | RSC read | `src/server/services/workbench/load-workbench.ts` | kept |
| Redirect to the detail page when not owned, not Workbench env, or not In progress | redirect | `layout.tsx` | kept |
| `resolveCandidateProfileForSandbox` | RSC read | `src/server/services/workbench/helpers.ts` | kept |
| `findAgentCredentialView` | RSC read | `src/server/services/workbench/find-agent-credential.ts` | kept |
| `listAgentSessions` | RSC read | `src/server/services/workbench/list-agent-sessions.ts` | kept |
| `loadAgentTranscript` | RSC read | `src/server/services/workbench/load-agent-transcript.ts` | kept |
| `openAssessmentWorkbench` (on mount, polled while Creating, Try again) | server action | `workbench-shell.tsx` | kept |
| `refreshAssessmentWorkbenchAccess` (every reconnect after the first) | server action | `use-workbench-socket.ts` | kept |
| `{daemonUrl}/ws?token=…` with Control, Terminal, Agent and Fs channels | WebSocket | `use-workbench-socket.ts` | kept |
| `POST /api/workbench/telemetry` (batched fetch keepalive, beacon on unload) | API route | `workbench-telemetry.tsx`, `src/app/api/workbench/telemetry/route.ts` | kept |
| `createAssessmentAgentSession`, `closeAssessmentAgentSession` | server action | `workbench-tab-strip.tsx` | kept |
| `loadAssessmentAgentTranscriptPage` | server action | `use-agent-sessions.ts` | kept |
| `createAssessmentWorktree` | server action | `worktree-create-dialog.tsx` | kept |
| `confirmAssessmentWorktreeMaterialized`, `deleteAssessmentWorktree` | server action | `use-worktree-commands.ts` | kept |
| `disconnectAgentCredential` | server action | `claude-connect-panel.tsx` | kept |
| `{repo}/compare`, worktree pull request link | external link | `workbench-header.tsx`, `worktree-list-item.tsx` | kept |

### Target
Kit patterns; the full-screen frame stays. The header itself (breadcrumb, Worktrees/Diff toggles, GitHub-invite label, sandbox status pill, "Create pull request") is out of scope here — `ui-workbench-header` (01) owns `workbench-header.tsx` and its restyle, including the sandbox status pill's colours (Connecting/Starting gray, Ready green, Paused and Closed gray, Failed red — ruling 4). This slice depends on it.
- **Status screens** (error, starting, paused, closed) use the kit empty state; icons and copy are unchanged.
- **Bootstrap progress, Claude connect panel, worktree rail rows, tab strip, diff panel and terminal drawer toolbar** use kit tokens: radius, borders, muted headers, focus rings. The terminal, diff and editor surfaces keep their terminal styling.

### Changes
- **UI work:** class and markup changes only in the `StatusScreen` sub-component and the pane chrome. `workbench-header.tsx` is not touched here (`ui-workbench-header`, 01).
  - Do not touch the hooks, stores, frame handling, the `data-telemetry-surface` attributes, panel ids (`workbench-panes`, `workbench-right-panes`, `WorkbenchPane.*`, which key saved layouts in `localStorage`), the Ctrl+` and Cmd/Ctrl+P listeners, or the `Toaster`.
  - The pill keeps reading `connection.sandboxStatus`; socket reconnects still show only in the terminal drawer.
- **Later:** none.

### Bugs closed
None here. UI-004 is closed by `ui-workbench-header` (01).

### QA
Setup: candidate with an In progress Workbench assessment, the GitHub invite accepted, and a Claude credential. A second In progress Workbench assessment with no credential. A Submitted one and a Local-env one. DevTools open on the Network tab (WS and Fetch/XHR filters).
1. [ ] Open the workbench URL of the Submitted, the Local-env, and another candidate's assessment → each redirects to its detail page.
2. [ ] Open the workbench → "Starting your workbench" empty state while Creating; the Network tab shows the open action repeating at the poll interval, then panes render.
3. [ ] Make the open action fail (stop the sandbox provider) → "could not start" with the error text; Try again → "Starting…" and retries.
4. [ ] Leave it idle until the pause cron pauses it → the Paused screen; Try again resumes with the worktrees intact.
5. [ ] Terminate the sandbox → "This workbench has closed"; Try again gives a fresh sandbox.
6. [ ] Fresh sandbox → bootstrap stages advance to Ready; a failed bootstrap shows its retry.
7. [ ] Header regression (built by `ui-workbench-header`, 01): breadcrumbs return to the assessment and the list; Worktrees and Diff toggles open and close their panes and report `aria-pressed`; the pill reads Connecting → Ready; Create pull request opens `{repo}/compare`.
8. [ ] With the repository still `Provisioned` → the GitHub-invite label shows on wide screens.
9. [ ] **Reconnect and token refresh:** go offline for a few seconds → the terminal drawer shows reconnecting; back online → one `refreshAssessmentWorkbenchAccess` call precedes a new `ws?token=` connection with a different token; the terminal and chat resume without lost output.
10. [ ] Stay offline past 10 minutes, then reconnect → still reconnects (fresh token accepted).
11. [ ] Force a 4403 close from the daemon → no further reconnect attempts in the Network tab.
12. [ ] **Terminal input:** Ctrl+` opens the drawer; type `ls` and Enter → output streams; Clear empties it; Close hides it; Ctrl+` again reopens with the session intact; each worktree has its own terminal.
13. [ ] **Agent message:** in a chat tab, type a prompt and press Enter → it sends and a reply streams; Shift+Enter adds a newline; Stop (or Escape) interrupts a running turn.
14. [ ] "New session" opens a tab; closing a session tab removes it; "Load earlier" pages an older transcript.
15. [ ] No credential → Claude connect panel with the setup terminal; completing connect swaps in the tab strip without reload; Disconnect → "Disconnecting…", then back to the connect panel.
16. [ ] **File open:** Cmd/Ctrl+P opens quick open; type part of a file name, Enter → a file tab opens in the editor; edit → unsaved dot; close the tab → "Keep editing" dialog; save writes the file and the diff panel updates.
17. [ ] Diff panel: file list, file view, Refresh.
18. [ ] Worktree rail: New worktree dialog (name, branch from) creates one that materializes; the context menu copies the branch name, opens the pull request (when one exists), and deletes a non-default worktree; a failed worktree shows Retry.
19. [ ] **Telemetry still posting:** `POST /api/workbench/telemetry` requests appear on the flush interval with heartbeat events. Toggling Worktrees, Diff and the terminal adds `panel_toggled` and `terminal_toggled` events. Focusing the terminal and then the editor changes the heartbeat `activeSurface`. Switching browser tabs sends `visibility_changed` and flushes. Navigating back to the assessment flushes with keepalive. Closing the tab sends a beacon. Every response is 2xx.
20. [ ] Resize panes, reload → the split sizes are restored.
21. [ ] Switch the OS theme (system mode) → chrome and xterm colours repaint.
22. [ ] Both themes checked; keyboard focus visible on every control (toggles, breadcrumbs, rail kebab, tabs, dialogs); no console errors beyond the existing telemetry drop warning.

---

## `/dashboard/calls` — Calls

### Today
`CandidateCallsPanel` reads the candidate's calls and splits them on the clock into "Coming up" (soonest first) and "Already happened" (newest first). Each group is a card list: kind with workspace, `LocalDateTime` and duration, and a Join link on upcoming calls only. Each group has its own empty copy. By design the view carries no status, stage or notes.

Key files: `src/app/dashboard/(shell)/calls/components/candidate-calls-panel.tsx`, `candidate-call-list.tsx`, `src/lib/helpers/calls/split-candidate-calls.ts`.

### Calls
| Call | Kind | Source | In the new UI |
|---|---|---|---|
| `requireUser` | RSC read | `src/server/auth.ts` | kept |
| `listCandidateCalls` | RSC read | `src/server/services/calls/list-candidate-calls.ts` | kept |
| `call.meetingUrl` (Join) | external link | `candidate-call-list.tsx` | kept |

### Target
Kit patterns, no frame.
- Page header "Calls" with the existing description.
- Two bordered list boxes, "Coming up" and "Already happened", with counts in the headers.
- Rows: a video icon, "{kind} with {workspace}", and a mono meta line with local date/time and duration. Upcoming rows get "Join" as a small outline button with an external-link icon.
- Empty box bodies use the kit empty-row copy, with the existing messages.
- No status labels: `CandidateCallView` deliberately has no status.

### Changes
- **UI work:** restyle `CandidateCallList` into the list box. The split helper, sort order and `LocalDateTime` are unchanged.
- **Later:** none. Status labels are withheld by design, not deferred.

### Bugs closed
None.

### QA
Setup: candidate with two future calls, two past calls, and one call scheduled a minute from now; a second candidate with none.
1. [ ] Coming up lists the future calls soonest first with Join; Already happened lists past calls newest first, without Join.
2. [ ] Times show in the browser zone; change the OS zone and reload → they follow.
3. [ ] Join opens the meeting URL in a new tab.
4. [ ] Wait for the near call to pass and reload → it moves to Already happened.
5. [ ] Second candidate → both boxes show their empty messages.
6. [ ] Both themes checked; keyboard focus visible on every Join button; no console errors.
