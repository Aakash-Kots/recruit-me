import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/**
 * Too few extracted claims quoted text that actually appears in the source. A
 * step that silently drops everything and reports success is worse than a
 * failure, because nothing downstream can tell the difference from a bare resume.
 */
export class ClaimGroundingError extends AppError {
  constructor(message = "Extracted claims did not match the resume text") {
    super("CLAIM_GROUNDING_FAILED", message);
  }
}

/** The experiences a run extracted from were replaced by a re-parse mid-flight. */
export class ClaimSourceChangedError extends AppError {
  constructor(message = "The resume was re-parsed while claims were extracted") {
    super("CLAIM_SOURCE_CHANGED", message);
  }
}
