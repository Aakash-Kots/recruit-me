import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** No role with that id exists in this workspace. */
export class RoleNotFoundError extends AppError {
  constructor(message = "Role not found") {
    super("ROLE_NOT_FOUND", message);
  }
}

/** The role is closed, so nobody new may be added to it. */
export class RoleClosedError extends AppError {
  constructor(message = "This role is closed") {
    super("ROLE_CLOSED", message);
  }
}

/** The role could not be written. */
export class RoleWriteError extends AppError {
  constructor(message = "Could not save the role") {
    super("ROLE_WRITE_FAILED", message);
  }
}

/** No role assessment with that id exists in this workspace. */
export class RoleAssessmentNotFoundError extends AppError {
  constructor(message = "That assessment isn't on this role") {
    super("ROLE_ASSESSMENT_NOT_FOUND", message);
  }
}
