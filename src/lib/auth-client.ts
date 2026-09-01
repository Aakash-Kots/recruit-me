import { createAuthClient } from "better-auth/react";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Auth client */
// /////////////////////////////////////////////

/** Browser-side Better Auth client. Talks to the Next.js /api/auth handler. */
export const authClient = createAuthClient({
  baseURL: env.NEXT_PUBLIC_APP_URL,
});

export const { signIn, signUp, signOut, useSession } = authClient;
