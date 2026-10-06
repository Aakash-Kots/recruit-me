import {
  ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS,
  ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS,
} from "@/lib/constants/assessments";
import { SUCCESS_CRITERIA_SUGGESTION_RATE_LIMITED_CODE } from "@/lib/constants/success-criteria";
import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

// Covers both directions: a draft that cannot be activated yet, and an
// archived one that cannot be sent.
/** The role assessment is missing something an active one must have. */
export class RoleAssessmentNotActiveError extends AppError {
  constructor(message = "This assessment is not ready to be sent") {
    super("ROLE_ASSESSMENT_NOT_ACTIVE", message);
  }
}

// Issuing is held to the role candidate's role, so every attempt on a role is one of the
// assessments that role gives out.
/** The role assessment is not one the role candidate's role gives out. */
export class RoleAssessmentNotOnRoleError extends AppError {
  constructor(message = "That assessment isn't one this role gives out") {
    super("ROLE_ASSESSMENT_NOT_ON_ROLE", message);
  }
}

/** The template repository cannot be used to generate assessment repositories. */
export class TemplateRepositoryInvalidError extends AppError {
  constructor(message = "That template repository cannot be used") {
    super("TEMPLATE_REPOSITORY_INVALID", message);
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

// Code-only machinery (repositories, harness, follow-up, settings) reached with a
// simulation, or a row whose kind and environment disagree.
/** The assessment is not the kind this action works on. */
export class AssessmentKindMismatchError extends AppError {
  constructor(message = "This only works on coding tasks") {
    super("ASSESSMENT_KIND_MISMATCH", message);
  }
}

// Held while the kind is switched off, so a simulation can never be created or
// sent where the call runtime is not live.
/** Job simulations cannot be created, issued or taken here yet. */
export class SimulationUnavailableError extends AppError {
  constructor(message = "Job simulations aren't available yet") {
    super("SIMULATION_UNAVAILABLE", message);
  }
}

// Held per type until its fixtures pass, so an unvalidated type can't be created
// through the copilot either.
/** This code task type can't be created here yet. */
export class CodeTaskTypeUnavailableError extends AppError {
  constructor(message = "That task type isn't available yet") {
    super("CODE_TASK_TYPE_UNAVAILABLE", message);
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

/** Activity could not be read back from GitHub for this assessment. */
export class AssessmentActivityIngestionError extends AppError {
  constructor(message = "Could not read assessment activity from GitHub") {
    super("ASSESSMENT_ACTIVITY_INGESTION_FAILED", message);
  }
}

/** The partial unique index refused a second open assessment for this pair. */
export class AssessmentAlreadyOpenError extends AppError {
  constructor(
    message = "This candidate already has an open attempt at this assessment",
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

/** The role candidate profile has no linked user to send the invitation to. */
export class AssessmentRecipientNotFoundError extends AppError {
  constructor(
    message = "This candidate has no account to send the assessment to",
  ) {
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

/** A user has spent their window's budget of success criteria suggestions. */
export class SuccessCriteriaSuggestionRateLimitError extends AppError {
  constructor(
    message = "You've suggested criteria a lot in the last hour. Try again later.",
  ) {
    super(SUCCESS_CRITERIA_SUGGESTION_RATE_LIMITED_CODE, message);
  }
}
