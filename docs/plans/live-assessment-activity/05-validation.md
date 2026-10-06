# 05 — Validation

Part of [README](README.md). Covers [01](01-signal-publishing.md) to [04](04-live-refresh-client.md).

Most of this series is timing and lifecycle, which unit tests catch badly and a running stack catches well. So the pure pieces are unit-tested, and the rest is one scripted manual pass.

## Unit tests

Under `tests/unit/assessment-activity/` and `tests/unit/event-stream/`.

| Subject | File | Cases |
|---|---|---|
| Coalescer | `create-signal-coalescer.test.ts` | First signal sends at once. Signals inside the window merge into one trailing frame listing every source. A quiet window sends nothing. Disposing clears the pending trailing frame |
| Mode resolution | `resolve-live-activity-mode.test.ts` | Every tab × stream row in [04](04-live-refresh-client.md)'s table. Hidden and paused always win |
| Stream token | `assessment-activity-stream-token.test.ts` | Mint then authenticate round trip. Expired, tampered and wrong-audience (a simulation call token) tokens get `Unauthorized`. Wrong-assessment and no-longer-in-progress tokens get `Forbidden` |
| Stream reader | `read-event-stream.test.ts` | Caller headers sent with `Accept`. Frames split across chunks. Schema-invalid frames reported as failed. Each outcome (aborted, completed on `done` or body end, failed from an `error` frame, an HTTP status or a lost connection) resolved correctly, from a `ReadableStream` built in the test |
| Bus | `assessment-activity-bus.test.ts` | Publish reaches same-process listeners. Two listeners share one `SUBSCRIBE`, and only the last unsubscribe sends `UNSUBSCRIBE`. Malformed messages are dropped. Publish resolves, rather than rejecting, when Redis rejects. No subscriber connection before the first subscribe. Uses a local `vi.mock("@/server/redis")` with an in-memory pub/sub fake |
| Stream route | `assessment-activity-stream-route.test.ts` | `401` with no token, `401` and `403` from authentication, `429` when rate-limited. A `ready` frame, then a `changed` frame for a signal. Open and abort 100 streams with the bus mocked, then assert every subscribe was matched by an unsubscribe |
| Publish call sites | in each activity's existing test, where one exists | Publishes after a successful write. Doesn't publish on an ignored delivery. Only `ingestClaudeHookEvent` has a test today; the GitHub activities have none |

Following `.claude/rules/testing.md`: nothing is exported for a test's sake. The coalescer, mode resolver and reader are shared helpers that production code imports. The hook itself has no unit test: Vitest runs in `node` without a DOM, as for every other hook, so the manual pass covers it.

## Manual pass

Needs the full stack (`bun run all`), with Redis running for the second half. Per CLAUDE.md, the agent asks the user to start it.

**Setup.** A recorded, own-harness code assessment, accepted and started. The recording is running, and the page is open in one tab.

| # | Do | Expect |
|---|---|---|
| 1 | Open the rail's connect sheet and run the one-liner in the clone | The sheet stays open. Within about 3s of the first `claude` prompt, "Waiting for the first activity…" becomes "Connected — N events received" |
| 2 | Keep prompting with the sheet open | The event count climbs in steps no closer than about 2s apart. The network panel shows one open stream and refreshes that don't overlap |
| 3 | Commit and push from the clone | The Evidence tab's commit count, tiles and the Submit footer's count update within about 3s |
| 4 | Through steps 1–3, watch the recording indicator | It never stops, and no resume gate appears |
| 5 | Switch to the editor for a minute, pushing once, then return | No stream while hidden. One refresh on return shows the push |
| 6 | Stop Hono, and wait 30s with the tab visible | The page polls every 10s. A push isn't seen, because Inngest is down too, but nothing errors |
| 7 | Start Hono again | The stream reconnects within the backoff. A `ready` refresh lands |
| 8 | Repeat steps 1–3 without Redis | Works through in-process delivery alone (single Hono process) |
| 9 | Submit | The page flips to the receipt. No stream left open. Uploads keep draining |

## Load assumptions

Written down so they can be checked against real numbers later:

- **Refresh cost.** About ten indexed reads: the candidate assessment, the dashboard's repository plus four activity tables, and harness activity's count and repository read. At most one per 2s per visible tab while an agent is busy, and one per minute while quiet.
- **Harness count.** `loadHarnessActivity`'s `count()` over `assessment_session_event` filtered on `assessment_id` and `source` uses the `(assessment_id, occurred_at)` index and then filters on `source`. For a long attempt with tens of thousands of events, this is the read most likely to grow. If it shows up in the slow-query log, the fix is an index on `(assessment_id, source)`, which is a schema change for the user to generate, not part of this series.
- **Connections.** One SSE connection per visible in-progress tab, idle apart from 15s heartbeats. One Redis subscription per assessment per Hono process.
