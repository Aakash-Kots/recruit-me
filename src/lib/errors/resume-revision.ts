import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The candidate has no parsed resume to analyse or revise yet. */
export class ResumeRevisionSourceError extends AppError {
  constructor(message = "There is no parsed resume to revise yet") {
    super("RESUME_REVISION_NO_SOURCE", message);
  }
}

/** The revision is not in the state the requested step needs. */
export class ResumeRevisionStateError extends AppError {
  constructor(message = "This revision cannot be changed in its current state") {
    super("RESUME_REVISION_STATE_INVALID", message);
  }
}

/** A newer resume replaced the one this revision started from. */
export class ResumeRevisionStaleError extends AppError {
  constructor(
    message = "Your resume changed since this revision started; start again",
  ) {
    super("RESUME_REVISION_STALE", message);
  }
}

/** The candidate has run more analyses than the window allows. */
export class ResumeAnalysisRateLimitError extends AppError {
  constructor(message = "Too many analyses; try again later") {
    super("RESUME_ANALYSIS_RATE_LIMITED", message);
  }
}

/** The candidate has applied more revisions than the window allows. */
export class ResumeRevisionApplyRateLimitError extends AppError {
  constructor(message = "Too many revisions applied; try again later") {
    super("RESUME_REVISION_APPLY_RATE_LIMITED", message);
  }
}

/** The revised resume could not be rendered to a PDF. */
export class ResumePdfRenderError extends AppError {
  constructor(message = "Could not generate the resume PDF") {
    super("RESUME_PDF_RENDER_FAILED", message);
  }
}
