import { NonRetriableError, RetryAfterError } from "inngest";
import { RECORDING_OBSERVATION_QUOTA_RETRY_MS } from "@/lib/constants/recording-observations";
import {
  GeminiFileProcessingError,
  GeminiNotConfiguredError,
  GeminiQuotaError,
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import {
  CaptureBodyMissingError,
  RecordingObservationWindowNotFoundError,
} from "@/lib/errors/capture";
import {
  SessionRecordNotFoundError,
  SessionRecordUnreadableError,
} from "@/lib/errors/session-record";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Gemini's quota waits a fixed pause. A gone record or brief, a body it names
// that was never stored, a window the cut no longer has, an unconfigured Gemini
// or an answer that failed its schema reads the same on every retry, so each
// fails fast into onFailure.
/** Translate annotation-labelling errors into the retry policy Inngest should apply. */
export function toInngestError(error: unknown): Error {
  if (error instanceof GeminiQuotaError) {
    return new RetryAfterError(
      error.message,
      RECORDING_OBSERVATION_QUOTA_RETRY_MS,
    );
  }
  if (
    error instanceof SessionRecordNotFoundError ||
    error instanceof SessionRecordUnreadableError ||
    error instanceof AssessmentNotFoundError ||
    error instanceof CaptureBodyMissingError ||
    error instanceof RecordingObservationWindowNotFoundError ||
    error instanceof GeminiNotConfiguredError ||
    error instanceof GeminiFileProcessingError ||
    error instanceof StructuredCompletionError ||
    error instanceof StructuredCompletionTruncatedError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
