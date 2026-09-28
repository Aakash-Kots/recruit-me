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

// A full navigation, not router.push: the next hop is the provider's redirect
// chain, which may end at the MCP host's loopback callback on another origin.
/** Submit an answer on an OAuth connection page and follow wherever the provider sends it. */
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
    if (!response.data) {
      setPendingDecision(null);
      setErrorMessage(response.error?.message ?? AUTH_FALLBACK_ERROR_MESSAGE);
      return;
    }

    window.location.assign(response.data.url);
  }

  return { pendingDecision, errorMessage, followOAuthRedirect };
}
