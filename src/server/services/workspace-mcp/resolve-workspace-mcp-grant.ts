import { and, arrayContains, eq } from "drizzle-orm";
import { WorkspaceMcpScope } from "@/lib/enums/workspace-mcp";
import { OrganizationMembershipRequiredError } from "@/lib/errors/organizations";
import { WorkspaceMcpGrantRevokedError } from "@/lib/errors/workspace-mcp";
import type {
  ResolveWorkspaceMcpGrantInput,
  WorkspaceMcpActor,
} from "@/lib/types/workspace-mcp";
import { db, type DbOrTransaction } from "@/server/db/client";
import { oauthConsent, organization } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveWorkspaceMcpGrantServiceInput = ResolveWorkspaceMcpGrantInput & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Runs on every MCP request after the JWT verifies, against the primary so a
// revocation lands at once: a JWT alone would stay valid until it expires.
/** The actor a verified token acts for, or a typed error when its membership or consent is gone. */
export async function resolveWorkspaceMcpGrant({
  userId,
  organizationId,
  clientId,
  database = db,
}: ResolveWorkspaceMcpGrantServiceInput): Promise<WorkspaceMcpActor> {
  const [membership, [consent]] = await Promise.all([
    assertOrganizationMember({ organizationId, userId, database }).catch(
      (error: unknown) => {
        if (error instanceof OrganizationMembershipRequiredError) return null;
        throw error;
      },
    ),
    database
      .select({ organizationSlug: organization.slug })
      .from(oauthConsent)
      .innerJoin(organization, eq(organization.id, oauthConsent.referenceId))
      .where(
        and(
          eq(oauthConsent.clientId, clientId),
          eq(oauthConsent.userId, userId),
          eq(oauthConsent.referenceId, organizationId),
          arrayContains(oauthConsent.scopes, [WorkspaceMcpScope.Read]),
        ),
      )
      .limit(1),
  ]);
  if (membership === null || consent === undefined) {
    throw new WorkspaceMcpGrantRevokedError();
  }
  return {
    userId,
    organizationId,
    organizationSlug: consent.organizationSlug,
    clientId,
  };
}
