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

/** A capture query cursor that no page of this record handed out. */
export class CaptureQueryCursorInvalidError extends AppError {
  constructor(
    message = "The cursor is not valid; pass a nextCursor from an earlier page, or null to start over",
  ) {
    super("CAPTURE_QUERY_CURSOR_INVALID", message);
  }
}

/** A capture key the attempt's session record does not hold. */
export class CaptureQueryKeyNotFoundError extends AppError {
  constructor(
    message = "That key is not in this attempt's session record; find one with list_turns or search_activity",
  ) {
    super("CAPTURE_QUERY_KEY_NOT_FOUND", message);
  }
}

/** A capture window range whose ends are missing, mixed, or out of order. */
export class CaptureQueryRangeInvalidError extends AppError {
  constructor(
    message = "Give either two turn keys in time order or a from and to time with from before to",
  ) {
    super("CAPTURE_QUERY_RANGE_INVALID", message);
  }
}

/** More evidence keys than one capture query resolves at once. */
export class CaptureQueryTooManyKeysError extends AppError {
  constructor(message = "Too many keys in one call; resolve them in batches") {
    super("CAPTURE_QUERY_TOO_MANY_KEYS", message);
  }
}
