import {
  AuthAudience,
  AuthFlowMode,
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
export const AUTH_ROUTE_SELF_HREF: Record<AuthFlowMode, AppRoute> = {
  [AuthFlowMode.SignIn]: AppRoute.Login,
  [AuthFlowMode.SignUp]: AppRoute.Signup,
  [AuthFlowMode.SignInLink]: AppRoute.Login,
};

/** The GitHub button's label on the sign-in flows. */
export const AUTH_GITHUB_CONTINUE_LABEL = "Continue with GitHub";

/** The GitHub button's label on the sign-up flow. */
export const AUTH_GITHUB_SIGN_UP_LABEL = "Sign up with GitHub";

/** The GitHub button's label after a failed round trip returned the reader here. */
export const AUTH_GITHUB_RETRY_LABEL = "Try GitHub again";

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

/** Minutes a sign-in link stays valid; shared by the plugin, the email template, and the sent state. */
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

// One send per rate-limit slot, so the button can never lead a reader into
// SignInLinkRateLimitError within a single window.
/** Seconds the sent state waits before offering to resend a sign-in link. */
export const SIGN_IN_LINK_RESEND_COOLDOWN_SECONDS =
  SIGN_IN_LINK_RATE_LIMIT_WINDOW_SECONDS / SIGN_IN_LINK_RATE_LIMIT;

/** The heading of the state shown once a sign-in link has been emailed. */
export const SIGN_IN_LINK_SENT_TITLE = "Check your email";

/** The words before the address in the sent state's message. */
export const SIGN_IN_LINK_SENT_LEAD = "A sign-in link is on its way to";

/** The sentence after the address in the sent state's message. */
export const SIGN_IN_LINK_SENT_EXPIRY = `It works once and expires in ${SIGN_IN_LINK_EXPIRES_IN_MINUTES} minutes.`;

/** The resend button's label once the cooldown has run out. */
export const SIGN_IN_LINK_RESEND_LABEL = "Resend link";

/** The resend button's label while the cooldown runs, before the m:ss remaining. */
export const SIGN_IN_LINK_RESEND_WAIT_LABEL = "Resend in";

/** What the resend button reads while the request is in flight. */
export const SIGN_IN_LINK_RESEND_PENDING_LABEL = "Sending…";

/** Shown when a sign-in link is asked for an email with no account, beside the sign-up offer. */
export const SIGN_IN_LINK_ACCOUNT_NOT_FOUND_MESSAGE =
  "No account uses that email yet.";

/** The button that carries an unknown email from the sign-in-link flow into sign-up. */
export const SIGN_IN_LINK_SIGN_UP_OFFER_LABEL =
  "Create an account with this email";

/** Query param the sign-up page reads its preselected audience from. */
export const AUTH_AUDIENCE_SEARCH_PARAM = "as";

/** Where a brand-new account lands, per audience, when no callback was given. */
export const AUTH_AUDIENCE_NEW_USER_ROUTES: Record<AuthAudience, AppRoute> = {
  [AuthAudience.Candidate]: AppRoute.Dashboard,
  [AuthAudience.Company]: AppRoute.OrgNew,
};

// The org root rather than /org/new: it forwards a user who already has a
// workspace into it, so a returning GitHub user never makes a duplicate.
/** Where an existing account lands, per audience, when no callback was given. */
export const AUTH_AUDIENCE_RETURNING_ROUTES: Record<AuthAudience, AppRoute> = {
  [AuthAudience.Candidate]: AppRoute.Dashboard,
  [AuthAudience.Company]: AppRoute.OrgRoot,
};
