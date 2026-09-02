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

/**
 * A verdict resting on positive evidence cited nothing that resolves to a row.
 * A verdict a recruiter cannot click through to is unusable, and an uncited
 * `contradicted` is the one output with real cost to a real person.
 */
export class ClaimCitationError extends AppError {
  constructor(message = "The adjudicated verdict cited no resolvable evidence") {
    super("CLAIM_CITATION_MISSING", message);
  }
}

/** A claim reached evidence gathering that no source could ever settle. */
export class ClaimNotVerifiableError extends AppError {
  constructor(message = "The claim has no evidence gatherer") {
    super("CLAIM_NOT_VERIFIABLE", message);
  }
}
