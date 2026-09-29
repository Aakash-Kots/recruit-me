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
