import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { OAuthProtectedResourceMetadata } from "@modelcontextprotocol/sdk/shared/auth.js";
import { Hono } from "hono";
import { env } from "@/env";
import {
  WORKSPACE_MCP_PATH,
  WORKSPACE_MCP_PROTECTED_RESOURCE_PATH,
  WORKSPACE_MCP_SCOPES,
} from "@/lib/constants/workspace-mcp";
import { buildWorkspaceMcpResourceUrl } from "@/lib/helpers/workspace-mcp/build-workspace-mcp-resource-url";
import { OAUTH_ISSUER_PATH, WORKSPACE_MCP_SERVER_INFO } from "../lib/constants/workspace-mcp";
import {
  type WorkspaceMcpAuthEnv,
  workspaceMcpAuthMiddleware,
} from "../middleware/workspace-mcp-auth";
import { buildWorkspaceMcpServer } from "../services/workspace-mcp/build-workspace-mcp-server";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// RFC 9728: tells a host that got a 401 which authorization server issues tokens
// for this resource and which scopes to ask it for.
const PROTECTED_RESOURCE_METADATA: OAuthProtectedResourceMetadata = {
  resource: buildWorkspaceMcpResourceUrl(env.NEXT_PUBLIC_API_URL),
  authorization_servers: [
    new URL(OAUTH_ISSUER_PATH, env.BETTER_AUTH_URL).toString(),
  ],
  scopes_supported: WORKSPACE_MCP_SCOPES,
  bearer_methods_supported: ["header"],
  resource_name: WORKSPACE_MCP_SERVER_INFO.name,
};

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

/** The workspace MCP endpoint and the RFC 9728 metadata that points hosts at its authorization server. */
export const workspaceMcpRoutes = new Hono<WorkspaceMcpAuthEnv>();

// Served at both the path-suffixed URL RFC 9728 derives from the resource and the
// bare one, since hosts differ in which they try first.
workspaceMcpRoutes.get(
  `${WORKSPACE_MCP_PROTECTED_RESOURCE_PATH}${WORKSPACE_MCP_PATH}`,
  (c) => c.json(PROTECTED_RESOURCE_METADATA),
);
workspaceMcpRoutes.get(WORKSPACE_MCP_PROTECTED_RESOURCE_PATH, (c) =>
  c.json(PROTECTED_RESOURCE_METADATA),
);

// Stateless: every request gets a fresh transport and server, so any instance can
// answer it and nothing about one founder's session outlives the request.
workspaceMcpRoutes.on(
  ["POST", "GET", "DELETE"],
  WORKSPACE_MCP_PATH,
  workspaceMcpAuthMiddleware,
  async (c) => {
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    const server = buildWorkspaceMcpServer({
      actor: c.get("workspaceMcpActor"),
      now: new Date(),
    });
    await server.connect(transport);
    return transport.handleRequest(c.req.raw);
  },
);
