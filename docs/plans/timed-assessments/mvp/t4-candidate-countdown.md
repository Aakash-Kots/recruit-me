# T4 — Candidate countdown and time-up states

**PR title:** `feat(assessments): candidate countdown and time-up states`

Part of [07 — MVP PR split](../07-mvp-pr-split.md). Implements [02 — Clock and enforcement](../02-clock-and-enforcement.md) §7 and §8. It builds on 02b's refresh design in [`assessment-invitations/02-invitation-record-and-deadlines.md`](../../assessment-invitations/02-invitation-record-and-deadlines.md) ("Refreshing at the deadline").

## Context

After T3, the server collects timed work at `dueAt + grace`, but nothing on screen shows it. This PR is UI only, with no schema change. It covers three surfaces:
- **Candidate page:** a sticky countdown, in-page warnings at T-15 and T-5, and a bare "Time's up. Your submission was received" state afterwards.
- **Company surfaces:**
  - list rows read "Started 2:02 PM · 38 minutes left" or "Collected at time-up";
  - the Delivered card reads `collection_reason`;
  - the time window runs from `startedAt`, not `acceptedAt`.
- **Every surface** refreshes itself when the server's state is due to change, so no one has to reload.

The browser's clock only decides *when to ask*. The server stays the authority: its guard refuses a late submit, and its job collects.

What it does **not** ship:
- the start screen and the "Ready to start" labels (T2, see [07](../07-mvp-pr-split.md));
- the CLI's `recruit-me time`;
- "accepted but not started" reminders (post-MVP, 07).

## Depends on

- **T1:** `AssessmentFormat` and `format` on the assessment row, and `startBy`.
- **T2:** `AssessmentStatus.Ready`, the candidate start screen, and `startedAt` / `dueAt` stamped at Start.
- **T3:**
  - `AssessmentCollectionReason` and `toAssessmentCollectionReason`, where null reads as `Submitted`;
  - `ASSESSMENT_DEADLINE_GRACE_MS`;
  - `isEmptySubmission` on the business detail and on `DescribeDeliveryInput`;
  - `assessment_commit.after_deadline`.
- **Existing code:**
  - `src/hooks/use-now.ts` and `use-countdown.ts`;
  - `src/lib/helpers/common/format-countdown.ts`, `format-date-time.ts` and `format-time-distance.ts`;
  - `src/lib/helpers/assessments/build-assessment-time-window.ts` and `describe-delivery.ts`;
  - `src/shared-components/assessment-time-window-bar.tsx`.

## Reconciliation with what shipped (read before coding)

- **02b's refresh hook was never built.** Neither `src/hooks/use-refresh-at-instant.ts` nor `src/shared-components/refresh-at-instant.tsx` exists. This PR builds them, with one change from 02b: they take the server's `now`, so skew in the local clock doesn't shift the refresh.
- **Two clock hooks exist, and neither fits:**
  - `useNow()` returns `Date | null`. It is null until mounted, to avoid a hydration mismatch, and ticks every **minute** from the local clock. It is fine for "38 minutes left" in a list, but too coarse for a countdown.
  - `useCountdown({ durationSeconds })` counts down with one timeout per second. It is deliberately not wall-clock based: a throttled tab only makes a rate-limit wait longer. For a deadline that is the unsafe side, because a background tab would fall behind.
  A new `useServerNow` follows `useNow`'s null-until-mount convention.
- **Server time does not reach any client today.** Pages call `new Date()` on the server:
  - `load-assessment.ts` passes it into `readAssessmentClock`;
  - `assessment-detail-body.tsx` builds the time window with it.
  Nothing sends it to the browser. This PR adds a `serverNow: Date` prop. RSC serialises a `Date` prop intact.
- **`formatCountdown(totalSeconds)`** already renders "m:ss", with negatives as "0:00". A 90-minute limit reads "89:59", which is fine. Reuse it.
- **The candidate page** (`candidate-assessment-panel.tsx`) is a server component that branches on status:
  - `Invited` → `AssessmentAcceptance`;
  - everything else → `AssessmentProgress`, which shows "Due {date}", a Submit card while `in_progress`, and a "Submitted work" commit card.
  T2 adds the `ready` start screen here.
