import type { OAuthDecision } from "@/lib/enums/workspace-mcp";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What an OAuth continue or consent call resolves to: where to go next, or why not. */
export type OAuthRedirectResponse = {
  data: { url: string } | null;
  error: { message?: string } | null;
};

/** One answer on an OAuth connection page and the call that submits it. */
export type FollowOAuthRedirectInput = {
  decision: OAuthDecision;
  request: () => Promise<OAuthRedirectResponse>;
};

/** An OAuth connection page's in-flight answer, last error, and how to submit one. */
export type OAuthRedirectState = {
  pendingDecision: OAuthDecision | null;
  errorMessage: string | null;
  followOAuthRedirect: (input: FollowOAuthRedirectInput) => Promise<void>;
};
