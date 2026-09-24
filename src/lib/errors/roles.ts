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

/** The stage referenced is not in this role, or has been deleted. */
export class RoleStageNotFoundError extends AppError {
  constructor(message = "That stage no longer exists") {
    super("ROLE_STAGE_NOT_FOUND", message);
  }
}

/** A stage cannot be deleted while leads are still standing in it. */
export class RoleStageHasLeadsError extends AppError {
  constructor(message = "Move the leads out of that stage before deleting it") {
    super("ROLE_STAGE_HAS_LEADS", message);
  }
}

/** The edit would leave the role with nowhere to put anybody. */
export class RoleStageRequiredError extends AppError {
  constructor(message = "A role needs at least one stage") {
    super("ROLE_STAGE_REQUIRED", message);
  }
}

/** The role or its stages could not be written. */
export class RoleWriteError extends AppError {
  constructor(message = "Could not save the role") {
    super("ROLE_WRITE_FAILED", message);
  }
}
