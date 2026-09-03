import { AuthTerminalMode, OAuthCallbackError } from "@/lib/enums/auth";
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
