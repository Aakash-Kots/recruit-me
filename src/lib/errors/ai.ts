import { AppError } from "@/lib/errors/common";
import type { OpenRouterUsage } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** A model never returned a response matching its schema within the retry budget. */
export class StructuredCompletionError extends AppError {
  constructor(message = "Structured completion failed schema validation") {
    super("STRUCTURED_COMPLETION_FAILED", message);
  }
}

// Distinct from a schema failure: nothing was wrong with the request, the
// provider simply never answered. Typed so the copy a waiting person reads can
// say that rather than "something went wrong".
/** A completion exceeded the wall time its caller was willing to wait. */
export class StructuredCompletionTimeoutError extends AppError {
  constructor(message = "The model did not respond in time") {
    super("STRUCTURED_COMPLETION_TIMEOUT", message);
  }
}

/** The model hit its output ceiling mid-JSON; retrying the same call repeats it. */
export class StructuredCompletionTruncatedError extends AppError {
  constructor(message = "Structured completion was truncated") {
    super("STRUCTURED_COMPLETION_TRUNCATED", message);
  }
}

/** A decision model returned a response that did not answer the question asked. */
export class DecisionCompletionError extends AppError {
  constructor(message = "Decision completion returned no usable answer") {
    super("DECISION_COMPLETION_FAILED", message);
  }
}

// The status is carried because callers must tell a rate limit from a bad input:
// one is retried whole and the other is narrowed down to the offending item.
/** The Voyage API returned a non-success response. */
export class VoyageRequestError extends AppError {
  /** Null when the request never reached a response at all. */
  readonly status: number | null;

  constructor(message = "Voyage request failed", status: number | null = null) {
    super("VOYAGE_REQUEST_FAILED", message);
    this.status = status;
  }
}

/** Recording footage needs the Gemini API, and no `GEMINI_API_KEY` is configured. */
export class GeminiNotConfiguredError extends AppError {
  constructor(message = "GEMINI_API_KEY is not set, so recordings cannot be observed") {
    super("GEMINI_NOT_CONFIGURED", message);
  }
}

/** Gemini refused a call because the API key's quota or rate limit is spent. */
export class GeminiQuotaError extends AppError {
  constructor(message = "Gemini's quota or rate limit is spent") {
    super("GEMINI_QUOTA_EXHAUSTED", message);
  }
}

/** An uploaded clip failed processing or never became usable within the wait. */
export class GeminiFileProcessingError extends AppError {
  constructor(message = "Gemini could not process an uploaded clip") {
    super("GEMINI_FILE_PROCESSING_FAILED", message);
  }
}

// `usage` is set when the call was billed before its answer proved unusable, so a
// caller that re-asks can still account for the failed attempt.
/** A Gemini video completion returned no text, or text that failed its schema. */
export class GeminiCompletionError extends AppError {
  readonly usage: OpenRouterUsage | null;

  constructor(
    message = "Gemini video completion returned no usable answer",
    usage: OpenRouterUsage | null = null,
  ) {
    super("GEMINI_COMPLETION_FAILED", message);
    this.usage = usage;
  }
}
