import { GITHUB_RATE_LIMIT_RESERVE } from "@/lib/constants/github";
import { GithubRateLimitError } from "@/lib/errors/github";
import type { GithubRateLimitStatus } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Checked between pages rather than on exhaustion: reading `remaining` off a
// response is already too late for the query that produced it, so the reserve is
// what the *next* page is held back by.
/** Stop paginating when too little quota is left, waiting for the documented reset. */
export function assertRateLimitHeadroom(
  rateLimit: GithubRateLimitStatus | null,
): void {
  if (rateLimit === null) return;
  if (rateLimit.remaining >= rateLimit.cost + GITHUB_RATE_LIMIT_RESERVE) return;

  throw new GithubRateLimitError(
    new Date(rateLimit.resetAt),
    `GitHub GraphQL quota down to ${rateLimit.remaining}; waiting until ${rateLimit.resetAt}`,
  );
}
