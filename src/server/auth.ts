import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { REQUEST_PATHNAME_HEADER } from "@/lib/constants/auth";
import { AppRoute } from "@/lib/enums/routes";
import { buildAuthRouteHref } from "@/lib/helpers/auth/build-auth-route-href";
import { resolveSafeCallbackPath } from "@/lib/helpers/auth/resolve-safe-callback-path";
import type { RedirectSignedInUserInput } from "@/lib/types/auth";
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
  if (!user) {
    const requestHeaders = await headers();
    redirect(
      buildAuthRouteHref({
        route: AppRoute.Login,
        callbackPath: resolveSafeCallbackPath(
          requestHeaders.get(REQUEST_PATHNAME_HEADER) ?? undefined,
        ),
      }),
    );
  }
  return user;
}

/** Send a signed-in visitor of an auth page to their destination instead of the form. */
export async function redirectSignedInUser({
  callbackURL,
}: RedirectSignedInUserInput): Promise<void> {
  const user = await getUser();
  if (user) redirect(resolveSafeCallbackPath(callbackURL));
}

/** Resolve the full session (user + session row) for the current request. */
export const getSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
});
