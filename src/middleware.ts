import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { REQUEST_PATHNAME_HEADER } from "@/lib/constants/auth";
import { AppRoute } from "@/lib/enums/routes";
import { buildAuthRouteHref } from "@/lib/helpers/auth/build-auth-route-href";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Route prefixes that require a signed-in session. Extend as the app grows.
const PROTECTED_ROUTES: string[] = [
  AppRoute.Dashboard,
  AppRoute.OrgRoot,
  AppRoute.Welcome,
];

// /////////////////////////////////////////////
/* Middleware */
// /////////////////////////////////////////////

// Only gates on cookie presence, never validity — that needs the signing secret
// and a database round trip. The layouts' getUser() call is the real check, so
// an expired-but-present cookie costs one extra redirect hop, not access.
//
// Signed-in users are bounced on the auth pages rather than here: only the
// pages see callbackURL, and bouncing on presence alone would loop.
/** Cookie-level gate; full session checks happen in server components. */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const needsAuth = PROTECTED_ROUTES.some((prefix) =>
    pathname.startsWith(prefix),
  );
  if (!needsAuth) return NextResponse.next();

  // Better Auth's own helper: the cookie name varies by separator and by the
  // __Secure- prefix under https, which a hand-written check keeps missing.
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(
      new URL(
        buildAuthRouteHref({ route: AppRoute.Login, callbackPath: pathname }),
        request.url,
      ),
    );
  }

  // Layouts and server components can't see the URL, so requireUser reads it
  // from here; set() overwrites any value the client sent.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_PATHNAME_HEADER, pathname);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
