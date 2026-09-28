import { WORKSPACE_MCP_PATH } from "@/lib/constants/workspace-mcp";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The one spelling of the resource URL: access tokens carry it as `aud`, so the
// authorization server and the MCP server must build it identically.
/** The workspace MCP endpoint's canonical URL on the given API origin. */
export function buildWorkspaceMcpResourceUrl(apiBaseUrl: string): string {
  return new URL(WORKSPACE_MCP_PATH, apiBaseUrl).toString();
}
