import { and, eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrganizationRoleRequiredError } from "@/lib/errors/organizations";
import { WorkspaceMcpConnectionNotFoundError } from "@/lib/errors/workspace-mcp";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import { db, type DbOrTransaction } from "@/server/db/client";
import { oauthConsent } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { deleteWorkspaceMcpGrants } from "@/server/services/workspace-mcp/delete-workspace-mcp-grants";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevokeWorkspaceMcpConnectionInput = {
  organizationId: string;
  actorUserId: string;
  consentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Anyone may cut their own connection; cutting someone else's takes a manager.
// A consent from another workspace reads as missing, so its existence never leaks.
/** Revoke one connected app: its consent and every token issued under it, at once. */
export async function revokeWorkspaceMcpConnection({
  organizationId,
  actorUserId,
  consentId,
  database = db,
}: RevokeWorkspaceMcpConnectionInput): Promise<void> {
  await database.transaction(async (transaction) => {
    const actor = await assertOrganizationMember({
      organizationId,
      userId: actorUserId,
      database: transaction,
    });

    const [consent] = await transaction
      .select({ clientId: oauthConsent.clientId, userId: oauthConsent.userId })
      .from(oauthConsent)
      .where(
        and(
          eq(oauthConsent.id, consentId),
          eq(oauthConsent.referenceId, organizationId),
        ),
      )
      .limit(1);
    if (!consent || consent.userId === null) {
      throw new WorkspaceMcpConnectionNotFoundError();
    }

    if (
      consent.userId !== actorUserId &&
      !ORGANIZATION_MANAGER_ROLES.includes(toOrganizationRole(actor.role))
    ) {
      throw new OrganizationRoleRequiredError();
    }

    await deleteWorkspaceMcpGrants({
      organizationId,
      userId: consent.userId,
      clientId: consent.clientId,
      database: transaction,
    });
  });
}
