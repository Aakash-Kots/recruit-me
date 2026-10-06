# 01 — Signal publishing

Part of [README](README.md). Publishes onto the bus in [02](02-signal-bus.md).

Every place that writes something the candidate's working screen reads announces that it did, naming the assessment. That announcement is all this doc adds to the write paths.

## What counts as a change

A signal goes out when a write could change what the candidate's page shows:

| Source | Written by | Shown on the page as |
|---|---|---|
| GitHub | the `apply-*` webhook activities and the reconcile activities | Evidence tiles, size distribution, commit counts on the tab and Submit footer, the capture-config change line |
| Harness | `ingestClaudeHookEvent` | The rail card's event count, and the flip from "Waiting for first activity" to "Connected" |

The payload says which source it was and nothing else. The page doesn't use the source to decide what to fetch, because a refresh re-reads everything. It's there for logging and for the coalescing in [03](03-activity-stream.md).

## The publish function

`publishAssessmentActivitySignal`, exported from the bus module `src/server/assessment-activity-bus.ts` ([02](02-signal-bus.md)). Call sites import it directly. A separate service in front of it would only forward the call.

```ts
/** Announce that an assessment's activity changed, without ever failing the caller. */
export async function publishAssessmentActivitySignal({
  assessmentId,
  source,
}: PublishAssessmentActivitySignalInput): Promise<void>
```

- **Enum:** `AssessmentActivitySignalSource` in a new `src/lib/enums/assessment-activity.ts`, with `Github = "github"` and `Harness = "harness"`. It's TS-only, never stored, so it has no `pgEnum`.
- **Channel:** `toAssessmentActivityChannel(assessmentId)` returns `assessment-activity:<assessmentId>`. The prefix is `ASSESSMENT_ACTIVITY_SIGNAL_CHANNEL_PREFIX` in a new `src/lib/constants/assessment-activity.ts`. The helper lives in `src/lib/helpers/assessment-activity/assessment-activity-channel.ts`, beside its inverse `fromAssessmentActivityChannel`, because publishing builds the name and the bus's message handler reads it back.
- **Message:** JSON matching `assessmentActivitySignalSchema` in `src/lib/schemas.ts`: `{ source }`. The assessment is in the channel name, so it isn't repeated in the body.
- **Delivery:** in-process listeners first, then Redis. See [02](02-signal-bus.md).
- **Never throws.** A failing local listener is logged with the assessment id. A Redis rejection is swallowed without a log line, because `redis.ts` already logs the first error of each outage and a hook-heavy attempt would flood the log. Ingest correctness never depends on the page hearing about it.
- **Never waits on Redis.** The shared `redis` client runs with `enableOfflineQueue: false`, so a publish while Redis is down rejects at once instead of queueing. The function still adds no measurable latency to a caller that awaits it.

No `import "server-only"` and no Next.js APIs, so both Hono and the Inngest workers can import it.

## Call sites

### GitHub

The webhook workflow (`workers/workflows/github/process-webhook-delivery.ts`) doesn't know which assessment a delivery belongs to. Only the activities resolve it, through `findAssessmentActivityContext`. So each activity publishes after its write returns, using `context.assessmentId`:

| Activity | Publishes after |
|---|---|
| `apply-push-webhook.ts` | `ingestAssessmentCommits` |
| `apply-pull-request-webhook.ts` | its pull request upsert |
| `apply-pull-request-review-webhook.ts` | its review upsert |
| `apply-check-run-webhook.ts` | its check run upsert |
| `apply-check-suite-webhook.ts` | its check run upserts |
| `reconcile-commits.ts` | the reconcile completing |
| `reconcile-pull-requests.ts` | the reconcile completing |

- **After any write, not only a changing one.** No upsert can say whether a row actually changed: the counts are rows sent, and the pull request upsert returns the id even when the row was already current. So each activity publishes on every path past its early `false` returns, and the reconciles publish whenever they complete. They run on submit and on the overdue sweep, when no stream is usually listening. An extra signal costs one coalesced refresh at most.
- **After the write, not inside it.** The upsert services in `src/server/services/assessment-activity/` can run inside a transaction. A signal sent before the commit would make the page re-read before the row is visible. That's harmless but wasted, and it would show stale numbers until the next signal. Publishing at the activity level, after the service returns, is always after commit.
- **Ignored deliveries publish nothing.** A tag push, a branch deletion, or a repository that isn't an assessment's returns `false` before any write, so the call never runs.
- **Retries publish again.** Inngest retrying a step re-runs its activity, and the publish with it. A duplicate signal costs one coalesced refresh at most.

### Harness

`src/server/services/harness/ingest-claude-hook-event.ts` publishes with `source: Harness` beside the existing `void sendActivityMetricsRollup(...)` at the end of the function. That branch already runs after `db.transaction` commits and only when `result.acceptedCount > 0`, which is exactly the condition needed.

- **Not awaited on the hook's path.** The hook route (`server/routes/harness.ts`) holds the candidate's Claude turn open until it answers, and the P3 hot-path work trimmed that round trip on purpose. The call is `void publishAssessmentActivitySignal(...)`. It never rejects, so there is no unhandled promise.
- **Duplicates and rejections publish nothing.** A replayed event (`duplicateCount`) changes no count, so no signal goes out.
- **Dropped hooks publish nothing.** The route returns before ingest for a Cursor replay, or for a push-token hook once capture is committed, so nothing is ingested and nothing is published.
- **Blocked prompts publish nothing.** An unrecorded prompt in a timed attempt is only captured, marked blocked, and never reaches `ingestClaudeHookEvent`. That's correct: it isn't counted on the page either.

## What isn't published

- **Writes from the editor extension, the capture CLI's raw capture, snapshots and transcripts.** None of them change a number on the candidate's page today. If one starts to, its write site adds a publish then.
- **Status changes** (submit, collect, time-up). See the README's open question 1. If adopted, `AssessmentActivitySignalSource` gains `Status`, and the submit and collect paths publish after their status update.

## Done when

- Every row in the call-site table publishes exactly once per successful write, and never for an ignored delivery or a duplicate hook.
- Stopping Redis mid-attempt doesn't change a single hook response, and adds no latency to it.
- A publish that throws is logged and the activity still returns its normal result.
