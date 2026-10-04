import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

// Bodies are written in the same transaction as the events that name them, so
// this means a broken write path, never a slow one.
/** A capture event names a body its scope does not hold. */
export class CaptureBodyMissingError extends AppError {
  constructor(message = "A capture event references a body that is missing") {
    super("CAPTURE_BODY_MISSING", message);
  }
}
