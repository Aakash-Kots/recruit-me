# 02 — Clock and enforcement

## Goal

A timed assessment's clock starts when the candidate presses **Start**, runs for the pinned time limit, and ends with the work **collected automatically**: the HEAD commit is recorded, the repository is frozen and reviewers are queued, exactly as if the candidate had submitted. The same deadline machinery also finally enforces take-home deadlines.

## What exists

- Lifecycle today: `invited → accepted` (accept computes `dueAt` from `deadlineDays`) `→ in_progress` (stamped when provisioning finishes, setting `startedAt`) `→ submitted` (HEAD SHA recorded, freeze sent).
- `in_progress → expired` is a legal edge, but nothing takes it.
- Enforcement is lazy: `resolve-assessment-clock.ts`, `is-deadline-passed.ts` and `is-deadline-enforced.ts` run only when someone acts or loads a page. Submit doesn't check `dueAt` at all.
- The Inngest code doesn't use `step.sleepUntil` or `step.waitForEvent` anywhere. Freeze and score-prompts use `step.sleep` for grace periods.
- The GitHub collaborator invite must be accepted by the candidate on GitHub. `apply-member-webhook.ts` records the acceptance. Freeze re-adds the collaborator at `pull`.
- 02c (`assessment-invitations/02-split.md`) designs the verifying deadline jobs, hops past the free plan's 7-day delay cap, the `expired` edges and close events. It is not built, and it has an unresolved timestamp-zone question to settle first.

## Moving pieces

### 1. A "ready" state distinct from "started"

For a timed assessment, provisioning finishing must **not** start the clock (constraint 2). Two options:

- **(a) New status `ready`**, between `accepted` and `in_progress`: `accepted → ready` (provisioned, waiting for Start) `→ in_progress` (Start pressed, `startedAt` stamped). Both the pgEnum and the TS enum gain `ready`, and the transition table gains the edges. It is explicit, and lists and filters can show "Ready to start".
- **(b) No new status**: stay in `accepted` with a `readyAt` column, and only move to `in_progress` on Start. Smaller change, but `accepted` then means two different things.

Recommendation: (a). Take-homes skip `ready` and go `accepted → in_progress` exactly as today. `ready → expired` is also needed, for when the start window passes without a Start.

### 2. Start

- A candidate action `startTimedAssessment` → a service that:
  1. Checks the assessment is `ready`, the start window hasn't passed, and the repository is provisioned and the invite accepted (see §4).
  2. Grants write access (§4). If this fails, Start fails and the clock hasn't started.
  3. Moves it to `in_progress` with `startedAt = now` and `dueAt = startedAt + time_limit_minutes`.
  4. Sends the deadline event.
- Web start screen: the rules, the time limit, what counts as submission, what happens at time-up, and a confirm dialog. Starting can't be undone.
- The CLI could later get `recruit-me start` (it already appears in `candidate-cli` under "Beyond v1").

### 3. Deadline job and auto-collect

- One workflow, `assessments-enforce-deadline`, triggered on Start (timed) or accept (take-home):
  1. `step.sleepUntil(dueAt + grace)`, with `cancelOn` the submit and cancel events for that assessment.
  2. Re-read the row inside a lock. Exit if it is no longer `in_progress` (a verifying job, as in 02c).
  3. Run the shared collect path for **both formats**: read the default branch HEAD, record it with `collection_reason = time_expired`, move to `submitted`, and send freeze, reconcile, scoring and review events. **Decided (2026-09-26):** the last pushed commit counts as the submission.
  4. **Empty submissions (decided 2026-09-26):** if the candidate never pushed anything beyond the baseline (HEAD equals `baselineSha`), the assessment is still moved to `submitted` and records the baseline SHA. The company sees "Submitted: no changes" on the Delivered card, and reviewers are marked `skipped`, not run, so we never spend a review on an empty repository. `in_progress → expired` stays unused. `expired` is only for invitations never accepted and timed assessments never started (`ready → expired`).
