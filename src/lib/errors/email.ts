import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** No Resend key is configured and the app's own origin is not a local one. */
export class EmailNotConfiguredError extends AppError {
  constructor(message = "No email transport is configured for this origin") {
    super("EMAIL_NOT_CONFIGURED", message);
  }
}

/** A template threw while rendering to HTML or plain text. */
export class EmailRenderError extends AppError {
  constructor(message = "Email template failed to render") {
    super("EMAIL_RENDER_FAILED", message);
  }
}

/** Resend refused the request for a reason no retry will change. */
export class EmailSendRejectedError extends AppError {
  constructor(message = "Resend rejected the email") {
    super("EMAIL_SEND_REJECTED", message);
  }
}

/** A retriable send failure — a dropped connection, a 429, or a 5xx. */
export class EmailSendTransientError extends AppError {
  constructor(message = "Email send failed transiently") {
    super("EMAIL_SEND_TRANSIENT", message);
  }
}

/** Resend's daily or monthly send quota is exhausted. */
export class EmailQuotaExceededError extends AppError {
  constructor(message = "Resend quota exceeded") {
    super("EMAIL_QUOTA_EXCEEDED", message);
  }
}
