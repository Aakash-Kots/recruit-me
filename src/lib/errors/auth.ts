import { SIGN_IN_LINK_RATE_LIMIT_WINDOW_SECONDS } from "@/lib/constants/auth";
import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** One email address has requested more sign-in links than the rate limit allows. */
export class SignInLinkRateLimitError extends AppError {
  constructor(
    message = `Too many sign-in links requested for this email. Try again in ${SIGN_IN_LINK_RATE_LIMIT_WINDOW_SECONDS / 60} minutes.`,
  ) {
    super("SIGN_IN_LINK_RATE_LIMITED", message);
  }
}

/** A sign-in link was requested for an email no account uses. */
export class SignInLinkAccountNotFoundError extends AppError {
  constructor(message = "No account uses that email") {
    super("SIGN_IN_LINK_ACCOUNT_NOT_FOUND", message);
  }
}

/** No link could be sent because a dependency failed; safe to retry. */
export class SignInLinkUnavailableError extends AppError {
  constructor(
    message = "We couldn't send a link right now. Try again in a minute.",
  ) {
    super("SIGN_IN_LINK_UNAVAILABLE", message);
  }
}
