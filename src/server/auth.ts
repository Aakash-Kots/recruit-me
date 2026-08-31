import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { auth } from "@/server/auth-config";

// /////////////////////////////////////////////
/* Auth */
// /////////////////////////////////////////////

/** Resolve the signed-in user for the current request, memoized per render. */
export const getUser = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user ?? null;
});

/** Resolve the full session (user + session row) for the current request. */
export const getSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
});
