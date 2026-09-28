import { WorkspaceMcpScope } from "@/lib/enums/workspace-mcp";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Where the Hono server mounts the workspace MCP endpoint. */
export const WORKSPACE_MCP_PATH = "/mcp";

/** Every scope the authorization server grants, in the order it advertises them. */
export const WORKSPACE_MCP_SCOPES = [
  WorkspaceMcpScope.Read,
  WorkspaceMcpScope.OfflineAccess,
];

/** The access-token claim naming the workspace a grant was made for. */
export const WORKSPACE_MCP_ORGANIZATION_CLAIM = "org";

// Short because the MCP server also re-checks membership and consent on every
// request; the refresh token is what keeps a host connected.
/** Access-token lifetime, in seconds. */
export const WORKSPACE_MCP_ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/** The authorize endpoint, as served by the Better Auth handler on the web app. */
export const OAUTH_AUTHORIZE_PATH = "/api/auth/oauth2/authorize";

/** Query params the provider appends when it signs a redirect to one of our pages. */
export const OAUTH_SIGNED_QUERY_PARAMS = ["sig", "exp"];

/** What each scope lets a connected tool do, as the consent page words it. */
export const WORKSPACE_MCP_SCOPE_DESCRIPTIONS: Record<
  WorkspaceMcpScope,
  string
> = {
  [WorkspaceMcpScope.Read]:
    "Read roles, candidates, assessments, transcripts and evaluations",
  [WorkspaceMcpScope.OfflineAccess]: "Stay connected until you revoke access",
};

/** Stands in for an OAuth client that registered without a name. */
export const OAUTH_UNNAMED_CLIENT_LABEL = "An MCP client";
