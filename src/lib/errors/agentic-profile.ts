import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The setup token is malformed, forged, expired, already used, or names a profile that cannot connect. */
export class AgenticSetupTokenInvalidError extends AppError {
  constructor(
    message = "This setup command is invalid or has expired; generate a new one",
  ) {
    super("SETUP_TOKEN_INVALID", message);
  }
}

/** The device token is missing, unknown, or belongs to a revoked device. */
export class AgenticDeviceUnauthorizedError extends AppError {
  constructor(message = "This device is not connected; reconnect it from your profile") {
    super("DEVICE_REVOKED", message);
  }
}

/** The project is unknown or still pending review, so none of its transcripts are accepted yet. */
export class AgenticProjectNotIncludedError extends AppError {
  constructor(
    message = "This project has not been included; keep it on your Agentic profile page first",
  ) {
    super("PROJECT_NOT_INCLUDED", message);
  }
}

/** The candidate excluded the project, so its transcripts are refused. */
export class AgenticProjectExcludedError extends AppError {
  constructor(message = "This project was excluded on your Agentic profile page") {
    super("PROJECT_EXCLUDED", message);
  }
}

/** A range starts past the session's acknowledged offset; the device rewinds to it. */
export class AgenticOffsetGapError extends AppError {
  readonly acknowledgedOffset: number;

  constructor(acknowledgedOffset: number) {
    super("OFFSET_GAP", "This range starts past what the server has; resend from the acknowledged offset");
    this.acknowledgedOffset = acknowledgedOffset;
  }
}

/** A range body is not gzip or JSON, or fails the condensed-record schema; resending it cannot help. */
export class AgenticRangeInvalidError extends AppError {
  constructor(message = "This transcript range is malformed") {
    super("INVALID_RANGE", message);
  }
}

/** A range body inflates past the ingest limit; the device reads a smaller range. */
export class AgenticRangeTooLargeError extends AppError {
  constructor(message = "This transcript range is too large; send a smaller one") {
    super("RANGE_TOO_LARGE", message);
  }
}
