import {
  ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS,
  ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS,
} from "@/lib/constants/assessments";
import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** No brief with that id exists in this workspace. */
export class BriefNotFoundError extends AppError {
  constructor(message = "Brief not found") {
    super("BRIEF_NOT_FOUND", message);
  }
}

// Covers both directions: a draft that cannot be activated yet, and later an
// archived brief that cannot be issued.
/** The brief is missing something an active brief must have. */
export class BriefNotActiveError extends AppError {
  constructor(message = "This brief is not ready to be issued") {
    super("BRIEF_NOT_ACTIVE", message);
  }
}

/** The template repository cannot be used to generate assessment repositories. */
export class TemplateRepositoryInvalidError extends AppError {
  constructor(message = "That template repository cannot be used") {
    super("TEMPLATE_REPOSITORY_INVALID", message);
  }
}

/** The submitted rubric would leave nothing meaningful to score against. */
export class RubricInvalidError extends AppError {
  constructor(message = "A rubric needs at least one criterion") {
    super("RUBRIC_INVALID", message);
  }
}

/** The edit names a criterion that is not in the brief's current version. */
export class RubricCriterionNotFoundError extends AppError {
  constructor(message = "That criterion no longer exists") {
    super("RUBRIC_CRITERION_NOT_FOUND", message);
  }
}

/** The brief or its criteria could not be written. */
export class BriefWriteError extends AppError {
  constructor(message = "Could not save the brief") {
    super("BRIEF_WRITE_FAILED", message);
  }
}

/** No assessment with that id exists for this workspace or candidate. */
export class AssessmentNotFoundError extends AppError {
  constructor(message = "Assessment not found") {
    super("ASSESSMENT_NOT_FOUND", message);
  }
}

// The status the caller expected to act on is not the status the row is in,
// either because the edge is illegal or because someone else moved it first.
/** The requested status change is not a legal move from the current status. */
export class AssessmentInvalidTransitionError extends AppError {
  constructor(message = "That assessment can no longer change this way") {
    super("ASSESSMENT_INVALID_TRANSITION", message);
  }
}

/** The candidate must link a GitHub account before an assessment can provision. */
export class AssessmentGithubNotLinkedError extends AppError {
  constructor(message = "Link your GitHub account before accepting") {
    super("ASSESSMENT_GITHUB_NOT_LINKED", message);
  }
}

/** The assessment repository could not be provisioned on GitHub. */
export class AssessmentProvisioningError extends AppError {
  constructor(message = "Could not provision the assessment repository") {
    super("ASSESSMENT_PROVISIONING_FAILED", message);
  }
}

// Read as one reviewer having covered every criterion, not as some rows
// existing: two reviewers each scoring half is not a completed review.
/** No single reviewer has scored every criterion of the pinned rubric. */
export class AssessmentReviewIncompleteError extends AppError {
  constructor(message = "Score every criterion before completing") {
    super("ASSESSMENT_REVIEW_INCOMPLETE", message);
  }
}

/** Activity could not be read back from GitHub for this assessment. */
export class AssessmentActivityIngestionError extends AppError {
  constructor(message = "Could not read assessment activity from GitHub") {
    super("ASSESSMENT_ACTIVITY_INGESTION_FAILED", message);
  }
}

/** The partial unique index refused a second open assessment for this pair. */
export class AssessmentAlreadyOpenError extends AppError {
  constructor(
    message = "This candidate already has an open assessment for this brief",
  ) {
    super("ASSESSMENT_ALREADY_OPEN", message);
  }
}

/** The invitation's `expiresAt` has passed. */
export class AssessmentInvitationExpiredError extends AppError {
  constructor(message = "This invitation has expired") {
    super("ASSESSMENT_INVITATION_EXPIRED", message);
  }
}

/** The assessment's `dueAt` has passed and is enforced. */
export class AssessmentDeadlinePassedError extends AppError {
  constructor(message = "The deadline for this assessment has passed") {
    super("ASSESSMENT_DEADLINE_PASSED", message);
  }
}

/** The lead profile has no linked user to send the invitation to. */
export class AssessmentRecipientNotFoundError extends AppError {
  constructor(message = "This candidate has no account to send the assessment to") {
    super("ASSESSMENT_RECIPIENT_NOT_FOUND", message);
  }
}

/** The requested invitation expiry falls outside the allowed range. */
export class AssessmentInvitationExpiryInvalidError extends AppError {
  constructor(
    message = `The invitation must expire between ${ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS} and ${ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS} days from now`,
  ) {
    super("ASSESSMENT_INVITATION_EXPIRY_INVALID", message);
  }
}

/** The requested `dueAt` rounds to a moment before the invitation expires. */
export class AssessmentDueBeforeInvitationExpiryError extends AppError {
  constructor(message = "The due date can't be before the invitation expires") {
    super("ASSESSMENT_DUE_BEFORE_INVITATION_EXPIRY", message);
  }
}

/** A timed assessment was issued with a due date, which only take-homes carry. */
export class AssessmentTimedDueAtNotAllowedError extends AppError {
  constructor(
    message = "A timed assessment has no due date: its clock starts when the candidate presses Start",
  ) {
    super("ASSESSMENT_TIMED_DUE_AT_NOT_ALLOWED", message);
  }
}

/** A Start was asked for at or after the timed assessment's `start_by`. */
export class AssessmentStartWindowClosedError extends AppError {
  constructor(message = "The window to start this assessment has closed") {
    super("ASSESSMENT_START_WINDOW_CLOSED", message);
  }
}

/** A Start was asked for before GitHub lists the candidate as a collaborator. */
export class AssessmentCollaboratorPendingError extends AppError {
  constructor(message = "Accept the GitHub invite before you start") {
    super("ASSESSMENT_COLLABORATOR_PENDING", message);
  }
}

// Retriable on purpose: a job woken a little early by clock skew lands on the
// far side of its instant after the retry backoff.
/** A deadline job woke before the instant it acts at. */
export class AssessmentDeadlineJobEarlyError extends AppError {
  constructor(message = "The deadline job woke before its deadline") {
    super("ASSESSMENT_DEADLINE_JOB_EARLY", message);
  }
}
