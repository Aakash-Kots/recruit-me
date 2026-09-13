import { AppError } from "@/lib/errors/common";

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

/** A call asked for a provider this process has no client for; retrying cannot help. */
export class LlmProviderUnavailableError extends AppError {
  constructor(message = "The requested LLM provider is not configured") {
    super("LLM_PROVIDER_UNAVAILABLE", message);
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
