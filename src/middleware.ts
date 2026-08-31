import { NextResponse, type NextRequest } from "next/server";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Route prefixes that require a signed-in session. Extend as the app grows.
const PROTECTED_ROUTES: string[] = [];

// /////////////////////////////////////////////
/* Middleware */
// /////////////////////////////////////////////

/** Cookie-level gate; full session/role checks happen in server components. */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const needsAuth = PROTECTED_ROUTES.some((prefix) =>
    pathname.startsWith(prefix),
  );
  if (!needsAuth) return NextResponse.next();

  const hasSession =
    request.cookies.has("better-auth.session_token") ||
    request.cookies.has("__Secure-better-auth.session_token");

  if (!hasSession) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
