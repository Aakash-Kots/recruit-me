import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The uploaded bytes are not a document this pipeline can read. */
export class ResumeDocumentError extends AppError {
  constructor(message = "The uploaded file is not a readable resume") {
    super("RESUME_DOCUMENT_INVALID", message);
  }
}

/** Neither the text layer nor the fallback reader produced usable text. */
export class ResumeExtractionError extends AppError {
  constructor(message = "Could not read any text from this resume") {
    super("RESUME_EXTRACTION_FAILED", message);
  }
}

/** The object is missing from storage, or its size disagrees with the row. */
export class ResumeUploadIncompleteError extends AppError {
  constructor(message = "The resume upload did not complete") {
    super("RESUME_UPLOAD_INCOMPLETE", message);
  }
}

/** A newer resume for this candidate already parsed, so this run is stale. */
export class ResumeSupersededError extends AppError {
  constructor(message = "A newer resume has already been parsed") {
    super("RESUME_SUPERSEDED", message);
  }
}

/** A step ran against a resume that has not reached the state it requires. */
export class ResumeParseStateError extends AppError {
  constructor(message = "The resume is not in the expected parse state") {
    super("RESUME_PARSE_STATE_INVALID", message);
  }
}

/** The candidate has uploaded more resumes than the window allows. */
export class ResumeUploadRateLimitError extends AppError {
  constructor(message = "Too many resume uploads; try again later") {
    super("RESUME_UPLOAD_RATE_LIMITED", message);
  }
}
