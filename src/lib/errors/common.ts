// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////
// Typed error classes services throw. Services never return { success: false }.
// The action + Hono layers map these to ActionResult / API error envelopes.

/** Base for all domain errors so callers can branch on a stable `code`. */
export class AppError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

/** The requested resource does not exist. */
export class NotFoundError extends AppError {
  constructor(message = "Not found") {
    super("NOT_FOUND", message);
  }
}

/** The caller is authenticated but not allowed to act on this resource. */
export class ForbiddenError extends AppError {
  constructor(message = "Forbidden") {
    super("FORBIDDEN", message);
  }
}

/** Input failed a domain invariant that Zod could not express. */
export class ValidationError extends AppError {
  constructor(message = "Invalid input") {
    super("VALIDATION_ERROR", message);
  }
}