- The collect path is one service shared by web submit, `recruit-me submit` and the deadline job. It is `submitAssessment`'s core, split out, taking a `reason` input.
- Delays longer than Inngest's plan cap (7 days on free) need 02c's re-arming hop. Timed assessments never hit that cap.
- An ops backfill for stuck rows (02c's `ops:send-deadline-jobs --stuck`).

### 4. GitHub access under a timer

**Decided (2026-09-26):** the candidate controls Start. Before Start they are a read-only collaborator. Pressing Start upgrades them to write access, and from that moment they can push.

Collaborator invites need a manual accept on github.com, and under a 90-minute clock that friction would be unfair. So the invite is accepted *before* the clock starts:

1. Provisioning (on accept) invites the candidate at `pull`.
2. The start screen shows "Accept the GitHub invite" until the `member added` webhook arrives (already handled by `apply-member-webhook.ts`). Start stays disabled until then.
3. Start does `PUT /repos/{o}/{r}/collaborators/{login}` with `permission: push`. For an existing collaborator this takes effect immediately, with no second invite. Then it stamps `startedAt` / `dueAt`.
4. At `dueAt` + grace, collect and freeze. Freeze sets the permission back to `pull` (as today).

Consequences to state plainly in the editor and on the candidate start screen:

- The candidate can clone and read the starter code before pressing Start, because the clock covers *writing*, not reading. A brief whose starter code must stay secret until Start would need the "invite at Start, clock from `member added`" variant. That is out of scope for now.
- If the permission upgrade fails (a GitHub outage or rate limit), Start must fail as a whole: no `startedAt`, and the candidate can retry. Order the steps as upgrade, then transition, so a failed upgrade never starts the clock.

Workbench is unaffected. The sandbox clones with the installation token either way, and its write path follows the assessment's status.

### 5. Late work

- Freeze removes write access, so the window for late pushes is the grace period plus freeze latency.
- Push webhooks carry a timestamp. Commits pushed after `dueAt` are flagged `after_deadline` in `assessment_commit`, shown in the Delivered card, and never reviewed as the submission (constraint 3).
- Submit (web or CLI) rejects after `dueAt + grace` with a typed error. 02b's submit claim (a request before the deadline that finalizes after it) still applies, and needs updating from its PR-based verification to the HEAD SHA model.

### 6. Environments

**Decided (2026-09-26):** timed assessments are allowed in every environment. With committed hooks (own-harness 08a), even candidates working locally with their own tools report telemetry. A pure `local` assessment still has at least commits and the collected HEAD.

- **Workbench:** the freeze workflow already terminates the sandbox. Additions: the workbench shows the countdown, and the sandbox can pre-warm in `ready` so Start is instant. `openWorkbench` rejects when the assessment isn't `in_progress`.
- **Own-harness:** the repo token baked into the committed settings already expires relative to the due date. For timed assessments it should key off the new `dueAt` set at Start, not at accept. Telemetry after `dueAt` is still accepted for the late-telemetry grace, as today.

### 7. Candidate surfaces

- The candidate assessment page (`src/app/dashboard/(shell)/assessments/[assessmentId]/`) has three states for timed assessments:
  - **Ready:** the start screen, with the invite-accepted gate and a statement that there is no pausing.
  - **In progress:** a sticky countdown driven by `dueAt`, with 02b's `refresh-at-instant` flipping the view at the deadline.
  - **Submitted:** "Time's up. Your submission was received (commit abc123, 14:32)." The candidate sees only that the submission succeeded, never review results (see 05).
- **No pause (decided 2026-09-26).** Once started, the clock runs to `dueAt`. The start screen says so.
- Warnings at T-15 and T-5 in the web UI (in-page only; email is too slow for a timed window).
- Reminders (`assessment-invitations/07`): "you accepted but haven't started" before the start window closes.
- CLI: `recruit-me status` / `recruit-me time` shows the time remaining.

### 8. Company surfaces

- Assessment lists and the detail page show the timed state: Ready / Started at / Time remaining / Collected on time-up vs Submitted by the candidate.
- `collection_reason` appears on the Delivered card.

## Touch points

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `ready` status (if chosen), `collection_reason` enum + column, commit `after_deadline` flag |
| `src/lib/helpers/assessments/resolve-assessment-transition.ts` | `ready` edges |
| `src/lib/helpers/assessments/resolve-assessment-clock.ts` | format-aware clock (start window vs working window) |
| `src/server/services/assessments/submit-assessment.ts` | extract the shared collect path; `dueAt` guard |
| new `start-assessment.ts` service + candidate action | Start |
| `workers/workflows/assessments/provision-repository.ts` | end at `ready` for timed; invite at `pull` |
| new `workers/workflows/assessments/enforce-deadline.ts` | `sleepUntil` + verify + collect/expire |
| `workers/workflows/assessments/freeze-repository.ts` | unchanged; now also triggered by auto-collect |
| `src/lib/constants/inngest-events.ts`, `workers/workflows/functions.ts` | new events and function |
| candidate + company assessment pages | countdown, states |

## Open questions

None blocking. Deferred:

- **Extending a running clock after a platform outage** (by moving `dueAt`, not pausing): who can do it, and how it's audited.
- **Per-candidate extra time / grace** (see 01).