- **`AssessmentListRow` renders on both server and client.** `assessment-list.tsx` is a client component, but `briefs/[briefId]/components/brief-issued-list.tsx` is a server component. Anything that uses `useNow` must be its own `"use client"` leaf.
- **The Delivered card would read a time-up collection as "Late".**
  - T3's job collects at `dueAt + grace`, so `submittedAt > dueAt`.
  - `buildAssessmentTimeWindow` sets `isOverrun`.
  - `describeDelivery` returns "Submitted at commit …, 2 minutes late." with an amber "Late" pill.
  This PR fixes that. Until it merges, every time-up collection reads as late.
- **`isOverdue` flips during the grace.** `readAssessmentClock` returns `DeadlinePassed` for an `in_progress` row past `dueAt`, so a timed row reads "Overdue" until the job collects it. A timed row is never overdue: it is collected.

### Deltas found while building it

These came up against merged code (f176c84), and what shipped follows them:
1. **T1 put `format` only on the candidate detail.** This PR adds it to `AssessmentSummary`, `AssessmentBusinessDetail`, `AssessmentCandidateSummary` (which `isAssessmentOverdue` reads), and `AssessmentTimeWindow`.
2. **`candidate-current-assessment.tsx` needs no edit.** It passes the whole summary into `buildAssessmentTimeWindow`, so `format` arrives on its own. Only `assessment-detail-body.tsx` builds the input by hand.
3. **A candidate can submit inside the grace.** `submit-assessment.ts` allows it until `dueAt + grace`, which gives reason `Submitted` with `submittedAt > dueAt`. The Delivered card reads "{submission}, at time-up." with a green "On time" pill, and the list reads "Submitted at time-up".
4. **The time-window bar mislabelled timed rows.** It read "Accepted {date}" and turned red inside the grace. A timed window reads "Started {time of day}" and "Time up {date time}", and never sets `isLate`: a timed row is collected, not late. The candidate person page gets this too.
5. **`isAssessmentOverdue` also clears "Overdue" from a `ready` row past `startBy`**, since `resolveAssessmentClock` returns `DeadlinePassed` for it. The start screen already shows its own closed-window notice. `accept-assessment.ts`'s `DeadlinePassed` check is a guard, not a display, and is unchanged.
6. **`AssessmentCountdown` lives in the candidate page's `components/`.** It has a single consumer. `RefreshAtInstant` stays in `shared-components/`, because three surfaces mount it.
7. **The company lists refresh themselves too.** `assessments-panel.tsx` and `brief-issued-list.tsx` each mount one `RefreshAtInstant` at the soonest instant across their rows, using a new `resolve-earliest-refresh-at.ts`.

## Clock plumbing

### `useServerNow`

New file `src/hooks/use-server-now.ts`. Signature: `useServerNow({ serverNow, tickMs }): Date | null`.
- On mount it stores `offsetMs = serverNow.getTime() - Date.now()`, then ticks `new Date(Date.now() + offsetMs)` every `tickMs`.
- It reads the wall clock on every tick. A throttled background tab jumps straight to the right value when it wakes, rather than lagging.
- The offset also absorbs the network and hydration delay, which can make the countdown up to a few seconds generous. T3's two-minute server grace covers that.
- The offset resets whenever `serverNow` changes, which is every `router.refresh()`.

### `useRefreshAtInstant` and `RefreshAtInstant`

New file `src/hooks/use-refresh-at-instant.ts`. Signature: `useRefreshAtInstant({ instant, serverNow })`. It is 02b's design plus the offset:
- When `instant` is non-null, arm a `setTimeout` for `instant − (Date.now() + offsetMs)`.
- Cap each timeout at the browser's 2³¹−1 ms and re-arm.
- Re-check on `visibilitychange` when the tab becomes visible.
- Call `router.refresh()` once the instant passes.
- A file-local constant in the Constants section holds the browser's maximum timeout.

New file `src/shared-components/refresh-at-instant.tsx`: `RefreshAtInstant({ instant, serverNow })` is a `"use client"` component that renders nothing, so server components can mount the hook.

### When to refresh

