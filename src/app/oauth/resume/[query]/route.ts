import { NextResponse, type NextRequest } from "next/server";
import { OAUTH_AUTHORIZE_PATH } from "@/lib/constants/workspace-mcp";
import { readOAuthResumeQuery } from "@/lib/helpers/workspace-mcp/oauth-resume-path";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OAuthResumeRouteContext = {
  params: Promise<{ query: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Better Auth's own error page, where the provider reports malformed requests too. */
const OAUTH_ERROR_PATH = "/api/auth/error?error=invalid_request";

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// Stateless, so opening it twice or in another browser is harmless; authorize
// re-validates the client, redirect URI and PKCE challenge on every replay.
/** Replay the authorize request a visitor left to sign in. */
export async function GET(
  request: NextRequest,
  { params }: OAuthResumeRouteContext,
): Promise<NextResponse> {
  const { query } = await params;
  const authorizeQuery = readOAuthResumeQuery(query);
  if (!authorizeQuery) {
    return NextResponse.redirect(new URL(OAUTH_ERROR_PATH, request.url));
  }
  return NextResponse.redirect(
    new URL(
      `${OAUTH_AUTHORIZE_PATH}?${authorizeQuery.toString()}`,
      request.url,
    ),
  );
}
