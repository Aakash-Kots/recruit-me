import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppRoute } from "@/lib/enums/routes";
import { auth } from "@/server/auth-config";

// /////////////////////////////////////////////
/* Auth */
// /////////////////////////////////////////////

/** Resolve the signed-in user for the current request, memoized per render. */
export const getUser = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user ?? null;
});

// Server components repeat the layout's gate so each is safe rendered alone; the
// memoized getUser means the extra call costs nothing.
/** The signed-in user, redirecting to login when the session does not resolve. */
export async function requireUser() {
  const user = await getUser();
  if (!user) redirect(AppRoute.Login);
  return user;
}

/** Resolve the full session (user + session row) for the current request. */
export const getSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
});
