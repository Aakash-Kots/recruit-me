# T3 — Deadline jobs and shared collect path

**PR title:** `feat(assessments): deadline jobs and shared collect path`

Part of [07 — MVP PR split](../07-mvp-pr-split.md). Implements [02 — Clock and enforcement](../02-clock-and-enforcement.md) §3 and §5, for timed assessments only. Evals context: [06](../06-evals.md) §2 (empty submissions are skipped).

## Context

After T2, a timed assessment's clock starts at Start and `dueAt` is stamped, but nothing happens when it runs out. This PR makes time-up real:
- One service, `collectAssessment`, records the default-branch HEAD, moves the row to `submitted` and sends the follow-up events. It serves both the candidate's submit and the deadline job.
- `enforce-deadline.ts` collects the work at `dueAt + grace`.
- `expire-unstarted.ts` expires a timed assessment nobody started by `start_by`.
- Late pushes are flagged on `assessment_commit`, using the server's receive time.
- An ops script re-sends both jobs for rows that slipped through.

What it does **not** ship:
- The countdown, the refresh at the boundary, time-up copy and `collection_reason` on company surfaces → [T4](t4-candidate-countdown.md).
- Deadline enforcement for take-homes, 02c's backfill and invitation-expiry jobs → post-MVP (07, "Carried to post-MVP").
- 02b's submit claim, where a request made before the deadline finalises after it. The grace window stands in for it here.

## Depends on

