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

/** The Voyage API returned a non-success response. */
export class VoyageRequestError extends AppError {
  constructor(message = "Voyage request failed") {
    super("VOYAGE_REQUEST_FAILED", message);
  }
}
