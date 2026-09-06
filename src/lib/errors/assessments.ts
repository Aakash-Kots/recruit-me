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
