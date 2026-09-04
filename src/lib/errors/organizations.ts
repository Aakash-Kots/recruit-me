import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** No workspace exists with the requested slug or id. */
export class OrganizationNotFoundError extends AppError {
  constructor(message = "Workspace not found") {
    super("ORGANIZATION_NOT_FOUND", message);
  }
}

/** The caller is signed in but is not a member of this workspace. */
export class OrganizationMembershipRequiredError extends AppError {
  constructor(message = "You are not a member of this workspace") {
    super("ORGANIZATION_MEMBERSHIP_REQUIRED", message);
  }
}

/** The caller is a member, but their role does not allow this action. */
export class OrganizationRoleRequiredError extends AppError {
  constructor(message = "Your role does not allow this") {
    super("ORGANIZATION_ROLE_REQUIRED", message);
  }
}

/** The workspace or its first membership could not be written. */
export class OrganizationProvisioningError extends AppError {
  constructor(message = "Could not create the workspace") {
    super("ORGANIZATION_PROVISIONING_FAILED", message);
  }
}

/** Two workspaces raced for the same slug and this one lost. */
export class OrganizationSlugTakenError extends AppError {
  constructor(message = "That workspace name was just taken; try again") {
    super("ORGANIZATION_SLUG_TAKEN", message);
  }
}

/** The change would leave the workspace with nobody who can administer it. */
export class OrganizationLastOwnerError extends AppError {
  constructor(message = "A workspace needs at least one owner") {
    super("ORGANIZATION_LAST_OWNER", message);
  }
}

/** The member being acted on is not in this workspace. */
export class OrganizationMemberNotFoundError extends AppError {
  constructor(message = "That person is not in this workspace") {
    super("ORGANIZATION_MEMBER_NOT_FOUND", message);
  }
}

/** The join link is unknown, revoked, or past its expiry. */
export class OrganizationJoinLinkInvalidError extends AppError {
  constructor(message = "This join link is no longer valid") {
    super("ORGANIZATION_JOIN_LINK_INVALID", message);
  }
}

// The plugin throws its own APIError with copy meant for the caller; this
// carries that copy across the action boundary as a typed domain error.
/** The organization plugin refused an invitation operation. */
export class OrganizationInvitationError extends AppError {
  constructor(message = "That invitation could not be processed") {
    super("ORGANIZATION_INVITATION_REJECTED", message);
  }
}
