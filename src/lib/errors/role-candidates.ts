import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** No role candidate with that id exists in this workspace. */
export class RoleCandidateNotFoundError extends AppError {
  constructor(message = "Candidate not found") {
    super("ROLE_CANDIDATE_NOT_FOUND", message);
  }
}

/** This candidate is already a role candidate in the chosen role. */
export class CandidateAlreadyInRoleError extends AppError {
  constructor(message = "Already a candidate in that role") {
    super("CANDIDATE_ALREADY_IN_ROLE", message);
  }
}

// The opt-in is the only thing that puts anybody in front of a business, so it
// gates shortlisting as well as search.
/** The candidate has not opted into being found and contacted. */
export class CandidateNotSearchableError extends AppError {
  constructor(message = "This candidate is not open to being contacted") {
    super("CANDIDATE_NOT_SEARCHABLE", message);
  }
}

/** No note with that id exists on a role candidate in this workspace. */
export class RoleCandidateNoteNotFoundError extends AppError {
  constructor(message = "Note not found") {
    super("ROLE_CANDIDATE_NOTE_NOT_FOUND", message);
  }
}

/** Notes are edited and deleted only by whoever wrote them. */
export class RoleCandidateNoteNotAuthorError extends AppError {
  constructor(message = "Only the author can change this note") {
    super("ROLE_CANDIDATE_NOTE_NOT_AUTHOR", message);
  }
}

/** The role candidate or its note could not be written. */
export class RoleCandidateWriteError extends AppError {
  constructor(message = "Could not save the candidate") {
    super("ROLE_CANDIDATE_WRITE_FAILED", message);
  }
}
