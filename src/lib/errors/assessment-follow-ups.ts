import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** This assessment has no follow-up the caller may see. */
export class AssessmentFollowUpNotFoundError extends AppError {
  constructor(message = "Follow-up not found") {
    super("ASSESSMENT_FOLLOW_UP_NOT_FOUND", message);
  }
}

/** The follow-up is not in the status the move needs. */
export class AssessmentFollowUpInvalidTransitionError extends AppError {
  constructor(message = "The follow-up can no longer make that change") {
    super("ASSESSMENT_FOLLOW_UP_INVALID_TRANSITION", message);
  }
}

/** The follow-up can no longer be begun: its due date passed or it was closed. */
export class AssessmentFollowUpClosedError extends AppError {
  constructor(message = "This follow-up is closed") {
    super("ASSESSMENT_FOLLOW_UP_CLOSED", message);
  }
}

/** A woken follow-up job ran before the moment it was scheduled for. */
export class AssessmentFollowUpJobEarlyError extends AppError {
  constructor(message = "The follow-up is not due to close yet") {
    super("ASSESSMENT_FOLLOW_UP_JOB_EARLY", message);
  }
}

/** The question named is not the one the candidate is answering. */
export class AssessmentFollowUpQuestionMismatchError extends AppError {
  constructor(message = "That question is not the one being answered") {
    super("ASSESSMENT_FOLLOW_UP_QUESTION_MISMATCH", message);
  }
}
