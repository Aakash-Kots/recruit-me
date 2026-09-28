import { APIError } from "better-auth/api";
import { verifyAccessToken } from "better-auth/oauth2";
import type { Context, Next } from "hono";
import { decodeProtectedHeader, errors as joseErrors } from "jose";
import { env } from "@/env";
import { WORKSPACE_MCP_ORGANIZATION_CLAIM } from "@/lib/constants/workspace-mcp";
import { WorkspaceMcpScope } from "@/lib/enums/workspace-mcp";
import { WorkspaceMcpGrantRevokedError } from "@/lib/errors/workspace-mcp";
import { buildWorkspaceMcpResourceUrl } from "@/lib/helpers/workspace-mcp/build-workspace-mcp-resource-url";
import type { WorkspaceMcpActor } from "@/lib/types/workspace-mcp";
import { resolveWorkspaceMcpGrant } from "@/server/services/workspace-mcp/resolve-workspace-mcp-grant";
import { OAUTH_ISSUER_PATH, OAUTH_JWKS_PATH } from "../lib/constants/workspace-mcp";
import { WorkspaceMcpAuthError } from "../lib/enums/workspace-mcp";
import { buildWorkspaceMcpAuthChallenge } from "../lib/helpers/workspace-mcp/build-workspace-mcp-auth-challenge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Shared Hono env so workspace MCP routes don't redeclare the verified caller. */
export type WorkspaceMcpAuthEnv = {
  Variables: {
    workspaceMcpActor: WorkspaceMcpActor;
  };
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The verifier throws a plain Error for a JWS with no key id, which would read as a
// 500; an opaque token, as a refresh without `resource` yields, fails here too.
/** Whether a bearer token is a JWS naming the key it was signed with. */
function hasSigningKeyId(token: string): boolean {
  try {
    return typeof decodeProtectedHeader(token).kid === "string";
  } catch {
    return false;
  }
}

// Anything unclassified, such as the JWKS fetch failing, is rethrown as a 500 so an
// auth-server outage never sends every connected host back through sign-in.
/** The RFC 6750 error a verification failure maps to, or null when it is not the token's fault. */
function classifyVerificationFailure(error: unknown): WorkspaceMcpAuthError | null {
  if (error instanceof APIError && error.status === "FORBIDDEN") {
    return WorkspaceMcpAuthError.InsufficientScope;
  }
  if (
    (error instanceof APIError && error.status === "UNAUTHORIZED") ||
    error instanceof joseErrors.JOSEError ||
    error instanceof WorkspaceMcpGrantRevokedError
  ) {
    return WorkspaceMcpAuthError.InvalidToken;
  }
  return null;
}

// /////////////////////////////////////////////
/* Middleware */
// /////////////////////////////////////////////

// The JWT proves who and which workspace; the live member and consent rows prove
// the grant still stands, so removing either cuts a host off on its next request.
/** Require a workspace MCP access token; set the member, workspace and client it acts for. */
export async function workspaceMcpAuthMiddleware(
  c: Context<WorkspaceMcpAuthEnv>,
  next: Next,
) {
  const refuse = (error?: WorkspaceMcpAuthError) => {
    c.header(
      "WWW-Authenticate",
      buildWorkspaceMcpAuthChallenge({ error, apiBaseUrl: env.NEXT_PUBLIC_API_URL }),
    );
    return error === WorkspaceMcpAuthError.InsufficientScope
      ? c.json({ error: { code: "FORBIDDEN", message: "Insufficient scope" } }, 403)
      : c.json({ error: { code: "UNAUTHORIZED", message: "Unauthorized" } }, 401);
  };

  const header = c.req.header("Authorization");
  const token = header?.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : null;
  if (token === null) return refuse();
  if (!hasSigningKeyId(token)) return refuse(WorkspaceMcpAuthError.InvalidToken);

  try {
    const payload = await verifyAccessToken(token, {
      jwksUrl: new URL(OAUTH_JWKS_PATH, env.BETTER_AUTH_URL).toString(),
      verifyOptions: {
        issuer: new URL(OAUTH_ISSUER_PATH, env.BETTER_AUTH_URL).toString(),
        audience: buildWorkspaceMcpResourceUrl(env.NEXT_PUBLIC_API_URL),
      },
      scopes: [WorkspaceMcpScope.Read],
    });
    const organizationId = payload[WORKSPACE_MCP_ORGANIZATION_CLAIM];
    const { sub: userId, azp: clientId } = payload;
    if (
      typeof userId !== "string" ||
      typeof organizationId !== "string" ||
      typeof clientId !== "string"
    ) {
      return refuse(WorkspaceMcpAuthError.InvalidToken);
    }
    c.set(
      "workspaceMcpActor",
      await resolveWorkspaceMcpGrant({ userId, organizationId, clientId }),
    );
  } catch (error) {
    const authError = classifyVerificationFailure(error);
    if (authError === null) throw error;
    return refuse(authError);
  }

  await next();
}
