# 04 — Live refresh client

Part of [README](README.md). Reads the stream in [03](03-activity-stream.md).

A component on the candidate's page that renders nothing. It decides when the page should soft-refresh: when the tab comes back, when the stream says something changed, and on a timer when the stream can't be trusted.

## Where it mounts

`LiveAssessmentActivity` in `src/app/dashboard/(shell)/assessments/[assessmentId]/components/live-assessment-activity.tsx`, rendered by `CandidateAssessmentBody` in `candidate-assessment-panel.tsx` when:

- `detail.kind === AssessmentKind.Code`, and
- `detail.status === AssessmentStatus.InProgress`.

These are the only screens with live numbers. A simulation has no repository or harness, and a submitted attempt's numbers are frozen. When a refresh brings back a status that's no longer in progress, the component unmounts, and its stream and timers go with it.

**Its props are `{ assessmentId }` and nothing else.** Every refresh re-renders `CandidateAssessmentBody` with a new `serverNow` and a new `detail` object. If anything that changes per render reached the hook's effect dependencies, each refresh would reopen the stream. The new stream's `ready` frame would trigger another refresh, and the page would loop forever. Keeping the props to one stable string rules that out by construction.

The logic lives in `useLiveAssessmentActivity({ assessmentId })` in `src/hooks/use-live-assessment-activity.ts`. The component exists only so a server component can mount it, like `RefreshAtInstant`.

## Modes

The hook is always in one of three modes, resolved by a pure helper, `resolveLiveActivityMode`, in `src/lib/helpers/assessment-activity/resolve-live-activity-mode.ts`:

| Tab | Stream | Mode | Refreshes |
|---|---|---|---|
| Hidden | any | `Idle` | Never. No stream is held and no timers run |
| Visible, submission in flight | any | `Idle` | Never, so no refresh swaps in the receipt before the submission scene has played |
| Visible | Open | `Streaming` | On every `ready` and `changed` frame, plus a safety refresh every `ASSESSMENT_ACTIVITY_SAFETY_REFRESH_MS` (60s) |
| Visible | Connecting, Down, or Forbidden | `Polling` | Every `ASSESSMENT_ACTIVITY_POLL_INTERVAL_MS` (10s) |

Transitions:

- **Hidden → visible:** refresh once at once, then open the stream. This alone fixes the common case: the candidate tabs back from their editor and sees current numbers.
- **Visible → hidden:** abort the stream and clear every timer.
- **Stream drops:** move to `Polling` and reconnect with backoff (see below). The next `ready` moves back to `Streaming` and refreshes, which repairs anything missed while down.

`AssessmentActivityStreamStatus` (`Connecting`, `Open`, `Down`, `Forbidden`) and `LiveActivityMode` (`Idle`, `Streaming`, `Polling`) go in `src/lib/enums/assessment-activity.ts`.

### Pausing for a submission

Once `submitWork` succeeds the attempt is `submitted`, so any refresh would swap in the receipt and cut the submission scene short; the footer only refreshes on the scene's delivered beat. The footer and this component sit in different subtrees, so `useAssessmentSubmissionStore` (`src/stores/assessment-submission-store.ts`) carries the in-flight assessment id. `SubmitAssessmentFooter` sets it on confirm and clears it if the submit fails. While it matches, the mode is `Idle`. On success it stays set until the receipt unmounts this component.

### Why a safety refresh while streaming

Publishing is best-effort by design ([01](01-signal-publishing.md)). A Redis blip, or a writer on another Hono instance with no Redis ([02](02-signal-bus.md)), can lose a signal. Refreshing once a minute while visible caps how long a lost signal stays wrong, for about ten queries a minute.

## Refreshing

- **The refresh is a soft refresh:** `router.refresh()` inside `startTransition`. The current screen stays painted until the new payload arrives. No `loading.tsx` skeleton shows, because a refresh isn't a navigation.
- **One at a time.** While the transition is pending, a new trigger only sets a `hasPendingTrigger` ref. When the transition settles, one more refresh runs if that ref is set. A burst never stacks refreshes, and the last change in a burst is never dropped.
- **Any refresh resets the poll and safety timers,** so a page that just refreshed on a signal doesn't refresh again on a timer straight after.
- **Mount doesn't refresh.** The page was just rendered, and the `ready` frame covers the gap before the stream opened. Becoming visible again, or a submission pause ending, does refresh.

## Reading the stream

`useEventStream` can't be used as it is:

