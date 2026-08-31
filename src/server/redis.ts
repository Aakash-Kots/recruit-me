import "server-only";
import Redis from "ioredis";

// /////////////////////////////////////////////
/* Redis */
// /////////////////////////////////////////////

/** Shared Redis connection for caching and rate limiting. */
export const redis = new Redis(
  process.env.REDIS_URL ?? "redis://localhost:6379",
  { maxRetriesPerRequest: null },
);
