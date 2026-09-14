import type {
  AuthAudience,
  AuthFlowMode,
  AuthFormStatus,
} from "@/lib/enums/auth";
import type { AppRoute } from "@/lib/enums/routes";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// One form-level message rather than per-field errors: Better Auth answers with
// whole-form failures, so field-level state would have nothing to bind to. The
// form's per-field errors come from the reducer, not from here.
/** State the credential form's useActionState reducer returns. */
export type AuthFormState =
  | { status: AuthFormStatus.Idle }
  | { status: AuthFormStatus.Error; message: string }
  /** A sign-in link went out to `email`, which the sent state names and resends to. */
  | { status: AuthFormStatus.Notice; email: string }
  | { status: AuthFormStatus.AccountNotFound; message: string; email: string };

/** Display copy for a failed auth callback, and which flow it should resume on. */
export type AuthCallbackError = {
  message: string;
  resumeMode: AuthFlowMode;
};

/** Input to resolveAuthCallbackError. */
export type ResolveAuthCallbackErrorInput = {
  rawErrorCode: string | undefined;
  routeMode: AuthFlowMode;
};

/** Input to buildAuthRouteHref. */
export type BuildAuthRouteHrefInput = {
  route: AppRoute;
  callbackPath: string;
};

/** What the magic-link plugin hands sendMagicLink for each issued link. */
export type SendMagicLinkInput = {
  email: string;
  url: string;
  token: string;
};

/** Input to redirectSignedInUser. */
export type RedirectSignedInUserInput = {
  callbackURL: string | undefined;
};

/** Input to resolveAuthDestinations and buildSignupHref: a safe callback and the chosen side. */
export type AuthAudienceRouteInput = {
  /** Already resolved by resolveSafeCallbackPath; the dashboard default means none was given. */
  callbackPath: string;
  audience: AuthAudience;
};

/** Where an account lands after authenticating, split by whether it was just created. */
export type AuthDestinations = {
  /** Email sign-up's redirect and GitHub's newUserCallbackURL. */
  newUserPath: string;
  /** GitHub's callbackURL for an existing account, and the signed-in bounce. */
  returningPath: string;
};

