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

/** Which credential flow a route and the auth terminal are running. */
export enum AuthTerminalMode {
  SignIn = "sign_in",
  SignUp = "sign_up",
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
