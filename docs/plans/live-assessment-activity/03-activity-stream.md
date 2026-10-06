# 03 — Activity stream

Part of [README](README.md). Listens on the bus in [02](02-signal-bus.md); consumed by the page in [04](04-live-refresh-client.md).

A Server-Sent Events endpoint on Hono that holds one connection per open candidate tab. It sends a `changed` frame when the assessment's activity changes, merging bursts into one frame.

## Why SSE on Hono

- **One-way is enough.** The page only listens. SSE is plain HTTP, with no upgrade and no frame protocol to version.
- **The helper already exists.** `src/server/streaming/create-event-stream-response.ts` wraps an async generator as an SSE response with 15s heartbeats. It was written without Next.js imports so Hono could host it.
- **Hono holds long connections already.** `server/index.ts` sets `idleTimeout: 0`, so Bun doesn't reap a quiet stream. The copilot and simulation-call websockets already connect browsers to it.
- **The browser can already reach it.** `NEXT_PUBLIC_API_URL` names the origin, and the `/api/*` CORS rule already allows `FRONTEND_URL`.
- **Not a Next.js route handler.** On Vercel, a function held open for a whole attempt runs into duration limits and bills for the wait.

## Route

`server/routes/assessment-activity-stream.ts`, mounted in `server/index.ts` as `app.route("/api/assessments", assessmentActivityStreamRoutes)`.

```text
GET /api/assessments/:assessmentId/activity/stream
Authorization: Bearer <activity stream token>
Accept: text/event-stream
```

| Response | When |
|---|---|
| `200` SSE | Token valid, assessment is the candidate's and in progress |
| `401` | Token missing, malformed, bad signature, or expired |
| `403` | Token is for a different assessment than the path, the candidate no longer owns it, or it's not in progress |

The client treats `401` as "mint a new token and reconnect", and `403` as "stop and stay on polling". See [04](04-live-refresh-client.md).

## Frames

All frames go through `encodeEventStreamFrame`, with event names from a new `AssessmentActivityStreamEvent` enum in `src/lib/enums/assessment-activity.ts`.

| Event | Data | When |
|---|---|---|
| `ready` | `{ event: "ready" }` | Once the subscription is live. The client refreshes on it, to cover anything written between the page's render and the stream opening |
| `changed` | `{ event: "changed", sources: AssessmentActivitySignalSource[] }` | At most once per coalescing window, listing every source seen in that window |
| `: ping` comment | — | Every 15s from the existing helper, so proxies and the cloudflared tunnel keep the socket |

The generator never returns on its own. It ends when the client disconnects, or when the server shuts down. `createEventStreamResponse` writes a `done` frame whenever a generator returns, but here that only happens after an abort, when the write goes nowhere.

Payload schemas live in `src/lib/schemas.ts` (`assessmentActivityStreamMessageSchema`), so the client validates every frame the way `useEventStream` does. The client validates only a frame's `data:` line, so the event name is repeated inside the payload as the union's discriminator, as `searchStreamMessageSchema` does.

## Coalescing

A single Claude turn fires a hook for every tool call, so harness signals arrive in bursts of several per second. Each refresh re-runs the page's loaders, roughly ten queries. So the stream merges signals:

- **Leading edge plus trailing edge, per connection.** The first signal after a quiet period is sent at once, so a lone push or the first hook feels instant. Signals during the next `ASSESSMENT_ACTIVITY_COALESCE_MS` (2,000ms) are merged into one trailing `changed` frame at the end of the window.
- **At most one frame per window,** whatever the signal rate. A candidate whose agent is busy for ten minutes causes at most 300 refreshes, and fewer while the tab is hidden, since the stream is closed then ([04](04-live-refresh-client.md)).
- **Per connection, not per assessment.** Coalescing state lives in the generator, so two tabs don't share timers. That keeps teardown trivial.
- **A pure helper.** The window logic is `createSignalCoalescer` in `src/lib/helpers/assessment-activity/create-signal-coalescer.ts`. It takes the timer functions as input, so it can be unit-tested with a fake clock and no route ([05](05-validation.md)).

## Teardown

This is the part that can leak, so it's written down explicitly.

`createEventStreamResponse` checks `signal.aborted` only after the generator yields. This generator mostly sits waiting for the next bus signal, so on a client disconnect it would never yield, never return, and never unsubscribe. So:

