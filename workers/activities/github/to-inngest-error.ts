import { NonRetriableError, RetryAfterError } from "inngest";
import {
  GithubAccountNotLinkedError,
  GithubCommitAttributionError,
  GithubGraphqlError,
  GithubPersistenceError,
  GithubRateLimitError,
  GithubTokenInvalidError,
} from "@/lib/errors/github";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Steps cannot nest, so a rate-limit wait cannot be a step.sleepUntil. RetryAfterError
// is the only way to wait for an exact reset time that can be an hour out — plain
// retries would burn the whole budget on exponential backoff measured in minutes.
/** Translate a GitHub domain error into the Inngest error with the right retry policy. */
export function toInngestError(error: unknown): Error {
  if (error instanceof GithubRateLimitError) {
    return new RetryAfterError(error.message, error.resetAt);
  }
  // A revoked token, an unlinked account, a rejected query, or a commit that is
  // not the candidate's will never succeed on retry. An attribution mismatch in
  // particular means the author filter is not doing what we believe, so retrying
  // would only delay surfacing a broken evidence base. A persistence failure is
  // a unique-index collision, which no retry resolves.
  if (
    error instanceof GithubAccountNotLinkedError ||
    error instanceof GithubTokenInvalidError ||
    error instanceof GithubGraphqlError ||
    error instanceof GithubCommitAttributionError ||
    error instanceof GithubPersistenceError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
