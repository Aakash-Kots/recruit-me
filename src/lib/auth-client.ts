import { createAuthClient } from "better-auth/react";

// /////////////////////////////////////////////
/* Auth client */
// /////////////////////////////////////////////

/** Browser-side Better Auth client. Talks to the Next.js /api/auth handler. */
export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
});

export const { signIn, signUp, signOut, useSession } = authClient;
