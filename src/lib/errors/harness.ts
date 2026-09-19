import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The push token is missing, malformed, expired, or its assessment no longer accepts pushes. */
export class HarnessNotAuthenticatedError extends AppError {
  constructor(message = "This harness push is not authenticated") {
    super("HARNESS_NOT_AUTHENTICATED", message);
  }
}

/** The assessment cannot be connected to a harness: wrong environment, status, or no public origin. */
export class HarnessNotConnectableError extends AppError {
  constructor(message = "This assessment cannot connect a harness") {
    super("HARNESS_NOT_CONNECTABLE", message);
  }
}