New pure helper `src/lib/helpers/assessments/resolve-next-refresh-at.ts`. Signature: `resolveNextRefreshAt({ assessment, now }): Date | null`, where `assessment` is `Pick<…, "status" | "format" | "dueAt" | "startBy">`. It gives the next instant the server's answer changes:

| Row | Refresh at |
|---|---|
| timed `accepted` / `ready`, before `startBy + grace` | `startBy + grace` (T3's expiry) |
| timed `in_progress`, before `dueAt + grace` | `dueAt + grace` (T3's collection) |
| either of those, past its instant | `now + ASSESSMENT_BOUNDARY_POLL_MS` (10 s) |
| anything else, including every take-home | `null` |

The "past its instant" row exists because the job needs a few seconds after it wakes. A refresh that lands first gets the same status back, and 02b's hook would then either loop instantly or stop.
- Computing the next instant from the server's `now` on every render turns that into a bounded poll: it ends when the status moves.
- Take-homes return `null` because no MVP job changes their state at `dueAt`. 02c brings that post-MVP.

### Countdown stage

New pure helper `src/lib/helpers/assessments/resolve-countdown-stage.ts`. Signature: `resolveCountdownStage({ dueAt, now }): AssessmentCountdownStage`.
- The enum `AssessmentCountdownStage` has `Running`, `Warning`, `Urgent` and `TimeUp`.
- `Warning` starts at ≤ `ASSESSMENT_COUNTDOWN_WARNING_MS` (15 min) and `Urgent` at ≤ `ASSESSMENT_COUNTDOWN_URGENT_MS` (5 min).
- `TimeUp` uses `isDeadlinePassed`, so "passed" means the same thing everywhere.

## Candidate surfaces

### `AssessmentCountdown`

New file `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-countdown.tsx`, a `"use client"` component. Signature: `AssessmentCountdown({ dueAt, serverNow, displayTimeZone })`.
- It ticks `useServerNow` every second and shows `formatCountdown(seconds)` with a Phosphor `Timer` icon. It renders "--:--" until mounted.
- A `sticky top-0` bar (`bg-background/95 border-b backdrop-blur`) with the time left and the wall-clock end (`formatDateTime`). Below them, by stage:
  - **`Running`:** "The clock can't be paused. Your last pushed commit on the default branch when time runs out is your submission."
  - **`Warning`:** an `Alert`: "15 minutes left. Push your work now; only pushed commits are collected."
  - **`Urgent`:** an `Alert variant="destructive"`: "5 minutes left. Push now."
  - **`TimeUp`:** "Time's up. Collecting your work…"
  - Only the stage message is `aria-live="polite"`, never the ticking digits.
- Semantic tokens only.

### Candidate page

In `candidate-assessment-panel.tsx`:
- Take `serverNow = new Date()` once.
- Mount `<RefreshAtInstant instant={resolveNextRefreshAt({ assessment: detail, now: serverNow })} serverNow={serverNow} />` above every branch, so the `ready` start screen from T2 flips to `expired` too.
- Pass `serverNow` to `AssessmentProgress`.

In `assessment-progress.tsx`, for timed rows only:
- **`in_progress`:**
  - `AssessmentCountdown` replaces the "Due {date}" line and sits first.
  - The Submit card stays. The server refuses after the grace, and the form already shows that error.
- **`submitted` / `completed`:** the header plus a new `TimedSubmissionReceipt`, and **nothing else**. There are no metric tiles, workbench section or commit card (README decision). Take-homes are unchanged.

New file `src/app/dashboard/(shell)/assessments/[assessmentId]/components/timed-submission-receipt.tsx`. Signature: `TimedSubmissionReceipt({ collectionReason, submittedAt, submissionHeadSha, repositoryHtmlUrl, displayTimeZone })`.
- **`TimeExpired`:** "Time's up. Your submission was received (commit abc1234, 2:32 PM PDT)."
- **`Submitted`:** the same sentence without "Time's up."
- The SHA links to the commit (`cursor-pointer`) and uses `SHORT_SHA_LENGTH`.
- The time uses a new `formatTimeOfDay({ value, timeZone })` in `src/lib/helpers/common/format-time-of-day.ts`, which returns "2:32 PM PDT". `formatDateTime` is too long for one sentence.

`AssessmentCandidateDetail` already carries `format` and `startBy` from T1; it gains `startedAt`, `submittedAt` and `collectionReason`. `loadCandidateAssessment` fills them from the row.

### Overdue

New pure helper `src/lib/helpers/assessments/is-assessment-overdue.ts`. Signature: `isAssessmentOverdue({ format, clock })`. It returns true only for a take-home in `DeadlinePassed`.

It replaces the inline `clock === AssessmentClockState.DeadlinePassed` in:
- `loadCandidateAssessment`;
- `loadBusinessAssessment`;
- `readAssessmentSummaries`;
- the candidate summaries.

So a timed row inside the grace never shows "Overdue".

## Company surfaces

### List rows

- `AssessmentSummary` gains `collectionReason`, plus `format` if T1 didn't add it. `readAssessmentSummaries` selects it. `milestones.startedAt` is already there.
- New pure helper `src/lib/helpers/assessments/describe-assessment-list-timing.ts`. Signature: `describeAssessmentListTiming({ assessment, now }): string | null`. `now` is null before mount.

| Row | Text |
|---|---|
| timed `in_progress`, `now` null | "Started 2:02 PM PDT" |
| timed `in_progress`, before `dueAt` | "Started 2:02 PM PDT · 38 minutes left" |
| timed `in_progress`, past `dueAt` | "Started 2:02 PM PDT · time up, collecting" |
| timed, collected with `TimeExpired` | "Collected at time-up" |
| timed, collected with `Submitted` | "Submitted with 12 minutes left" |
| anything else | `null`, so the row keeps its "due …" or T2's "start by …" |

- New file `src/app/org/[orgSlug]/assessments/components/assessment-list-timing.tsx`, a `"use client"` leaf. Signature: `AssessmentListTiming({ assessment })`. It calls `useNow()`, because minute ticks are enough for a list, and renders the text in the row's meta style.
- `AssessmentListRow` renders it and drops "due …" for timed rows. The row stays usable from the server-rendered `brief-issued-list.tsx`.

### Detail page

- `assessment-detail-panel.tsx` takes `serverNow` and mounts `RefreshAtInstant`. That needs `format`, `dueAt` and `startBy` on `AssessmentBusinessDetail`; T1 may have added `format`.
- **`build-assessment-time-window.ts`:** `BuildAssessmentTimeWindowInput.assessment` also picks `format`.
  - For timed rows, the `Working` and `Delivered` windows start at `milestones.startedAt` instead of `acceptedAt`, and return null while it is unset.
  - `dayNumber` and `dayCount` stay as computed (1 of 1). `describeDelivery` doesn't use them for timed rows.
  - `assessment-detail-body.tsx` passes `format`; `candidate-current-assessment.tsx` already passes the whole summary.
- **`describe-delivery.ts`:** `DescribeDeliveryInput` gains `format` and `collectionReason`. For timed rows:

| Window | Headline | Pill |
|---|---|---|
| Working, before `dueAt` | "Started {gap} ago; {gap} left." | Green "On the clock" |
| Working, overrun (in the grace) | "Time is up; collecting their work." | Gray "Collecting" |
| Delivered, `TimeExpired` | "{submission}, collected at time-up." | Gray "Collected at time-up", never "Late" |
| Delivered, `Submitted` | "{submission}, {gap} before time-up." | Green "On time" |

  T3's empty-submission headline still takes precedence: "Submitted: no changes, collected at time-up."
- **`AssessmentDeliveredDetail`** (`assessment-delivered-section.tsx`): the Submission block gains two lines:
  - "Collected at time-up" or "Submitted by the candidate";
  - "N commits pushed after time-up", when the count is non-zero.
  `AssessmentBusinessDetail` gains `afterDeadlineCommitCount`, one `count(*)` over `assessment_commit` where `after_deadline` is true, in `loadBusinessAssessment`.
  The `MilestoneList` already shows Started and Submitted.

## Schema changes

None. Every column this PR reads comes from T1–T3.

## Files added / changed

| File | Change |
|---|---|
| `src/hooks/use-server-now.ts`, `src/hooks/use-refresh-at-instant.ts` | **new** |
| `src/shared-components/refresh-at-instant.tsx` | **new** |
| `src/lib/helpers/assessments/resolve-next-refresh-at.ts`, `resolve-earliest-refresh-at.ts`, `resolve-countdown-stage.ts`, `describe-assessment-list-timing.ts`, `is-assessment-overdue.ts` | **new**, pure |
| `src/lib/helpers/common/format-time-of-day.ts` | **new**, pure |
| `src/lib/enums/assessments.ts` | `AssessmentCountdownStage` |
| `src/lib/constants/assessments.ts` | `ASSESSMENT_COUNTDOWN_WARNING_MS`, `ASSESSMENT_COUNTDOWN_URGENT_MS`, `ASSESSMENT_BOUNDARY_POLL_MS`, the two timed bar labels |
| `src/lib/types/assessments.ts` | the fields above; hook and helper input types |
| `src/lib/helpers/assessments/build-assessment-time-window.ts`, `describe-delivery.ts` | timed windows and copy |
| `src/server/services/assessments/load-assessment.ts`, `helpers.ts` (`readAssessmentSummaries`), `list-candidate-assessments.ts` | new fields, `isAssessmentOverdue`, late-commit count |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/candidate-assessment-panel.tsx`, `assessment-progress.tsx` | refresh, countdown, receipt-only submitted state |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-countdown.tsx`, `timed-submission-receipt.tsx` | **new** |
| `src/app/org/[orgSlug]/assessments/components/assessment-list-row.tsx` | timed meta |
| `src/app/org/[orgSlug]/assessments/components/assessments-panel.tsx`, `briefs/[briefId]/components/brief-issued-list.tsx` | list refresh |
| `src/app/org/[orgSlug]/assessments/components/assessment-list-timing.tsx` | **new** |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-panel.tsx`, `assessment-detail-body.tsx`, `assessment-delivered-section.tsx` | refresh, reason, late count |
| `src/shared-components/assessment-time-window-bar.tsx` | timed labels, never late |

## Verification

1. **`bun run check`** passes.
2. **Vitest:**
   - `tests/unit/assessments/resolve-next-refresh-at.test.ts`, the boundary helper:
     - each table row;
     - exactly at `dueAt + grace` switches to polling;
     - a take-home is null;
     - `completed` is null.
   - `tests/unit/assessments/resolve-countdown-stage.test.ts`: exactly 15:00 and 5:00 left, one ms either side, and exactly at `dueAt` is `TimeUp`.
   - `tests/unit/assessments/describe-assessment-list-timing.test.ts`: every row of its table.
   - `tests/unit/assessments/is-assessment-overdue.test.ts`.
   - `tests/unit/assessments/describe-delivery.test.ts`:
     - the four timed readings;
     - a `TimeExpired` delivery 2 minutes past `dueAt` never reads "Late";
     - take-home readings unchanged.
   - `tests/unit/assessments/build-assessment-time-window.test.ts`: a timed window starts at `startedAt`, and is null without one.
   - `tests/unit/common/format-time-of-day.test.ts`.
3. **Manual, with the user's running stack.** Ask the user to start it and use a short test limit:
   1. Start a timed assessment. The sticky countdown shows the right time left, even with the machine clock pushed five minutes ahead (the server offset corrects it).
   2. The Warning alert appears at 15:00, the Urgent one at 5:00, and "Time's up. Collecting your work…" at 0:00.
   3. Within about 10 s of `dueAt + grace`, with no manual reload, the page shows "Time's up. Your submission was received (commit …, …)" and nothing else.
   4. Background the tab for ten minutes, then return. The countdown is correct at once, and the page refreshes if the boundary passed.
   5. The company list shows "Started … · N minutes left", then "Collected at time-up". The detail page's Delivered card reads "collected at time-up" with a gray pill. A commit pushed inside the grace shows "1 commit pushed after time-up".
   6. A take-home's candidate and company pages look exactly as before.

## Decisions

- **The Submit card stays visible at `TimeUp`.** The server grace still accepts a submit, and hiding it would race the candidate's click.
- **Take-homes get no `RefreshAtInstant` at `dueAt`.** It would be harmless but is out of MVP scope; 02c brings a take-home job anyway.
