import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The candidate key is missing, malformed, forged, or past its expiry. */
export class AiKeyNotAuthenticatedError extends AppError {
  constructor(message = "This AI key is not valid") {
    super("AI_KEY_NOT_AUTHENTICATED", message);
  }
}

/** The key is genuine but may not call this provider right now. */
export class AiKeyForbiddenError extends AppError {
  constructor(message = "This AI key cannot be used right now") {
    super("AI_KEY_FORBIDDEN", message);
  }
}

/** The assessment has spent its AI budget. */
export class AiKeyBudgetExhaustedError extends AppError {
  constructor(message = "This assessment has used its whole AI budget") {
    super("AI_KEY_BUDGET_EXHAUSTED", message);
  }
}

/** The provider rejected a workspace key when it was checked on save. */
export class OrganizationAiKeyInvalidError extends AppError {
  constructor(message = "The provider rejected this key") {
    super("ORGANIZATION_AI_KEY_INVALID", message);
  }
}

/** A role assessment asked for a provider the workspace holds no key for. */
export class OrganizationAiKeyMissingError extends AppError {
  constructor(
    message = "Add a key for this provider in workspace settings first",
  ) {
    super("ORGANIZATION_AI_KEY_MISSING", message);
  }
}
