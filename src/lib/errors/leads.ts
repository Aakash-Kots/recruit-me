import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** No lead with that id exists in this workspace. */
export class LeadNotFoundError extends AppError {
  constructor(message = "Lead not found") {
    super("LEAD_NOT_FOUND", message);
  }
}

/** This candidate is already a lead in the chosen pipeline. */
export class LeadAlreadyInPipelineError extends AppError {
  constructor(message = "Already a lead in that pipeline") {
    super("LEAD_ALREADY_IN_PIPELINE", message);
  }
}

// The opt-in is the only thing that puts anybody in front of a business, so it
// gates shortlisting as well as search.
/** The candidate has not opted into being found and contacted. */
export class LeadCandidateNotSearchableError extends AppError {
  constructor(message = "This candidate is not open to being contacted") {
    super("LEAD_CANDIDATE_NOT_SEARCHABLE", message);
  }
}

/** The lead has a terminal status, so it cannot be moved between stages. */
export class LeadNotActiveError extends AppError {
  constructor(message = "Reopen this lead before moving it") {
    super("LEAD_NOT_ACTIVE", message);
  }
}

/** No note with that id exists on a lead in this workspace. */
export class LeadNoteNotFoundError extends AppError {
  constructor(message = "Note not found") {
    super("LEAD_NOTE_NOT_FOUND", message);
  }
}

/** Notes are edited and deleted only by whoever wrote them. */
export class LeadNoteNotAuthorError extends AppError {
  constructor(message = "Only the author can change this note") {
    super("LEAD_NOTE_NOT_AUTHOR", message);
  }
}

/** The lead or its note could not be written. */
export class LeadWriteError extends AppError {
  constructor(message = "Could not save the lead") {
    super("LEAD_WRITE_FAILED", message);
  }
}
