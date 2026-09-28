import { ConnectClaudeCodeBox } from "@/app/org/[orgSlug]/settings/components/connect-claude-code-box";
import { WorkspaceMcpConnectionList } from "@/app/org/[orgSlug]/settings/components/workspace-mcp-connection-list";
import { env } from "@/env";
import { WORKSPACE_MCP_CLAUDE_CODE_SERVER_NAME } from "@/lib/constants/workspace-mcp";
import { buildWorkspaceMcpResourceUrl } from "@/lib/helpers/workspace-mcp/build-workspace-mcp-resource-url";
import { requireWorkspace } from "@/server/organizations";
import { listWorkspaceMcpConnections } from "@/server/services/workspace-mcp/list-workspace-mcp-connections";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConnectedAppsPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The URL is the token audience, so it must be built exactly as the MCP server builds it.
function toClaudeCodeAddCommand(): string {
  const resourceUrl = buildWorkspaceMcpResourceUrl(env.NEXT_PUBLIC_API_URL);
  return `claude mcp add --transport http ${WORKSPACE_MCP_CLAUDE_CODE_SERVER_NAME} ${resourceUrl}`;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** How to connect Claude Code to the workspace, and the connections already made. */
export async function ConnectedAppsPanel({ orgSlug }: ConnectedAppsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const connections = await listWorkspaceMcpConnections({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });

  return (
    <div className="flex w-full flex-col gap-6">
      <ConnectClaudeCodeBox command={toClaudeCodeAddCommand()} />
      <WorkspaceMcpConnectionList
        organizationId={workspace.organizationId}
        connections={connections}
        viewerUserId={workspace.userId}
      />
    </div>
  );
}
