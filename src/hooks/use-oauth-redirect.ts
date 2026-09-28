"use client";

import { useState } from "react";
import { AUTH_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/auth";
import type { OAuthDecision } from "@/lib/enums/workspace-mcp";
import type {
  FollowOAuthRedirectInput,
  OAuthRedirectState,
} from "@/lib/types/workspace-mcp";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Better Auth's client redirect plugin already navigates on the provider's
// `redirect: true` reply; a second navigation hits a loopback callback that has closed.
/** Submit an answer on an OAuth connection page and stay pending while the provider redirects. */
export function useOAuthRedirect(): OAuthRedirectState {
  const [pendingDecision, setPendingDecision] = useState<OAuthDecision | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function followOAuthRedirect({
    decision,
    request,
  }: FollowOAuthRedirectInput): Promise<void> {
    setPendingDecision(decision);
    setErrorMessage(null);

    const response = await request();
    if (response.data) return;

    setPendingDecision(null);
    setErrorMessage(response.error?.message ?? AUTH_FALLBACK_ERROR_MESSAGE);
  }

  return { pendingDecision, errorMessage, followOAuthRedirect };
}
