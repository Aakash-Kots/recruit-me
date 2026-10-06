# 02 — Signal bus

Part of [README](README.md). Publishing rules and call sites are in [01](01-signal-publishing.md); the stream that listens is in [03](03-activity-stream.md).

The bus carries "assessment X changed" from whichever process wrote the row to whichever Hono process holds that candidate's open stream.

## Why Redis pub/sub

- **It's already in the stack.** `src/server/redis.ts` exports a shared ioredis client, and `REDIS_URL` is already validated in `src/env.ts`.
- **It's fire-and-forget by design.** A message with no subscriber is dropped, which is exactly right: nobody is looking, so nobody needs a refresh.
- **Postgres `LISTEN/NOTIFY`** needs a session-mode connection held open. Supabase's transaction-mode pooler doesn't support `LISTEN`, so it would need a direct connection for no gain over Redis.
- **Supabase Realtime** would authorise the browser with Supabase JWTs and row-level security. Auth here is Better Auth, so that means minting custom JWTs and writing policies just to deliver one bit.

## Module

`src/server/assessment-activity-bus.ts`, next to `src/server/redis.ts`. It lives in `src/server/` rather than `server/` because its publishers include `src/server/services/` modules such as `ingestClaudeHookEvent`, and those don't import from the Hono tree.

```ts
/** Announce that an assessment's activity changed, without ever failing the caller. */
export async function publishAssessmentActivitySignal(input: PublishAssessmentActivitySignalInput): Promise<void>

/** Listen for an assessment's signals until the returned function is called. */
export function subscribeAssessmentActivity(input: SubscribeAssessmentActivityInput): () => void
```

`subscribeAssessmentActivity` takes `{ assessmentId, onSignal }` and returns an unsubscribe function. A callback rather than an async iterator, so [03](03-activity-stream.md) owns the coalescing and the generator.

## Subscriber connection

- **One per process, created lazily.** An ioredis connection in subscribe mode can't run normal commands, so the bus makes its own with `redis.duplicate({ enableOfflineQueue: true })` on the first `subscribeAssessmentActivity` call. The shared client turns the offline queue off and connects lazily, so without the override the first `SUBSCRIBE` would reject before the socket is up. Importing the module, from Next.js or a test, opens nothing.
- **One Redis subscription per assessment, shared by every tab.** The bus keeps a `Map<assessmentId, Set<listener>>`. The first listener for an assessment calls `SUBSCRIBE`, and the last one to leave calls `UNSUBSCRIBE`. A candidate with two tabs open costs one Redis subscription, not two.
- **One `message` handler** parses the channel name back to an assessment id, validates the body with `assessmentActivitySignalSchema`, and calls that assessment's listeners. A malformed message is dropped with a warning.
- **Reconnects.** ioredis re-subscribes to its channels after a reconnect on its own. Signals published while the subscriber was down are lost, which the client's reconnect refresh and 60s safety refresh in [04](04-live-refresh-client.md) repair.
- **Errors follow `redis.ts`.** It has an `error` listener so a Redis outage can't crash Hono, and it logs only the first error per outage.

## In-process delivery

`publishAssessmentActivitySignal` calls this process's own listeners for that assessment directly, then publishes to Redis.

- **Local dev needs no Redis.** That's a design goal of this bus, not something `redis.ts` promises. With `bun run all`, the hook route, the Inngest functions and the stream route all run in the one Hono process, so in-process delivery alone makes the page live.
- **Production with Redis.** The publishing process's own listeners get the signal twice: once directly, once back from Redis. Coalescing in [03](03-activity-stream.md) merges the two into one frame, so this costs nothing.
- **Production without Redis.** Each Hono instance only hears its own writes. With one instance that is everything. With several, the 60s safety refresh is the only path for writes on another instance.

## Who publishes from where

| Writer | Process | Reaches a Hono stream through |
|---|---|---|
| Claude hook ingest | Hono | in-process (same instance) and Redis |
| GitHub apply and reconcile activities | Hono (Inngest is served at `/api/inngest`) | in-process (same instance) and Redis |
| A status change from a Next.js server action (README open question 1) | Next.js | Redis only |

The last row is why the in-process path is a dev convenience and not a replacement for Redis.

## Done when

- With Redis running, a publish from one Hono process reaches a listener in another.
- Without Redis, a publish reaches a listener in the same process, and nothing throws or blocks.
- Opening and closing 100 streams for one assessment leaves zero Redis subscriptions and zero map entries behind.
- Importing the module in a Vitest test or a Next.js build opens no Redis connection.
