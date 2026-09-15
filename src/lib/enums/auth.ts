// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Better Auth `account.provider_id` values this app branches on. */
export enum AuthProviderId {
  Github = "github",
}

// Signing in and linking are different Better Auth endpoints taking different
// bodies, so the button that starts either round trip branches on this.
/** What a GitHub OAuth round trip does: open a session, or attach to one. */
export enum GithubAuthMode {
  SignIn = "sign_in",
  Link = "link",
}

/** Which credential flow a route and the auth form are running. */
export enum AuthFlowMode {
  SignIn = "sign_in",
  SignUp = "sign_up",
  SignInLink = "sign_in_link",
}

// Only codes a real user can reach are listed. Better Auth emits others for
// misconfiguration, which fall through to the generic fallback message.
/** `error` query values Better Auth appends when redirecting to errorCallbackURL. */
export enum OAuthCallbackError {
  AccessDenied = "access_denied",
  InvalidCode = "invalid_code",
  EmailNotFound = "email_not_found",
  EmailMismatch = "email_doesn't_match",
  UnableToLinkAccount = "unable_to_link_account",
  AccountAlreadyLinked = "account_already_linked_to_different_user",
  UnableToGetUserInfo = "unable_to_get_user_info",
}

/** `error` values the magic-link verify endpoint appends on its errorCallbackURL redirect. */
export enum MagicLinkCallbackError {
  ExpiredToken = "EXPIRED_TOKEN",
  InvalidToken = "INVALID_TOKEN",
  NewUserSignupDisabled = "new_user_signup_disabled",
  FailedToCreateSession = "failed_to_create_session",
}

/** The states an auth form's status row can be in. */
export enum AuthFormStatus {
  Idle = "idle",
  Error = "error",
  Notice = "notice",
  /** A sign-in link was asked for an email with no account; sign-up is offered. */
  AccountNotFound = "account_not_found",
}

/** How a sign-in link request from the login page ended, short of a failure. */
export enum SignInLinkRequestOutcome {
  Sent = "sent",
  AccountNotFound = "account_not_found",
}

// Not a stored role: it only picks copy and where a new account lands. The
// values double as the `?as=` query values the landing page links with.
/** Which side a visitor says they are on when they create an account. */
export enum AuthAudience {
  Candidate = "candidate",
  Company = "company",
}
