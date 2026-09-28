import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { createAuthClient } from "better-auth/react";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Auth client */
// /////////////////////////////////////////////

// The OAuth provider client attaches the page's signed authorize query to
// sign-in, continue and consent calls, so those pages never pass it by hand.
/** Browser-side Better Auth client. Talks to the Next.js /api/auth handler. */
export const authClient = createAuthClient({
  baseURL: env.NEXT_PUBLIC_APP_URL,
  plugins: [oauthProviderClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;
