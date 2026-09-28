import { and, eq, ne } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrganizationRole } from "@/lib/enums/organizations";
import {
  OrganizationLastOwnerError,
  OrganizationMemberNotFoundError,
  OrganizationRoleRequiredError,
} from "@/lib/errors/organizations";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import { db, type DbOrTransaction } from "@/server/db/client";
import { member } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { deleteWorkspaceMcpGrants } from "@/server/services/workspace-mcp/delete-workspace-mcp-grants";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RemoveMemberInput = {
  organizationId: string;
  actorUserId: string;
  memberId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Remove a member, or let one leave, never orphaning the workspace, and cut their MCP connections. */
export async function removeMember({
  organizationId,
  actorUserId,
  memberId,
  database = db,
}: RemoveMemberInput): Promise<void> {
  await database.transaction(async (transaction) => {
    const actor = await assertOrganizationMember({
      organizationId,
      userId: actorUserId,
      database: transaction,
    });

    const [target] = await transaction
      .select()
      .from(member)
      .where(and(eq(member.id, memberId), eq(member.organizationId, organizationId)))
      .limit(1);
    if (!target) throw new OrganizationMemberNotFoundError();

    const actorRole = toOrganizationRole(actor.role);
    const targetRole = toOrganizationRole(target.role);
    const isLeaving = target.userId === actorUserId;

    // Anyone may leave; removing someone else takes a manager, and only an
    // owner may remove another owner.
    if (!isLeaving) {
      if (!ORGANIZATION_MANAGER_ROLES.includes(actorRole)) {
        throw new OrganizationRoleRequiredError();
      }
      if (
        targetRole === OrganizationRole.Owner &&
        actorRole !== OrganizationRole.Owner
      ) {
        throw new OrganizationRoleRequiredError();
      }
    }

    if (targetRole === OrganizationRole.Owner) {
      const [anotherOwner] = await transaction
        .select({ id: member.id })
        .from(member)
        .where(
          and(
            eq(member.organizationId, organizationId),
            eq(member.role, OrganizationRole.Owner),
            ne(member.id, memberId),
          ),
        )
        .limit(1);
      if (!anotherOwner) throw new OrganizationLastOwnerError();
    }

    await transaction.delete(member).where(eq(member.id, memberId));
    // The MCP server already refuses a non-member; purging the grants too means
    // a re-invite starts from fresh consent rather than reviving old connections.
    await deleteWorkspaceMcpGrants({
      organizationId,
      userId: target.userId,
      database: transaction,
    });
  });
}