- **T1:** `AssessmentFormat`, `assessment.format`, `assessment.time_limit_minutes` and `assessment.start_by`, which accept stamps.
- **T2** (merged, PR #112):
  - `AssessmentStatus.Ready`;
  - the `accepted → ready` and `ready → in_progress` edges;
  - `start-assessment.ts`, which stamps `startedAt` and `dueAt`;
  - `INNGEST_EVENT_ASSESSMENT_STARTED`, `assessmentStartedEventSchema` (with `dueAt`), its `InngestEvents` entry, and the after-commit send (id `assessment-started-${id}`). Nothing consumes it yet; this PR adds the consumer;
  - freeze on cancel from `ready`;
  - Start's lost-race rollback: `INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE` and its singleton-free consumer `workers/workflows/assessments/downgrade-collaborator.ts`.
- **R1** (merged, PR #111): `INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED`, sent from today's `submitAssessment` with id `evals-${id}-${sha}` and data `{ assessmentId, headSha }`. This PR moves the send into `collectAssessment` unchanged (07, "the collect path is the one join point").
- **R3** (not landed): when it lands after T3, it fills `timing` for timed rows from `collection_reason`, adds `after_deadline` to its commit select, and switches the judge to the timed dimension set ([R3 "Handoff"](r3-engineering-process-eval.md)).
- **Existing code:**
  - `src/server/services/assessments/submit-assessment.ts`, `transition-assessment.ts`, `accept-assessment.ts` and `helpers.ts`;
  - `src/lib/helpers/assessments/resolve-assessment-transition.ts` and `is-deadline-passed.ts`;
  - `workers/workflows/assessments/freeze-repository.ts`;
  - `workers/activities/assessment-activity/apply-push-webhook.ts` and `ingest-assessment-commits.ts`;
  - `src/server/services/assessment-activity/upsert-commits.ts` and `helpers.ts`.

## Reconciliation with what shipped (read before coding)

- **`submitAssessment` has exactly one caller**, `submitAssessmentWork` in `src/app/dashboard/actions.ts` (around line 443).
  - There is no CLI or Hono submit route. `server/routes/` holds `copilot-ws.ts`, `github-webhooks.ts`, `harness.ts` and `workbench-daemon.ts` only.
  - `docs/plans/candidate-cli/04-submit-command.md` plans `POST /assessments/:assessmentId/submit`, but it is unbuilt. When it lands, it calls `submitAssessment` with a `requestedAt`, like the web action.
- **Today's submit order**, which the extraction must keep:
  1. `findAssessmentForCandidate`.
  2. Refuse unless the status is `in_progress`, before any GitHub read.
  3. `findAssessmentGithubContext`.
  4. Read HEAD via `repos.getBranch`, with errors mapped by `toGithubRestError`.
  5. `submittedAt = new Date()`.
  6. `transitionAssessment(in_progress → submitted)`.
  7. One `inngest.send([...])`, all with `data: { assessmentId }`:
     - `assessment-freeze-${id}`;
     - `assessment-reconcile-${id}-submit`;
     - `workbench-prompts-score-${id}`, only when `isInstrumentedEnvironment`.
  `tests/unit/assessments/submit-assessment.test.ts` covers the event names, the refusal before the GitHub read, and a failed HEAD read leaving the row in progress. Keep all three passing, moved to the collect test where they now belong.
- **`transitionAssessment` is a guarded `UPDATE … WHERE status = expectedFrom`**, not a lock. When zero rows update, it throws `AssessmentNotFoundError` or `AssessmentInvalidTransitionError`. That is how a lost race surfaces.
  - Its input has no `collectionReason`. This PR adds one.
  - `MILESTONE_BY_STATUS` already stamps `closedAt` for `Expired`.
- **There is no unscoped assessment read.** `helpers.ts` has only organization- and candidate-scoped finders and lockers. 02c's `lockAssessmentById` was never built. The jobs need `findAssessmentById`.
- **`AssessmentDeadlinePassedError` already exists** in `src/lib/errors/assessments.ts` (code `ASSESSMENT_DEADLINE_PASSED`), used by `accept-assessment.ts`. Reuse it. Don't add a new error.
- **T2 already answers the "already started" mapping.** When Start's guarded update fails, T2 re-reads the row: `in_progress` is idempotent success, `expired` throws `AssessmentStartWindowClosedError`, and `cancelled` rethrows. Both lost races send the rollback downgrade. T3 needs nothing here.
- **`ASSESSMENT_DEADLINE_GRACE_MS` does not exist.** It was 02b's, and 02b never shipped. This PR adds it.
- **The transition table** (`ALLOWED_TRANSITIONS`) already has `in_progress → expired`, which stays unused (02 §3). It has no `accepted → expired`; this PR adds it, along with `ready → expired`.
- **No function uses `step.sleepUntil` yet.** `cancelOn` appears only in `extract-profile-claims.ts` and `verify-profile-claims.ts`, with `match`.
- **Commit ingest walks history; it does not replay the push.**
  - `apply-push-webhook.ts` loads the `webhook_delivery` row, then calls `ingestAssessmentCommits({ context, qualifiedRef })`, which walks from `readAssessmentCommitWatermark`.
  - `webhook_delivery.received_at` is `defaultNow()` in Postgres: the server's receive time, which the pusher cannot influence.
  - The reconcile path (`reconcile-commits.ts`) has no delivery and no receive time.
  - `AssessmentActivityContext` (`src/lib/types/assessments.ts`) is "all strings, so it crosses a step boundary intact". It has no `dueAt` and no `format`.
- **`upsertAssessmentCommits`** runs `onConflictDoUpdate`, with a sticky `isBaseline`. A column left out of the `set` keeps its first-written value.
- **`baselineSha`** is the last platform commit before the invite: the harness-settings commit, the README commit, or the template head (`provision-repository.ts`). HEAD equal to it means the candidate pushed nothing.

## Collect path

### `collectAssessment`

New file `src/server/services/assessments/collect-assessment.ts`. Signature: `collectAssessment({ assessmentId, reason, database = db }): Promise<SubmittedAssessment>`.
- It does not scope by user. The caller authorises.
- `reason` is `AssessmentCollectionReason`.

Steps:
1. `findAssessmentById`. Throw `AssessmentNotFoundError` when missing. If the status is not `in_progress`, go straight to the loser path (step 5).
2. `findAssessmentGithubContext`. Read HEAD exactly as today, outside any transaction, because it is a network call.
3. `transitionAssessment({ to: Submitted, expectedFrom: InProgress, submissionHeadSha, collectionReason: reason, milestoneAt: new Date() })`.
4. Send the follow-up events after the update (below), then return `{ submittedAt, submissionHeadSha, collectionReason }`.
5. **Loser path.** On `AssessmentInvalidTransitionError`, re-read the row:
   - If it is `submitted` or `completed`, re-send the same deterministic-id events built from the row's `submissionHeadSha` and `environment`, then return the winner's `SubmittedAssessment`.
   - Otherwise rethrow.

The re-send is safe because every id is deterministic and Inngest drops duplicates for 24 hours.

Both callers filter by status before they call collect, so the loser path is only reached two ways:
- **a true race**, where two callers both saw `in_progress`;
- **the deadline job re-collecting its own row.** A job step that retries after its update committed but before its send landed finds the row `submitted` with `collection_reason = time_expired`. `resolveDeadlineCollection` returns `Act` for exactly that case, so collect re-sends.

A web submit whose send fails after commit is **not** recovered: submit keeps today's refusal of any row that isn't `in_progress`. That is today's behaviour, not a regression.

**Follow-up events**, built by a file-local `buildCollectionEvents({ assessmentId, submissionHeadSha, environment })` in the Helpers section:
- freeze, `assessment-freeze-${id}`;
- reconcile, `assessment-reconcile-${id}-submit` (the id is unchanged, so a mixed-version deploy doesn't double-reconcile);
- prompt score when instrumented, `workbench-prompts-score-${id}`;
- `INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED` with id `evals-${assessmentId}-${submissionHeadSha}`, using R1's payload unchanged.

`SubmittedAssessment` (`src/lib/types/assessments.ts`) gains `collectionReason: AssessmentCollectionReason`.

### `submitAssessment` becomes the candidate's gate

`submitAssessment({ userId, assessmentId, requestedAt, database })`:
1. `findAssessmentForCandidate`. Throw `AssessmentNotFoundError` when missing. This is the ownership check.
2. Refuse unless the status is `in_progress`, as today and before any GitHub read.
3. **Timed only:** refuse with `AssessmentDeadlinePassedError` when `isDeadlinePassed({ deadline: dueAt + ASSESSMENT_DEADLINE_GRACE_MS, now: requestedAt })`.
   - Take-homes skip the guard; their enforcement is post-MVP.
   - The same instant is also when the job fires, so from the server's point of view a submit and the job never both run past it.
4. `return collectAssessment({ assessmentId, reason: AssessmentCollectionReason.Submitted, database })`.

It keeps authorisation and the deadline policy, so it is not a pass-through wrapper.

`submitAssessmentWork` passes `requestedAt: receivedAt` from `createAuthenticatedAction`, the way accept and decline already do.

`ASSESSMENT_DEADLINE_GRACE_MS = 2 * 60 * 1000` goes in `src/lib/constants/assessments.ts`. Its JSDoc says it is tolerance for requests in flight at the deadline, not extra working time.

### Empty submission

HEAD equal to `baselineSha` still collects, stores the baseline SHA and moves to `submitted` (02 §3.4). Two consequences:
- R1's `resolve-eval-eligibility.ts` marks every eval run `skipped` (06 §2).
- The Delivered card needs to know, so this PR adds `isEmptySubmission` to it.

A pure helper, `src/lib/helpers/assessments/is-empty-submission.ts`: `isEmptySubmission({ submissionHeadSha, baselineSha })`.
- It is true only when both are non-null and equal.
- A null baseline means "unknown", and that is never reported as empty.

Wiring:
- `loadBusinessAssessment` (`load-assessment.ts`) computes `isEmptySubmission` from the repository row.
- `AssessmentBusinessDetail` gains the field.
- `describeDelivery` gains `isEmptySubmission` on `DescribeDeliveryInput`. When it is true, the Delivered headline reads "Submitted: no changes." ahead of any timing clause.

## Transitions

In `resolve-assessment-transition.ts`, add `Accepted → Expired` and `Ready → Expired`:
- `accepted → expired` covers a timed assessment whose provisioning never finished before `start_by`.
- The provisioning race is already safe:
  - T2's `mark-ready` is a guarded `accepted → ready`. If the row has expired meanwhile, it fails `NonRetriable`.
  - `onFailure`'s `executeMarkProvisioningErrorActivity` is scoped to `accepted`, so it writes nothing.

`transitionAssessment` gains `collectionReason?: AssessmentCollectionReason`, written only when present.

## Jobs

Both functions:
- live in `workers/workflows/assessments/`, one per file;
- set `retries: ASSESSMENT_DEADLINE_JOB_RETRIES` (20, 02c's figure);
- use `singleton: { key: "event.data.assessmentId", mode: "skip" }`, so an ops re-send while the original run sleeps is a no-op;
- use `cancelOn: [{ event: INNGEST_EVENT_ASSESSMENT_FREEZE, match: "data.assessmentId" }]`;
- have an `onFailure` that only logs `[assessments-enforce-deadline]` or `[assessments-expire-unstarted]` with the assessment id. It never writes, so it can't overwrite a completed run's state.

Freeze fires on every submit, collect and cancel, so `cancelOn` saves a wake. It is an optimisation only: both jobs re-read and verify. A job's own freeze send lands in its last step, so a run that acted may show as cancelled rather than completed in the dashboard; the row is what to check.

Both jobs are verifying jobs. The service re-reads the row and acts only if the event still describes it.

### `enforce-deadline.ts` — `enforceAssessmentDeadlineFunction`

- **Id:** `"assessments-enforce-deadline"`.
- **Trigger:** `INNGEST_EVENT_ASSESSMENT_STARTED`, payload `{ assessmentId, dueAt }`, with `dueAt` as an ISO string.
- **Steps:**
  1. `step.sleepUntil("sleep-until-due", dueAt + ASSESSMENT_DEADLINE_GRACE_MS)`. Time limits are capped at 240 minutes (T1), so one sleep is always under Inngest's 7-day cap.
  2. `step.run("collect-at-deadline", () => executeEnforceAssessmentDeadlineActivity({ assessmentId, dueAt }))`.
- **Activity:** `workers/activities/assessments/enforce-assessment-deadline.ts`. It calls the service and wraps errors in `toInngestError`.
- **Service:** `src/server/services/assessments/enforce-assessment-deadline.ts`. `enforceAssessmentDeadline({ assessmentId, dueAt, now, database })` returns an `AssessmentDeadlineJobDecision`:
  1. `findAssessmentById`.
  2. Decide with the pure `resolve-deadline-collection.ts`.
  3. On `Act`, call `collectAssessment({ reason: TimeExpired })`. A cancel that wins the race surfaces as `AssessmentInvalidTransitionError`, which is caught and returned as `AlreadySettled`.
  4. On `NotYetDue`, throw `AssessmentDeadlineJobEarlyError`, which `toInngestError` leaves retriable. A wake that is milliseconds early because of clock skew lands after the target on its first retry.

`resolveDeadlineCollection({ status, format, collectionReason, rowDueAt, eventDueAt, now })` decides, in this order:
- **`Stale`**: the row is not timed, or its `dueAt` differs from the event's (a defensive guard, since the MVP has no extensions);
- **`Act`**: the status is `submitted` and `collectionReason` is `time_expired`. This is the job's own earlier attempt, re-run so collect's loser path re-sends the follow-up events;
- **`AlreadySettled`**: the status is not `in_progress`;
- **`NotYetDue`**: `now < dueAt + grace`;
- **`Act`**: otherwise.

### `expire-unstarted.ts` — `expireUnstartedAssessmentFunction`

- **Id:** `"assessments-expire-unstarted"`.
- **Trigger:** `INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED`, payload `{ assessmentId, startBy }`. `accept-assessment.ts` sends it after commit for timed rows, with id `assessment-start-window-${assessmentId}`, beside the existing provision send.
- **Target:** `startBy + ASSESSMENT_DEADLINE_GRACE_MS`, not `startBy` as 07's first draft said.
  - T2's Start checks `now < start_by` against its request time. The grace lets a Start that passed that check finish `addCollaborator(push)` and its transition before expiry acts.
  - Without it, expiry and freeze can land between Start's permission upgrade and its transition, leaving push access on an expired row.
  - If expiry still wins, Start re-reads `expired` and sends T2's rollback, `INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE`, which returns the candidate to `pull`. A second freeze would not: `freeze-repository.ts` is a `skip` singleton per assessment, and an instrumented freeze is still sleeping in `await-late-telemetry`. Expiry needs no change for this.
- **Sleep cap.** `start_by` can be the invitation's `expiresAt`, up to `ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS = 30` days, and even a 168-hour window plus grace exceeds the free plan's 7-day sleep cap. So the run hops inside itself:
  1. `const fromMs = await step.run("read-clock", () => Date.now())`. This is memoised, so every replay sees the same value.
  2. Loop over `listSleepHops({ fromAt, untilAt, maxSleepMs: INNGEST_MAX_EVENT_DELAY_MS - INNGEST_EVENT_DELAY_SAFETY_MARGIN_MS })`, calling `step.sleepUntil(\`sleep-until-${hop.toISOString()}\`, hop)` for each hop.
  3. The step ids key on the instant, never on a loop index (inngest rules).
  The constant names are 02b's, so 02c can reuse them. This is simpler than 02c's event hops because the loop lives inside one run.
- **Then:** `step.run("expire-if-unstarted", () => executeExpireUnstartedAssessmentActivity({ assessmentId, startBy }))`.
- **Service:** `src/server/services/assessments/expire-unstarted-assessment.ts`. `expireUnstartedAssessment({ assessmentId, startBy, now, database })`:
  1. Decide with `resolveUnstartedExpiry({ status, format, rowStartBy, eventStartBy, now })`, which returns the same decision enum. `Act` requires the status to be `accepted` or `ready`.
  2. `transitionAssessment({ to: Expired, expectedFrom: <observed status>, milestoneAt: now })`. A Start that wins the race surfaces as an invalid transition, which is returned as `AlreadySettled`.
  3. After the update, `inngest.send` the freeze with id `assessment-freeze-${assessmentId}`, as `cancel-assessment.ts` does.
- **Freeze on `accepted`** is a no-op when no repository row exists yet. See Open questions for the gap this leaves.

### Wiring

- **`src/lib/constants/inngest-events.ts`:** `INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED = "assessment/start-window.opened"`. T2 already declared `INNGEST_EVENT_ASSESSMENT_STARTED`.
- **`src/lib/schemas.ts`:** `assessmentStartWindowOpenedEventSchema`: `{ assessmentId, startBy: z.iso.datetime() }`, with its `z.infer` type. T2's `assessmentStartedEventSchema` already carries `dueAt`.
- **`workers/workflows/inngest-client.ts`:** add START_WINDOW_OPENED to `InngestEvents`.
- **`workers/workflows/functions.ts`:** register both functions.
- **Clock comparisons stay in JS**, on Drizzle-read values (07). No SQL `now()`, which sidesteps 02c's timestamp-zone question.

## Late work

`assessment_commit.after_deadline` is set from the push delivery's `received_at`, never from author or committer dates or the payload's timestamps.

1. `AssessmentActivityContext` gains `timedDueAt: string | null`. It is ISO, and null for take-homes and unstarted rows. `selectActivityContext` selects `assessment.format` and `assessment.dueAt`, and `toActivityContext` fills the field.
2. `ingestAssessmentCommits` gains `receivedAt: Date | null`.
   - `apply-push-webhook.ts` passes `delivery.receivedAt`.
   - `reconcile-commits.ts` passes `null`, meaning not late.
3. The pure `resolve-commit-after-deadline.ts`: `isCommitAfterDeadline({ timedDueAt, receivedAt })`. It is true only when both are present and `isDeadlinePassed({ deadline: timedDueAt, now: receivedAt })`. Every commit a walk stores takes that one value.
4. `IngestedAssessmentCommit` gains `isAfterDeadline`. `upsertAssessmentCommits` inserts it but leaves it out of the conflict `set`, so the first sighting wins. A later walk that re-covers older commits can't re-flag them.

Commits pushed inside the grace are part of the collected HEAD but still flagged, as 07 requires. Anything pushed after collection is never evaluated, because evals read `submissionHeadSha`.

**Known gaps:**
- A commit first stored by reconcile (a missed webhook) is never flagged. Decided: leave it unflagged. `committedAt` is set by the author, so a fallback could only ever be a hint.
- `received_at` is written by the DB default, so the JS comparison assumes the same UTC convention Drizzle reads with (02c's open question).

## Ops

New file `scripts/ops/send-deadline-jobs.ts`, with package script `"ops:send-deadline-jobs": "bun scripts/ops/send-deadline-jobs.ts"`. It follows `run-evals.ts`: `parseArgs`, top-level await, a service call, `inngest.send`, and a `console.table` of what it sent.
- **`--stuck`:** calls `listStuckTimedAssessments({ now })`. That service selects timed rows in `accepted`, `ready` or `in_progress` and filters them in JS:
  - `in_progress` past `dueAt + grace` → re-send STARTED;
  - `accepted` or `ready` past `startBy + grace` → re-send START_WINDOW_OPENED.
- **`--assessment <id>`:** the same, for one row.
- Ids are `${base}-ops-${Date.now()}`, so a re-send within Inngest's 24-hour dedup window still enqueues.
- The target is in the past, so the sleep returns at once and the verifying service acts or exits. Singleton skip drops the re-send if the original run is still alive.

## Schema changes

```ts
// enum
export const assessmentCollectionReasonEnum = pgEnum(
  "assessment_collection_reason",
  ["submitted", "time_expired"],
);

// assessment
collectionReason: assessmentCollectionReasonEnum("collection_reason"),

// assessment_commit
afterDeadline: boolean("after_deadline").notNull().default(false),
```

- The TS enum `AssessmentCollectionReason { Submitted = "submitted", TimeExpired = "time_expired" }` goes in `src/lib/enums/assessments.ts`.
- `toAssessmentCollectionReason` goes in `src/lib/helpers/assessments/to-assessment-collection-reason.ts`, like `to-assessment-status.ts`.
- Rows submitted before this PR keep a null `collection_reason`. Readers treat null as `Submitted`. There is no backfill and no CHECK.
- Rebase onto `main` before generating, and never generate on two branches at once (07 working rules).

> After editing `src/server/db/schema.ts`, the user runs `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `assessment_collection_reason` enum, `assessment.collection_reason`, `assessment_commit.after_deadline` |
| `src/lib/enums/assessments.ts` | `AssessmentCollectionReason`, `AssessmentDeadlineJobDecision` |
| `src/lib/constants/assessments.ts` | `ASSESSMENT_DEADLINE_GRACE_MS`, `ASSESSMENT_DEADLINE_JOB_RETRIES` |
| `src/lib/constants/inngest.ts` | **new**: `INNGEST_MAX_EVENT_DELAY_MS`, `INNGEST_EVENT_DELAY_SAFETY_MARGIN_MS` |
| `src/lib/constants/inngest-events.ts` | `INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED` |
| `src/lib/schemas.ts`, `workers/workflows/inngest-client.ts` | the START_WINDOW_OPENED payload |
| `src/lib/types/assessments.ts` | `SubmittedAssessment.collectionReason`, `AssessmentActivityContext.timedDueAt`, `IngestedAssessmentCommit.isAfterDeadline`, `AssessmentBusinessDetail.isEmptySubmission`, `DescribeDeliveryInput.isEmptySubmission`, service input types |
| `src/lib/helpers/assessments/resolve-assessment-transition.ts` | `accepted → expired`, `ready → expired` |
| `src/lib/helpers/assessments/resolve-deadline-collection.ts`, `resolve-unstarted-expiry.ts`, `resolve-commit-after-deadline.ts`, `is-empty-submission.ts`, `to-assessment-collection-reason.ts` | **new**, pure |
| `src/lib/helpers/common/list-sleep-hops.ts` | **new**, pure |
| `src/lib/helpers/assessments/describe-delivery.ts` | "Submitted: no changes." |
| `src/server/services/assessments/collect-assessment.ts` | **new** |
| `src/server/services/assessments/submit-assessment.ts` | ownership, status and timed-deadline guard, then `collectAssessment` |
| `src/server/services/assessments/transition-assessment.ts` | `collectionReason` input |
| `src/server/services/assessments/helpers.ts` | `findAssessmentById` |
| `src/server/services/assessments/enforce-assessment-deadline.ts`, `expire-unstarted-assessment.ts`, `list-stuck-timed-assessments.ts` | **new** |
| `src/server/services/assessments/accept-assessment.ts` | send START_WINDOW_OPENED after commit for timed |
| `src/server/services/assessments/load-assessment.ts` | `isEmptySubmission` |
| `src/app/dashboard/actions.ts` | `submitAssessmentWork` passes `requestedAt: receivedAt` |
| `workers/workflows/assessments/enforce-deadline.ts`, `expire-unstarted.ts` | **new** |
| `workers/activities/assessments/enforce-assessment-deadline.ts`, `expire-unstarted-assessment.ts` | **new** |
| `workers/workflows/functions.ts` | register both |
| `src/server/services/assessment-activity/helpers.ts`, `upsert-commits.ts` | `timedDueAt` on the context; insert-only `after_deadline` |
| `workers/activities/assessment-activity/apply-push-webhook.ts`, `ingest-assessment-commits.ts`, `reconcile-commits.ts` | thread `receivedAt` |
| `scripts/ops/send-deadline-jobs.ts`, `package.json` | **new** ops script |

## Verification

1. **`bun run check`** passes. `tsc` flags every `SubmittedAssessment`, `AssessmentActivityContext` and `IngestedAssessmentCommit` construction that needs the new fields.
2. **Vitest** (`tests/unit/assessments/`):
   - `collect-assessment.test.ts`, moved from `submit-assessment.test.ts`, with its existing cases:
     - the event set for local vs instrumented, now including evals-requested;
     - no GitHub read unless the row is `in_progress`;
     - a failed HEAD read leaves the row alone;
     - **the race:** two callers, where the second's transition throws invalid-transition, the re-read shows `submitted`, and it returns the winner's SHA and reason and re-sends identical event ids;
     - a loser that finds `cancelled` rethrows.
   - `submit-assessment.test.ts`, slimmed down:
     - not found for another candidate's row;
     - `AssessmentDeadlinePassedError` at exactly `dueAt + grace` and not a millisecond before;
     - take-homes are never guarded;
     - it delegates with `reason: Submitted`.
   - `resolve-deadline-collection.test.ts` and `resolve-unstarted-expiry.test.ts`: every decision, including a mismatched `dueAt`/`startBy` → `Stale` and a take-home → `Stale`.
   - `resolve-commit-after-deadline.test.ts`: null `receivedAt`, null `timedDueAt`, exactly at `dueAt`, and inside the grace (flagged).
   - `is-empty-submission.test.ts`: equal, different, null baseline.
   - `resolve-assessment-transition.test.ts`: the two new edges; `invited → expired` still refused.
   - `describe-delivery.test.ts`: the empty-submission headline.
   - `tests/unit/common/list-sleep-hops.test.ts`: a target inside one hop, exactly at the cap, and 30 days away. Hops are ascending, end at the target, and none is more than the cap apart.
3. **Manual, with the user's running stack.** Ask the user to start it, and to set a 2-minute test limit through the brief (or temporarily lower the T1 preset):
   1. Start, push once, and wait. At `dueAt + 2 min`:
      - the Inngest dev server shows `assessments-enforce-deadline` complete;
      - the row is `submitted` with `collection_reason = time_expired`;
      - the collaborator drops to read and the freeze run is complete.
   2. Push during the 2-minute grace. The commit is part of the collected HEAD, and `after_deadline` is true.
   3. Submit by hand before time-up. The row reads `collection_reason = submitted`, and the enforce run is cancelled by the freeze event (or exits `AlreadySettled`).
   4. Submit from a tab left open past `dueAt + grace`. The page shows "The deadline for this assessment has passed".
   5. Accept and don't start, with a 1-hour start window. At `start_by + 2 min` the row is `expired` with `closedAt` stamped.
   6. Kill the Inngest dev server across a deadline, restart it, and run `bun run ops:send-deadline-jobs --stuck`. The stuck row collects.

## Known gaps

- **An expired `accepted` row whose provisioning finishes afterwards.** `mark-ready` fails, and freeze was a no-op because there was no repository row yet. The repository stays at `pull` with status `provisioned`, so the candidate keeps read access to a dead assessment. Decided: accept the gap. It is read-only, and the start window is at least an hour, so provisioning has to be badly stuck to reach it.
- **Reconcile-first commits are never flagged late** (see Late work).
- **A web submit whose send fails after commit** is not recovered (see Collect path).

## Open questions

- **`cancelOn` on a future-dated sleep** is assumed to cancel a sleeping run. Manual step 3 checks this. If it doesn't hold, the verifying exit still makes it harmless.
