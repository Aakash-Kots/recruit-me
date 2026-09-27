import { NonRetriableError, RetryAfterError } from "inngest";
import {
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import {
  EvalHeadShaMismatchError,
  EvalNoSessionDigestsError,
  EvalRunNotFoundError,
  EvalRunNotRerunnableError,
} from "@/lib/errors/assessment-evals";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { NotFoundError, ValidationError } from "@/lib/errors/common";
import {
  GithubRateLimitError,
  GithubResourceNotFoundError,
  GithubRestError,
  GithubTokenInvalidError,
} from "@/lib/errors/github";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A rate limit waits for its exact reset; timeouts and transient GitHub failures
// fall through to a plain retry. A stale head, a missing run, a revoked token or
// a judge answer that failed its schema reproduces on retry, so it fails fast
// into the guarded onFailure instead.
/** Translate eval pipeline errors into Inngest's retry policy. */
export function toInngestError(error: unknown): Error {
  if (error instanceof GithubRateLimitError) {
    return new RetryAfterError(error.message, error.resetAt);
  }
  if (
    error instanceof AssessmentNotFoundError ||
    error instanceof EvalRunNotFoundError ||
    error instanceof EvalHeadShaMismatchError ||
    error instanceof EvalNoSessionDigestsError ||
    error instanceof EvalRunNotRerunnableError ||
    error instanceof GithubTokenInvalidError ||
    error instanceof GithubResourceNotFoundError ||
    error instanceof GithubRestError ||
    error instanceof StructuredCompletionError ||
    error instanceof StructuredCompletionTruncatedError ||
    error instanceof NotFoundError ||
    error instanceof ValidationError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
