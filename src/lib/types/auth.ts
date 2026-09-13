import type { AuthFormStatus, AuthTerminalMode } from "@/lib/enums/auth";
import type { AppRoute } from "@/lib/enums/routes";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// One form-level message rather than per-field errors: Better Auth answers with
// whole-form failures, so field-level state would have nothing to bind to. The
// terminal's per-field errors come from the reducer, not from here.
/** State the credential form's useActionState reducer returns. */
export type AuthFormState =
  | { status: AuthFormStatus.Idle }
  | { status: AuthFormStatus.Error; message: string }
  | { status: AuthFormStatus.Notice; message: string }
  | { status: AuthFormStatus.AccountNotFound; message: string; email: string };

/** Display copy for a failed auth callback, and which flow it should resume on. */
export type AuthCallbackError = {
  message: string;
  resumeMode: AuthTerminalMode;
};

/** Input to resolveAuthCallbackError. */
export type ResolveAuthCallbackErrorInput = {
  rawErrorCode: string | undefined;
  routeMode: AuthTerminalMode;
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
