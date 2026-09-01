import "server-only";
import Redis from "ioredis";

// /////////////////////////////////////////////
/* Redis */
// /////////////////////////////////////////////

// lazyConnect keeps `next build` from dialling Redis just because a server
// action imports this module; the socket opens on the first real command.
/** Shared Redis connection for caching and rate limiting. */
export const redis = new Redis(
  process.env.REDIS_URL ?? "redis://localhost:6379",
  {
    maxRetriesPerRequest: null,
    lazyConnect: true,
    // Without this, maxRetriesPerRequest: null queues commands forever while
    // Redis is down, so a caller waits indefinitely instead of failing over.
    enableOfflineQueue: false,
  },
);

// An EventEmitter with no error listener throws, taking the process down instead
// of the request. ioredis re-emits per reconnect, so only the first is logged.
let hasLoggedConnectionError = false;

redis.on("error", (error: Error) => {
  if (hasLoggedConnectionError) return;
  hasLoggedConnectionError = true;
  console.error(
    `[redis] Unreachable, falling back to in-process limits: ${error.message || error.name}`,
  );
});

redis.on("ready", () => {
  hasLoggedConnectionError = false;
});
