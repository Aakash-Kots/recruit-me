// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Better Auth's base path is the OAuth issuer, so access tokens carry it as `iss`.
/** The Better Auth base path on the web app, which is also the MCP token issuer's path. */
export const OAUTH_ISSUER_PATH = "/api/auth";

/** Where the web app publishes the keys MCP access tokens are signed with. */
export const OAUTH_JWKS_PATH = "/api/auth/jwks";

/** How the workspace MCP server names itself to hosts during initialization. */
export const WORKSPACE_MCP_SERVER_INFO = { name: "recruit-me", version: "1.0.0" };
