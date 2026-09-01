import { AuthPanelMode, OAuthCallbackError } from "@/lib/enums/auth";
import { AppRoute } from "@/lib/enums/routes";
import type { AuthPanelCopy } from "@/lib/types/auth";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Shown when a Better Auth call fails without a message of its own. */
export const AUTH_FALLBACK_ERROR_MESSAGE =
  "Something went wrong. Please try again.";

/** Copy for each auth panel mode; the routes are what the two pages differ by. */
export const AUTH_PANEL_COPY: Record<AuthPanelMode, AuthPanelCopy> = {
  [AuthPanelMode.SignIn]: {
    title: "Sign in",
    description: "Pick up where your profile left off.",
    githubLabel: "Continue with GitHub",
    selfHref: AppRoute.Login,
    footerPrompt: "New here?",
    footerLinkLabel: "Create an account",
    footerHref: AppRoute.Signup,
  },
  [AuthPanelMode.SignUp]: {
    title: "Create your account",
    description: "Build a profile from what you actually shipped.",
    githubLabel: "Continue with GitHub",
    selfHref: AppRoute.Signup,
    footerPrompt: "Already have an account?",
    footerLinkLabel: "Sign in",
    footerHref: AppRoute.Login,
  },
};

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
