import {
  WORKSPACE_MCP_PATH,
  WORKSPACE_MCP_PROTECTED_RESOURCE_PATH,
  WORKSPACE_MCP_SCOPES,
} from "@/lib/constants/workspace-mcp";
import type { WorkspaceMcpAuthChallengeInput } from "../../types/workspace-mcp";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// `resource_metadata` is how an MCP host discovers the authorization server from a
// bare 401, so every refusal carries it (RFC 9728 §5.1).
/** The `WWW-Authenticate` value a refused workspace MCP request answers with. */
export function buildWorkspaceMcpAuthChallenge({
  error,
  apiBaseUrl,
}: WorkspaceMcpAuthChallengeInput): string {
  const resourceMetadataUrl = new URL(
    `${WORKSPACE_MCP_PROTECTED_RESOURCE_PATH}${WORKSPACE_MCP_PATH}`,
    apiBaseUrl,
  ).toString();
  const params = [
    ...(error === undefined ? [] : [`error="${error}"`]),
    `resource_metadata="${resourceMetadataUrl}"`,
    `scope="${WORKSPACE_MCP_SCOPES.join(" ")}"`,
  ];
  return `Bearer ${params.join(", ")}`;
}