- The generator subscribes with `subscribeAssessmentActivity`, and adds an `abort` listener on the request's signal, `c.req.raw.signal`.
- The `abort` listener resolves the pending wait with a sentinel, so the generator `return`s.
- A `finally` in the generator calls the unsubscribe function and clears the coalescer's timer.

The test in [05](05-validation.md) opens and aborts 100 streams against the route, and asserts every subscribe was matched by an unsubscribe.

## Stream token

The stream is on another origin from the app, so the Better Auth session cookie doesn't authenticate it. It copies the copilot socket's pattern instead: a short-lived HMAC token minted by a server action and verified by Hono.

### Minting

- **Server action:** `mintAssessmentActivityStreamToken({ assessmentId })` in `src/app/dashboard/actions.ts`, next to `mintHarnessPushToken`.
- **Service:** `src/server/services/assessment-activity/mint-activity-stream-access.ts`. It loads the assessment for the candidate (`findAssessmentForCandidate`), throws `AssessmentNotFoundError` when it isn't theirs, and throws a typed error when it isn't in progress.
- **Returns** `{ token, streamUrl, expiresAt }`. `streamUrl` is built in the service from `NEXT_PUBLIC_API_URL` and `ASSESSMENT_ACTIVITY_STREAM_ROUTE_PREFIX`, so the client never assembles it.

### Token format

- **Sign and verify:** the shared `signHmacToken` / `verifyHmacToken` in `src/lib/helpers/common/hmac-token.ts`, as the simulation call, harness and AI key tokens do. It uses Web Crypto HMAC-SHA-256, so the same module signs in Next.js and verifies in Bun. No token module of its own.
- **Key:** `BETTER_AUTH_SECRET`, as copilot does. No new env var.
- **Audience:** `aud` is the literal `ASSESSMENT_ACTIVITY_STREAM_TOKEN_AUDIENCE`, so a copilot, harness or simulation token signed with the same secret fails schema validation and is refused.
- **Claims:** `{ aud, assessmentId, userId, expiresAt }`, validated by `assessmentActivityStreamTokenPayloadSchema` in `src/lib/schemas.ts`. `expiresAt` is epoch milliseconds, the field `verifyHmacToken` checks.
- **Lifetime:** `ASSESSMENT_ACTIVITY_STREAM_TOKEN_TTL_MS` (15 minutes). It only gates opening a stream. An open stream outlives its token. The client mints a fresh token for every reconnect, so expiry never shows up as a failure.

### Verifying

`server/lib/helpers/assessment-activity/authenticate-activity-stream.ts`:

1. Verify the token: signature, `aud`, `expiresAt`, and that the path's `assessmentId` matches the claim.
2. Re-read the assessment, and confirm the claimed user still owns it and it's still in progress.

Step 2 is one indexed read per connection, not per frame. A stream already open when the attempt is submitted stays open until the page refreshes to the receipt and unmounts the client, which closes it. Nothing on the stream is secret, so a few seconds of overlap costs nothing.

### In the URL or a header

The token goes in a header. `useEventStream` already reads SSE through `fetch`, not `EventSource`, so it can send an `Authorization` header. That keeps the token out of URLs, the request logger, and the cloudflared tunnel's logs. The cost is a CORS preflight per connect, which is negligible.

## Rate limiting

Each connect costs a token mint (one read in Next.js) and an authentication (one read in Hono). A reconnect loop is bounded by the client's backoff in [04](04-live-refresh-client.md). Opening a connection is also limited per assessment, at `ASSESSMENT_ACTIVITY_STREAM_CONNECTS_PER_MINUTE` (20), so a misbehaving tab can't hammer the database. The existing `rateLimitByAssessment` middleware can't be reused as-is, because it reads the assessment from the harness auth context. So the route keys a `RateLimiterRedis`, with a `RateLimiterMemory` fallback as in the search stream, on the path's `:assessmentId`, and runs it before authentication, so a flood never reaches the database reads.

## Done when

- A hook ingested for an assessment produces a `changed` frame on its stream within the coalescing window, and on no other assessment's stream.
- A burst of 50 hooks in one second produces at most two frames.
- An expired token gets `401`, and a token for another assessment, or for a submitted one, gets `403`.
- Aborting the request removes the bus listener, and `UNSUBSCRIBE`s once it was the last one.
