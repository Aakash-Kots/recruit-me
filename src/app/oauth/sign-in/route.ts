import { NextResponse, type NextRequest } from "next/server";
import { AppRoute } from "@/lib/enums/routes";
import { buildAuthRouteHref } from "@/lib/helpers/auth/build-auth-route-href";
import { buildOAuthResumePath } from "@/lib/helpers/workspace-mcp/oauth-resume-path";

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// The provider's login page. A handler rather than a page, so every sign-in
// method, including a magic link opened in another browser, ends back in
// authorize through the ordinary callbackURL.
/** Send a signed-out visitor to log in, with authorize replayed afterwards. */
export function GET(request: NextRequest): NextResponse {
  const loginHref = buildAuthRouteHref({
    route: AppRoute.Login,
    callbackPath: buildOAuthResumePath(request.nextUrl.searchParams),
  });
  return NextResponse.redirect(new URL(loginHref, request.url));
}
