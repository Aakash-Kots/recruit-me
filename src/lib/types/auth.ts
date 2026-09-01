import type { AppRoute } from "@/lib/enums/routes";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// One form-level message rather than per-field errors: Better Auth answers with
// whole-form failures, so field-level state would have nothing to bind to.
/** State the credential forms' useActionState reducers return. */
export type AuthFormState = {
  errorMessage: string | null;
};

/** Static copy and routing for one mode of the auth panel. */
export type AuthPanelCopy = {
  title: string;
  description: string;
  githubLabel: string;
  /** Where an OAuth failure returns, so the message renders where it started. */
  selfHref: AppRoute;
  footerPrompt: string;
  footerLinkLabel: string;
  footerHref: AppRoute;
};
