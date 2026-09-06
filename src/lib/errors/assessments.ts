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

/** Submission needs at least one open or merged pull request on the repository. */
export class AssessmentNoPullRequestError extends AppError {
  constructor(message = "Open a pull request before submitting") {
    super("ASSESSMENT_NO_PULL_REQUEST", message);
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
