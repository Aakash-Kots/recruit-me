import {
  AuthTerminalMode,
  MagicLinkCallbackError,
  OAuthCallbackError,
} from "@/lib/enums/auth";
import { AppRoute } from "@/lib/enums/routes";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Shown when a Better Auth call fails without a message of its own. */
export const AUTH_FALLBACK_ERROR_MESSAGE =
  "Something went wrong. Please try again.";

// Keyed on the route rather than on the flow the reader picked, so a failed
// round trip returns them to the page they were standing on.
/** Where an OAuth failure returns, so the message renders where it started. */
export const AUTH_ROUTE_SELF_HREF: Record<AuthTerminalMode, AppRoute> = {
  [AuthTerminalMode.SignIn]: AppRoute.Login,
  [AuthTerminalMode.SignUp]: AppRoute.Signup,
  [AuthTerminalMode.SignInLink]: AppRoute.Login,
};

/** The GitHub button's label, which does not differ between the two flows. */
export const AUTH_GITHUB_BUTTON_LABEL = "Continue with GitHub";

/** Display copy for each OAuth callback error code. */
export const OAUTH_CALLBACK_ERROR_MESSAGES: Record<OAuthCallbackError, string> =
  {
    [OAuthCallbackError.AccessDenied]:
      "GitHub authorization was cancelled. Nothing was connected.",
    [OAuthCallbackError.InvalidCode]:
      "GitHub rejected the request. Please try again.",
    [OAuthCallbackError.EmailNotFound]:
      "GitHub did not share an email address. Make your primary email visible on GitHub, or sign up with email and password.",
    [OAuthCallbackError.EmailMismatch]:
      "That GitHub account uses a different email than this account.",
    [OAuthCallbackError.UnableToLinkAccount]:
      "GitHub could not be connected. Verify your primary email on GitHub and try again.",
    [OAuthCallbackError.AccountAlreadyLinked]:
      "That GitHub account is already connected to another recruit-me account.",
    [OAuthCallbackError.UnableToGetUserInfo]:
      "GitHub did not return your profile. Please try again.",
  };

/** Minutes a sign-in link stays valid; shared by the plugin, the email template, and the security note. */
export const SIGN_IN_LINK_EXPIRES_IN_MINUTES = 15;

/** Sign-in links one email address may request per rate-limit window. */
export const SIGN_IN_LINK_RATE_LIMIT = 3;

/** The sign-in link rate limit's window, in seconds (15 minutes). */
export const SIGN_IN_LINK_RATE_LIMIT_WINDOW_SECONDS = 900;

/** Query param a post-auth destination is carried under across an auth redirect. */
export const CALLBACK_URL_SEARCH_PARAM = "callbackURL";

/** Request header the middleware sets so a signed-in redirect can resume the current path. */
export const REQUEST_PATHNAME_HEADER = "x-request-pathname";

/** Display copy for each magic-link verify error code. */
export const MAGIC_LINK_CALLBACK_ERROR_MESSAGES: Record<
  MagicLinkCallbackError,
  string
> = {
  [MagicLinkCallbackError.ExpiredToken]:
    "That sign-in link has expired. Enter your email and we'll send a new one.",
  [MagicLinkCallbackError.InvalidToken]:
    "That link has expired or was already used. Enter your email and we'll send a new one.",
  [MagicLinkCallbackError.NewUserSignupDisabled]:
    "That link has expired or was already used. Enter your email and we'll send a new one.",
  [MagicLinkCallbackError.FailedToCreateSession]:
    "We couldn't sign you in with that link. Enter your email and we'll send a new one.",
};

/** Shown once a sign-in link has been emailed. */
export const SIGN_IN_LINK_SENT_MESSAGE = `A sign-in link is on its way. It works once and expires in ${SIGN_IN_LINK_EXPIRES_IN_MINUTES} minutes.`;

/** Shown when a sign-in link is asked for an email with no account, beside the sign-up offer. */
export const SIGN_IN_LINK_ACCOUNT_NOT_FOUND_MESSAGE =
  "No account uses that email yet.";

/** The button that carries an unknown email from the sign-in-link flow into sign-up. */
export const SIGN_IN_LINK_SIGN_UP_OFFER_LABEL = "Create an account";
