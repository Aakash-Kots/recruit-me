import { NonRetriableError, RetryAfterError } from "inngest";
import { RECORDING_OBSERVATION_QUOTA_RETRY_MS } from "@/lib/constants/recording-observations";
import {
  GeminiFileProcessingError,
  GeminiNotConfiguredError,
  GeminiQuotaError,
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import {
  EvalHeadShaMismatchError,
  EvalRunNotFoundError,
  EvalRunNotRerunnableError,
  EvalRunNotRunningError,
} from "@/lib/errors/assessment-evals";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { CaptureBodyMissingError } from "@/lib/errors/capture";
import {
  CodeReviewCapacityUnavailableError,
  ReviewSandboxConfigurationError,
  ReviewSandboxGoneError,
} from "@/lib/errors/code-review";
import { NotFoundError, ValidationError } from "@/lib/errors/common";
import {
  GithubRateLimitError,
  GithubResourceNotFoundError,
  GithubRestError,
  GithubTokenInvalidError,
} from "@/lib/errors/github";
import {
  SessionRecordNotFoundError,
  SessionRecordUnreadableError,
} from "@/lib/errors/session-record";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A rate limit waits for its exact reset, or a fixed pause for Gemini's quota;
// timeouts and transient GitHub failures fall through to a plain retry. A stale
// head, a missing run, a revoked token or a judge answer that failed its schema
// reproduces on retry, as does an unconfigured or vanished review VM or Gemini, or a
// gone or broken session record, so each fails fast into the guarded onFailure (or
// the batch's abandon) instead.
/** Translate eval pipeline errors into Inngest's retry policy. */
export function toInngestError(error: unknown): Error {
  if (error instanceof GithubRateLimitError) {
    return new RetryAfterError(error.message, error.resetAt);
  }
  if (error instanceof GeminiQuotaError) {
    return new RetryAfterError(
      error.message,
      RECORDING_OBSERVATION_QUOTA_RETRY_MS,
    );
  }
  if (
    error instanceof AssessmentNotFoundError ||
    error instanceof EvalRunNotFoundError ||
    error instanceof EvalHeadShaMismatchError ||
    error instanceof GeminiNotConfiguredError ||
    error instanceof GeminiFileProcessingError ||
    error instanceof EvalRunNotRerunnableError ||
    error instanceof EvalRunNotRunningError ||
    error instanceof ReviewSandboxConfigurationError ||
    error instanceof ReviewSandboxGoneError ||
    error instanceof CodeReviewCapacityUnavailableError ||
    error instanceof GithubTokenInvalidError ||
    error instanceof GithubResourceNotFoundError ||
    error instanceof GithubRestError ||
    error instanceof StructuredCompletionError ||
    error instanceof StructuredCompletionTruncatedError ||
    error instanceof NotFoundError ||
    error instanceof ValidationError ||
    error instanceof SessionRecordNotFoundError ||
    error instanceof SessionRecordUnreadableError ||
    error instanceof CaptureBodyMissingError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
