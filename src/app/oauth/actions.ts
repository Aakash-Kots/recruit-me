"use server";
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { WorkspaceMcpWorkspaceSelectionError } from "@/lib/errors/workspace-mcp";
import { oauthWorkspaceSelectionSchema } from "@/lib/schemas";
import { createAuthenticatedAction } from "@/server/action-helpers";
import { auth } from "@/server/auth-config";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Actions */
// /////////////////////////////////////////////

// Through the organization plugin, which owns the session column; the member
// check first gives a refusal our own typed error and copy.
/** Record the workspace the in-flight MCP connection is for on the caller's session. */
export const selectOAuthWorkspace = createAuthenticatedAction({
  schema: oauthWorkspaceSelectionSchema,
  handler: async ({ input, user }): Promise<void> => {
    await assertOrganizationMember({
      organizationId: input.organizationId,
      userId: user.id,
    });
    try {
      await auth.api.setActiveOrganization({
        body: { organizationId: input.organizationId },
        headers: await headers(),
      });
    } catch (error) {
      if (error instanceof APIError) {
        throw new WorkspaceMcpWorkspaceSelectionError(error.message);
      }
      throw error;
    }
  },
});
