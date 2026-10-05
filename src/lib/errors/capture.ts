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

// A record cuts the same windows on every read, so a missing key means the
// footage under it changed, and a retry would miss it again.
/** An observation step names a window its session record no longer cuts. */
export class RecordingObservationWindowNotFoundError extends AppError {
  constructor(message = "The recording observation window no longer exists") {
    super("RECORDING_OBSERVATION_WINDOW_NOT_FOUND", message);
  }
}