- It sends no headers, and the token goes in `Authorization` ([03](03-activity-stream.md)).
- It deliberately never reconnects, because its callers re-run a paid pipeline on connect. This stream costs two cheap reads to open, so it should reconnect.

So the frame-reading loop inside `useEventStream` moves into a shared helper:

```ts
/** Read an SSE response frame by frame, validating each payload, until it ends or the signal aborts. */
export async function readEventStream<TData>(input: ReadEventStreamInput<TData>): Promise<EventStreamReadOutcome>
```

- It lives in `src/lib/helpers/event-stream/read-event-stream.ts`, next to `parseEventStreamFrames` and `decodeEventStreamMessage`, which it already uses. It's bundle-safe: only `fetch` and streams.
- It takes `{ url, headers, schema, signal, onMessage }`. `onMessage` hears only validated payloads. A `done` frame, an `error` frame or an unreadable frame ends the read instead, and the function resolves with how the stream ended: completed, failed (with the HTTP status when it could not be opened), or aborted.
- `useEventStream` becomes a thin effect around it, with its behaviour unchanged.
- The new hook calls it in a loop, as described below.

## Connecting and reconnecting

Each connect attempt:

1. Call `mintAssessmentActivityStreamToken({ assessmentId })`. If it fails with `ASSESSMENT_ACTIVITY_STREAM_UNAVAILABLE_CODE`, the attempt ended, so treat it like a `403`. On any other failure, treat the stream as `Down` and back off.
2. Call `readEventStream` with the minted `streamUrl` and `Authorization: Bearer <token>`.
3. Act on the outcome:

| Outcome | Then |
|---|---|
| Aborted | Nothing. The tab was hidden or the component unmounted |
| `401` | Mint again and reconnect at once, once. A second `401` in a row falls through to backoff |
| `403` | `Forbidden`: stop reconnecting and stay on `Polling`. The attempt most likely ended, so the next poll brings back the receipt and unmounts this component |
| Failed, or ended without abort | `Down`: reconnect after backoff |

- **Backoff:** `ASSESSMENT_ACTIVITY_RECONNECT_BASE_MS` (1s) doubling to `ASSESSMENT_ACTIVITY_RECONNECT_MAX_MS` (30s), with `ASSESSMENT_ACTIVITY_RECONNECT_JITTER_RATIO` (0.25), the same shape as the copilot socket's. It resets on every `ready`.
- **`online` event:** reconnect at once instead of waiting out the backoff.
- **One `AbortController` per connection,** aborted on hide, unmount, and before every reconnect, so there is never more than one open stream per tab.

## What survives a refresh

The point of the series is that the candidate never has to reload. That only holds if a soft refresh leaves everything they're in the middle of alone. Each item below keeps its state because it's a client component at the same position in the tree before and after:

| State | Where it lives | After a refresh |
|---|---|---|
| Screen and camera capture, and pending segment uploads | `AssessmentRecordingSession` → `useSegmentedRecorder`, above every status screen | Keeps recording. The clock offset was read once at mount and doesn't move |
| Resume gate and interruption alerts | `AssessmentRecordingHost` | Unchanged. They depend on recorder status, not on server props |
| Brief or Evidence tab | `Tabs` with `defaultValue` (uncontrolled) | Stays on the tab the candidate picked |
| Open Details sheet on a rail card | `WorkToolDetailsSheet` | Stays open, with its contents updated underneath |
| A minted connect command, and the chosen provider | `ConnectFlow` and `ManualConnect` state | Kept until the first event lands. Then `ManualConnect` swaps to `ConnectedStatus` as designed, the change this series exists to show live |
| Submit confirm dialog and phase | `SubmitAssessmentFooter` state | Kept. The countdown re-bases on the new `serverNow` through `useServerNow`, without jumping |
| Scroll position | browser | Kept. `router.refresh()` doesn't scroll |

A component that needs a remount to pick up new props would break the "Details sheet stays open" row. None do today. Anything added later to the working screen has to keep holding.

## Done when

- With the tab visible, a push to the candidate's repository updates the Evidence tiles and the commit count within about 3 seconds, with no reload, while the recording indicator stays on.
- The connect card goes from "Waiting for first activity" to "Connected · N events" within about 3 seconds of the first hook, with the sheet still open.
- Hiding the tab closes the stream (visible in the network panel). Showing it refreshes once and reopens it.
- Stopping Hono makes the page poll every 10s. Starting it again reconnects within the backoff and goes back to streaming.
- Submitting the attempt flips the page to the receipt and leaves no stream open.
