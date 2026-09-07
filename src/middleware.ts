import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { AppRoute } from "@/lib/enums/routes";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Route prefixes that require a signed-in session. Extend as the app grows.
const PROTECTED_ROUTES: string[] = [
  AppRoute.Dashboard,
  AppRoute.OrgRoot,
  AppRoute.Admin,
];

// /////////////////////////////////////////////
/* Middleware */
// /////////////////////////////////////////////

// Only gates on cookie presence, never validity — that needs the signing secret
// and a database round trip. The layouts' getUser() call is the real check, so
// an expired-but-present cookie costs one extra redirect hop, not access.
//
// Signed-in users are bounced off /login in the (auth) layout rather than here,
// because bouncing on presence alone would loop against that same getUser().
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
    return NextResponse.redirect(new URL(AppRoute.Login, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
