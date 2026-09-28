import { WorkspaceMcpWorkspaceNotSelectedError } from "@/lib/errors/workspace-mcp";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveOAuthConsentWorkspaceInput = {
  userId: string;
  /** The session's active workspace, as the picker left it; the plugin types it unknown. */
  activeOrganizationId: unknown;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The provider writes the returned id onto the consent, code and refresh token,
// so a grant can only ever name a workspace its user belonged to when it was made.
/** The workspace an MCP grant is for, refusing one the user is not a member of. */
export async function resolveOAuthConsentWorkspace({
  userId,
  activeOrganizationId,
}: ResolveOAuthConsentWorkspaceInput): Promise<string> {
  if (typeof activeOrganizationId !== "string" || activeOrganizationId === "") {
    throw new WorkspaceMcpWorkspaceNotSelectedError();
  }
  await assertOrganizationMember({
    organizationId: activeOrganizationId,
    userId,
  });
  return activeOrganizationId;
}
