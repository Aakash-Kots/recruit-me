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

/** The brief is already one the role gives out. */
export class BriefAlreadyOnRoleError extends AppError {
  constructor(message = "That brief is already on this role") {
    super("BRIEF_ALREADY_ON_ROLE", message);
  }
}

/** No assessment with that id is active on a role of this workspace. */
export class RoleAssessmentNotFoundError extends AppError {
  constructor(message = "That assessment isn't on this role") {
    super("ROLE_ASSESSMENT_NOT_FOUND", message);
  }
}
